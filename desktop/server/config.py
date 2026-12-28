"""Environment-driven configuration for the Sonora server.

Every setting is read from the process environment so deployments can change
limits without editing code. Defaults are deliberately conservative: they are
small enough that a single request cannot exhaust a modest host, and large
enough for normal student recordings and page scans.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache

# Notes whose model activation is below this value are flagged for review.
# This is the only place the review threshold is set. Analyze responses send it
# to the browser as confidence.reviewThreshold, and transcriptions copy the
# reason "Low activation" onto each flagged note.
NOTE_REVIEW_THRESHOLD = 0.45


def _env_flag(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return raw.strip().casefold() in {"1", "true", "yes", "on"}


def _env_int(name: str, default: int, minimum: int = 1, maximum: int | None = None) -> int:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = int(float(raw.strip()))
    except (TypeError, ValueError):
        return default
    if value < minimum:
        return minimum
    if maximum is not None and value > maximum:
        return maximum
    return value


def _env_float(name: str, default: float, minimum: float = 0.0, maximum: float | None = None) -> float:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = float(raw.strip())
    except (TypeError, ValueError):
        return default
    if value < minimum:
        return minimum
    if maximum is not None and value > maximum:
        return maximum
    return value


@dataclass(frozen=True)
class Settings:
    """Runtime settings resolved from the environment."""

    require_auth: bool
    allow_insecure_public_bind: bool
    max_upload_bytes: int
    max_audio_duration_seconds: float
    max_video_duration_seconds: float
    max_pdf_pages: int
    max_image_dimension: int
    max_pdf_dimension: int
    analysis_concurrency: int
    analysis_queue_limit: int
    job_retention_seconds: float
    job_temp_root: str
    audiveris_timeout_seconds: float
    ffmpeg_timeout_seconds: float
    ytdlp_timeout_seconds: float
    subprocess_output_limit_bytes: int
    ytdlp_enabled: bool

    @property
    def max_upload_megabytes(self) -> int:
        return self.max_upload_bytes // (1024 * 1024)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return the cached settings for this process."""
    return Settings(
        require_auth=_env_flag("SONORA_REQUIRE_AUTH", False),
        allow_insecure_public_bind=_env_flag("SONORA_ALLOW_INSECURE_PUBLIC_BIND", False),
        max_upload_bytes=_env_int("SONORA_MAX_UPLOAD_MB", 100, minimum=1, maximum=4096) * 1024 * 1024,
        max_audio_duration_seconds=_env_float("SONORA_MAX_AUDIO_SECONDS", 900.0, minimum=1.0),
        max_video_duration_seconds=_env_float("SONORA_MAX_VIDEO_SECONDS", 900.0, minimum=1.0),
        max_pdf_pages=_env_int("SONORA_MAX_PDF_PAGES", 20, minimum=1, maximum=500),
        max_image_dimension=_env_int("SONORA_MAX_IMAGE_DIMENSION", 10000, minimum=100, maximum=50000),
        max_pdf_dimension=_env_int("SONORA_MAX_PDF_DIMENSION", 20000, minimum=100, maximum=100000),
        analysis_concurrency=_env_int("SONORA_ANALYSIS_CONCURRENCY", 1, minimum=1, maximum=8),
        analysis_queue_limit=_env_int("SONORA_ANALYSIS_QUEUE_LIMIT", 25, minimum=1, maximum=500),
        job_retention_seconds=_env_float("SONORA_JOB_RETENTION_SECONDS", 3600.0, minimum=60.0),
        job_temp_root=os.getenv("SONORA_JOB_TEMP_DIR", "").strip(),
        audiveris_timeout_seconds=_env_float("SONORA_AUDIVERIS_TIMEOUT_SECONDS", 300.0, minimum=10.0),
        ffmpeg_timeout_seconds=_env_float("SONORA_FFMPEG_TIMEOUT_SECONDS", 300.0, minimum=10.0),
        ytdlp_timeout_seconds=_env_float("SONORA_YTDLP_TIMEOUT_SECONDS", 180.0, minimum=10.0),
        subprocess_output_limit_bytes=_env_int("SONORA_SUBPROCESS_OUTPUT_LIMIT_KB", 2048, minimum=16, maximum=1024 * 1024) * 1024,
        ytdlp_enabled=_env_flag("SONORA_ENABLE_YTDLP", False),
    )


def reset_settings_cache() -> None:
    """Clear the cached settings so tests can change the environment."""
    get_settings.cache_clear()


DEFAULT_PORT = 8000


def resolve_bind(
    host: str | None = None,
    port: int | None = None,
    env: dict[str, str] | None = None,
) -> tuple[str, int]:
    """Return the host and port the server should listen on.

    Precedence is an explicit CLI value, then the ``HOST`` and ``PORT``
    environment variables, then the default ``0.0.0.0:8000``. Container hosts
    set ``PORT``, so the server binds ``0.0.0.0`` on that port unless ``HOST``
    or ``--host`` says otherwise. ``ensure_safe_bind`` still refuses a public
    bind unless ``SONORA_REQUIRE_AUTH=true``.
    """
    source = os.environ if env is None else env
    raw_port = str(source.get("PORT", "")).strip()
    env_port: int | None = None
    if raw_port:
        try:
            candidate = int(raw_port)
        except ValueError:
            candidate = 0
        if 1 <= candidate <= 65535:
            env_port = candidate
    resolved_port = port if port is not None else (env_port if env_port is not None else DEFAULT_PORT)
    if not host:
        host = str(source.get("HOST", "")).strip() or "0.0.0.0"
    return host, resolved_port


def format_size_limit(max_bytes: int) -> str:
    """Return a friendly description of a byte limit."""
    megabytes = max_bytes / (1024 * 1024)
    if megabytes >= 1024:
        return f"{megabytes / 1024:.1f} GB"
    if megabytes == int(megabytes):
        return f"{int(megabytes)} MB"
    return f"{megabytes:.1f} MB"


def format_duration_limit(seconds: float) -> str:
    """Return a friendly description of a duration limit."""
    total = int(round(seconds))
    minutes, remainder = divmod(total, 60)
    if minutes < 60:
        return f"{minutes} minute{'s' if minutes != 1 else ''}"
    hours, minutes = divmod(minutes, 60)
    return f"{hours} hour{'s' if hours != 1 else ''} {minutes} minute{'s' if minutes != 1 else ''}"
