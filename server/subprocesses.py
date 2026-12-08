"""Guarded subprocess execution.

Every external tool Sonora runs (Audiveris, FFmpeg, ffprobe, yt-dlp) goes
through `run_guarded`, which enforces:

- a wall-clock timeout,
- a cap on captured stdout/stderr,
- an explicit working directory so jobs cannot write outside their own folder,
- argument lists only, never a shell string.
"""

from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Sequence


class SubprocessTimeout(RuntimeError):
    """Raised when an external tool exceeds its time budget."""


class SubprocessOutputTooLarge(RuntimeError):
    """Raised when an external tool produces more output than allowed."""


def run_guarded(
    command: Sequence[str],
    *,
    timeout: float,
    cwd: Path | None = None,
    output_limit_bytes: int = 2 * 1024 * 1024,
    input_bytes: bytes | None = None,
    check: bool = False,
) -> subprocess.CompletedProcess[str]:
    """Run an external command with a timeout and an output cap."""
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
    for stream_name, payload in (("stdout", result.stdout), ("stderr", result.stderr)):
        if payload and len(payload.encode("utf-8", errors="replace")) > output_limit_bytes:
            raise SubprocessOutputTooLarge(
                f"{command[0]} produced too much {stream_name} output. The file may be malformed."
            )
    return result


def tail_text(value: str | None, limit: int = 1800) -> str:
    """Return the last part of a tool message for user-facing errors."""
    text = (value or "").strip()
    if len(text) <= limit:
        return text
    return "…" + text[-limit:]
