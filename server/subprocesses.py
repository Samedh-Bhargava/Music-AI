"""Guarded subprocess execution.

Every external tool Sonora runs (Audiveris, FFmpeg, ffprobe, yt-dlp) goes
through `run_guarded`, which enforces:

- a wall-clock timeout,
- a cap on captured stdout/stderr,
- an explicit working directory so jobs cannot write outside their own folder,
- argument lists only, never a shell string.

When a caller passes a `cancel_event`, the tool runs in its own process group
so a job cancel can terminate the tool and any child processes it started.
The process receives SIGTERM first, then SIGKILL after a short grace period.
"""

from __future__ import annotations

import os
import signal
import subprocess
import threading
import time
from pathlib import Path
from typing import Sequence


class SubprocessTimeout(RuntimeError):
    """Raised when an external tool exceeds its time budget."""


class SubprocessOutputTooLarge(RuntimeError):
    """Raised when an external tool produces more output than allowed."""


class SubprocessCancelled(RuntimeError):
    """Raised when an external tool is stopped because its job was cancelled."""


def _stop_process(process: subprocess.Popen[str], grace_seconds: float = 1.0) -> None:
    """Terminate a process group, then kill it if it does not exit in time."""
    if process.poll() is not None:
        return

    def send(sig: signal.Signals) -> None:
        try:
            if hasattr(os, "killpg"):
                os.killpg(os.getpgid(process.pid), sig)
                return
        except (ProcessLookupError, PermissionError, OSError):
            pass
        try:
            if sig == signal.SIGKILL:
                process.kill()
            else:
                process.terminate()
        except OSError:
            pass

    send(signal.SIGTERM)
    deadline = time.monotonic() + grace_seconds
    while process.poll() is None and time.monotonic() < deadline:
        time.sleep(0.02)
    if process.poll() is None:
        send(signal.SIGKILL)
        try:
            process.wait(timeout=2)
        except subprocess.TimeoutExpired:
            pass


def _check_output(command: Sequence[str], result: subprocess.CompletedProcess[str], output_limit_bytes: int) -> None:
    for stream_name, payload in (("stdout", result.stdout), ("stderr", result.stderr)):
        if payload and len(payload.encode("utf-8", errors="replace")) > output_limit_bytes:
            raise SubprocessOutputTooLarge(
                f"{command[0]} produced too much {stream_name} output. The file may be malformed."
            )


def _run_cancellable(
    command: Sequence[str],
    *,
    timeout: float,
    cwd: Path | None,
    output_limit_bytes: int,
    cancel_event: threading.Event,
) -> subprocess.CompletedProcess[str]:
    process = subprocess.Popen(
        list(command),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        cwd=str(cwd) if cwd is not None else None,
        start_new_session=hasattr(os, "killpg"),
    )
    deadline = time.monotonic() + timeout
    try:
        while process.poll() is None:
            if cancel_event.is_set():
                _stop_process(process)
                raise SubprocessCancelled(f"{command[0]} was cancelled.")
            if time.monotonic() >= deadline:
                _stop_process(process)
                raise SubprocessTimeout(
                    f"{command[0]} took longer than {int(timeout)} seconds and was stopped."
                )
            time.sleep(0.05)
        stdout, stderr = process.communicate()
    finally:
        if process.poll() is None:
            _stop_process(process)
        for stream in (process.stdout, process.stderr):
            if stream is not None:
                try:
                    stream.close()
                except OSError:
                    pass
    result = subprocess.CompletedProcess(list(command), process.returncode, stdout, stderr)
    _check_output(command, result, output_limit_bytes)
    return result


def run_guarded(
    command: Sequence[str],
    *,
    timeout: float,
    cwd: Path | None = None,
    output_limit_bytes: int = 2 * 1024 * 1024,
    input_bytes: bytes | None = None,
    check: bool = False,
    cancel_event: threading.Event | None = None,
) -> subprocess.CompletedProcess[str]:
    """Run an external command with a timeout and an output cap."""
    if cancel_event is not None and input_bytes is None:
        return _run_cancellable(
            command,
            timeout=timeout,
            cwd=cwd,
            output_limit_bytes=output_limit_bytes,
            cancel_event=cancel_event,
        )
    if cancel_event is not None and cancel_event.is_set():
        raise SubprocessCancelled(f"{command[0]} was cancelled.")
    try:
        result = subprocess.run(
            list(command),
            capture_output=True,
            text=True,
            timeout=timeout,
            cwd=str(cwd) if cwd is not None else None,
            input=input_bytes,
            check=check,
        )
    except subprocess.TimeoutExpired as error:
        raise SubprocessTimeout(
            f"{command[0]} took longer than {int(timeout)} seconds and was stopped."
        ) from error
    except FileNotFoundError as error:
        raise RuntimeError(f"{command[0]} is not installed on this system.") from error
    _check_output(command, result, output_limit_bytes)
    return result


def tail_text(value: str | None, limit: int = 1800) -> str:
    """Return the last part of a tool message for user-facing errors."""
    text = (value or "").strip()
    if len(text) <= limit:
        return text
    return "…" + text[-limit:]
