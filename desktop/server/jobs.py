"""In-process analysis job queue.

`POST /api/jobs` hands work to this module and returns immediately with a job
id. Workers process the queue with a configurable concurrency, report stage and
progress, and clean up their working directories when they finish, fail, or
are cancelled.

The queue is deliberately simple so it can be replaced by Redis/RQ/Celery later
without changing the HTTP surface: the only contract is the `Job` record.
"""

from __future__ import annotations

import asyncio
import shutil
import tempfile
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Awaitable, Callable

from .config import Settings, get_settings
from .subprocesses import SubprocessCancelled

STAGE_QUEUED = "queued"
STAGE_RUNNING = "running"
STAGE_COMPLETED = "completed"
STAGE_FAILED = "failed"
STAGE_CANCELLED = "cancelled"

TERMINAL_STAGES = {STAGE_COMPLETED, STAGE_FAILED, STAGE_CANCELLED}


@dataclass
class Job:
    """A single queued analysis job."""

    id: str
    kind: str
    stage: str = STAGE_QUEUED
    percent: int = 0
    message: str = "Waiting for a worker."
    eta_seconds: float | None = None
    queue_position: int | None = None
    created_at: float = field(default_factory=time.time)
    started_at: float | None = None
    finished_at: float | None = None
    result: dict[str, Any] | None = None
    error: dict[str, str] | None = None
    cancel_requested: bool = False
    cancel_event: threading.Event = field(default_factory=threading.Event, repr=False)
    workdir: Path | None = None
    user_id: str | None = None

    def public(self) -> dict[str, Any]:
        """Return the JSON-safe representation sent to the browser."""
        payload: dict[str, Any] = {
            "id": self.id,
            "kind": self.kind,
            "stage": self.stage,
            "percent": self.percent,
            "message": self.message,
            "etaSeconds": None if self.eta_seconds is None else round(self.eta_seconds, 1),
            "queuePosition": self.queue_position,
            "createdAt": self.created_at,
            "startedAt": self.started_at,
            "finishedAt": self.finished_at,
            "cancelRequested": self.cancel_requested,
            "result": self.result,
            "error": self.error,
        }
        if self.stage not in TERMINAL_STAGES:
            payload["canCancel"] = True
        return payload


class JobQueue:
    """A small persistent job queue backed by asyncio tasks."""

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()
        self._jobs: dict[str, Job] = {}
        self._pending: asyncio.Queue[str] = asyncio.Queue()
        self._workers: list[asyncio.Task[None]] = []
        self._running: set[str] = set()
        self._lock = asyncio.Lock()
        self._temp_root: Path | None = None
        self._started = False
        self._handlers: dict[str, Callable[["JobHandle"], Awaitable[dict[str, Any]]]] = {}

    # ------------------------------------------------------------------
    # Lifecycle
    # ------------------------------------------------------------------
    async def start(self) -> None:
        """Start the worker pool."""
        if self._started:
            return
        self._started = True
        if self._settings.job_temp_root:
            self._temp_root = Path(self._settings.job_temp_root)
            self._temp_root.mkdir(parents=True, exist_ok=True)
        for index in range(self._settings.analysis_concurrency):
            self._workers.append(asyncio.create_task(self._worker_loop(index), name=f"sonora-worker-{index}"))

    async def stop(self) -> None:
        """Stop the worker pool and remove any leftover working directories."""
        for worker in self._workers:
            worker.cancel()
        for worker in self._workers:
            try:
                await worker
            except (asyncio.CancelledError, Exception):  # noqa: BLE001 - shutdown must not raise
                pass
        self._workers.clear()
        self._started = False
        await self.sweep_expired()

    def _expire_if_needed(self, job: Job) -> bool:
        """Drop a finished job whose retention time has passed."""
        if job.stage not in TERMINAL_STAGES:
            return False
        finished = job.finished_at if job.finished_at is not None else job.created_at
        if finished >= time.time() - self._settings.job_retention_seconds:
            return False
        self._jobs.pop(job.id, None)
        self._handlers.pop(job.id, None)
        self._cleanup_workdir(job)
        return True

    # ------------------------------------------------------------------
    # Submission
    # ------------------------------------------------------------------
    async def submit(
        self,
        kind: str,
        handler: Callable[["JobHandle"], Awaitable[dict[str, Any]]],
        user_id: str | None = None,
        workdir: Path | None = None,
    ) -> Job:
        """Queue work and return the job record immediately.

        Callers may pass a pre-created working directory (for example so an
        upload can be saved while the HTTP request is still open). The queue
        owns cleanup in either case.
        """
        await self.sweep_expired()
        async with self._lock:
            active = len(self._running) + self._pending.qsize()
            if active >= self._settings.analysis_queue_limit:
                raise QueueFullError(
                    "Sonora already has too many analyses waiting. Please wait for the current jobs to finish."
                )
            job = Job(id=uuid.uuid4().hex, kind=kind, user_id=user_id)
            job.workdir = workdir or self._create_workdir(job.id)
            self._jobs[job.id] = job
            self._handlers[job.id] = handler
            await self._pending.put(job.id)
            self._refresh_queue_positions()
        return job

    def _create_workdir(self, job_id: str) -> Path:
        if self._temp_root is not None:
            path = self._temp_root / job_id
            path.mkdir(parents=True, exist_ok=True)
            return path
        return Path(tempfile.mkdtemp(prefix=f"sonora-job-{job_id[:8]}-"))

    def get(self, job_id: str) -> Job | None:
        job = self._jobs.get(job_id)
        if job is None:
            return None
        if self._expire_if_needed(job):
            return None
        return job

    def request_cancel(self, job_id: str) -> Job | None:
        """Ask a job to stop. Queued jobs are cancelled immediately."""
        job = self.get(job_id)
        if job is None:
            return None
        if job.stage in TERMINAL_STAGES:
            return job
        was_queued = job.stage == STAGE_QUEUED
        job.cancel_requested = True
        # Wake any running tool (for example Audiveris) so it stops now.
        job.cancel_event.set()
        # Report the job as cancelled at once. The worker still stops the
        # tool and removes the working directory, then finishes the job.
        job.stage = STAGE_CANCELLED
        job.message = "Cancelled before it started." if was_queued else "Cancelled."
        job.error = {"code": "cancelled", "message": "The analysis was cancelled."}
        job.finished_at = time.time()
        if was_queued:
            self._cleanup_workdir(job)
        return job

    def _refresh_queue_positions(self) -> None:
        queued = [job for job in self._jobs.values() if job.stage == STAGE_QUEUED]
        queued.sort(key=lambda job: job.created_at)
        for position, job in enumerate(queued, start=1):
            job.queue_position = position

    # ------------------------------------------------------------------
    # Worker
    # ------------------------------------------------------------------
    async def _worker_loop(self, index: int) -> None:
        while True:
            job_id = await self._pending.get()
            job = self._jobs.get(job_id)
            try:
                if job is None or job.cancel_requested:
                    if job is not None and job.stage not in TERMINAL_STAGES:
                        job.stage = STAGE_CANCELLED
                        job.message = "Cancelled before it started."
                        job.finished_at = time.time()
                        self._cleanup_workdir(job)
                    continue
                async with self._lock:
                    self._running.add(job_id)
                job.stage = STAGE_RUNNING
                job.started_at = time.time()
                job.message = "Starting analysis."
                job.percent = 1
                job.queue_position = None
                handler = self._handlers.get(job_id)
                if handler is None:
                    raise RuntimeError("This job lost its handler. Please submit the file again.")
                result = await handler(JobHandle(job, self))
                if job.cancel_requested:
                    job.stage = STAGE_CANCELLED
                    job.message = "Cancelled."
                    job.error = {"code": "cancelled", "message": "The analysis was cancelled."}
                else:
                    job.stage = STAGE_COMPLETED
                    job.percent = 100
                    job.message = "Finished."
                    job.result = result
                job.finished_at = job.finished_at or time.time()
            except asyncio.CancelledError:
                job = self._jobs.get(job_id)
                if job is not None and job.stage not in TERMINAL_STAGES:
                    job.stage = STAGE_CANCELLED
                    job.message = "Cancelled because the server is shutting down."
                    job.error = {"code": "cancelled", "message": job.message}
                    job.finished_at = time.time()
                raise
            except Exception as error:  # noqa: BLE001 - surface any failure to the caller
                job = self._jobs.get(job_id)
                if job is not None:
                    if job.cancel_requested or isinstance(error, SubprocessCancelled):
                        job.stage = STAGE_CANCELLED
                        job.message = "Cancelled."
                        job.error = {"code": "cancelled", "message": "The analysis was cancelled."}
                        job.finished_at = job.finished_at or time.time()
                    else:
                        job.stage = STAGE_FAILED
                        job.message = "Analysis failed."
                        job.error = {
                            "code": "analysis_failed",
                            "message": str(error)[:2000] or "The analysis failed unexpectedly.",
                        }
                        job.finished_at = time.time()
            finally:
                async with self._lock:
                    self._running.discard(job_id)
                job = self._jobs.get(job_id)
                if job is not None:
                    self._cleanup_workdir(job)
                self._handlers.pop(job_id, None)
                self._refresh_queue_positions()
                self._pending.task_done()

    def _cleanup_workdir(self, job: Job) -> None:
        if job.workdir is None:
            return
        try:
            shutil.rmtree(job.workdir, ignore_errors=True)
        except Exception:  # noqa: BLE001 - cleanup must never raise
            pass
        job.workdir = None

    # ------------------------------------------------------------------
    # Housekeeping
    # ------------------------------------------------------------------
    async def sweep_expired(self) -> int:
        """Remove finished jobs and their working directories after the retention period."""
        cutoff = time.time() - self._settings.job_retention_seconds
        removed = 0
        async with self._lock:
            for job_id, job in list(self._jobs.items()):
                finished = job.finished_at if job.finished_at is not None else job.created_at
                if job.stage in TERMINAL_STAGES and finished < cutoff:
                    self._cleanup_workdir(job)
                    del self._jobs[job_id]
                    removed += 1
        return removed


class QueueFullError(RuntimeError):
    """Raised when the job queue is at capacity."""


class JobHandle:
    """Passed to a job handler so it can report progress and check for cancellation."""

    def __init__(self, job: Job, queue: JobQueue) -> None:
        self._job = job
        self._queue = queue

    @property
    def workdir(self) -> Path:
        assert self._job.workdir is not None
        return self._job.workdir

    @property
    def cancelled(self) -> bool:
        return self._job.cancel_requested

    @property
    def cancel_event(self) -> threading.Event:
        return self._job.cancel_event

    def update(self, stage: str, percent: int, message: str, eta_seconds: float | None = None) -> None:
        """Publish a progress update for the job."""
        self._job.stage = stage
        self._job.percent = max(0, min(100, int(percent)))
        self._job.message = message
        self._job.eta_seconds = eta_seconds


_job_queue: JobQueue | None = None


def get_job_queue() -> JobQueue:
    """Return the process-wide job queue."""
    global _job_queue
    if _job_queue is None:
        _job_queue = JobQueue()
    return _job_queue


def reset_job_queue() -> None:
    """Drop the process-wide queue (used by tests)."""
    global _job_queue
    _job_queue = None
