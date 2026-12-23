"""Locate external media tools such as ffmpeg and ffprobe.

The desktop app can be started from a shortcut that does not inherit a newly
installed PATH. Resolve tools from explicit environment variables and common
install folders as well as PATH so the local server can always find them.
"""

from __future__ import annotations

import os
import shutil
import sys
from pathlib import Path

TOOL_ENV_VARS = {
    "ffmpeg": ("SONORA_FFMPEG_BIN", "FFMPEG_BIN"),
    "ffprobe": ("SONORA_FFPROBE_BIN", "FFPROBE_BIN"),
}


def _tool_filename(name: str) -> str:
    return f"{name}.exe" if os.name == "nt" else name


def _candidate_paths(name: str) -> list[Path]:
    filename = _tool_filename(name)
    candidates: list[Path] = []
    for variable in TOOL_ENV_VARS.get(name, ()):
        raw = os.getenv(variable, "").strip().strip('"')
        if not raw:
            continue
        configured = Path(raw).expanduser()
        if configured.is_dir():
            candidates.append(configured / filename)
        else:
            candidates.append(configured)
    project_root = Path(__file__).resolve().parent.parent
    executable_dir = Path(sys.executable).resolve().parent
    candidates.extend([
        executable_dir / filename,
        project_root / "ffmpeg" / "bin" / filename,
        project_root / "resources" / "ffmpeg" / "bin" / filename,
        project_root / "resources" / "bin" / filename,
    ])
    if os.name == "nt":
        local_app_data = os.getenv("LOCALAPPDATA", "")
        if local_app_data:
            local = Path(local_app_data)
            candidates.append(local / "Microsoft" / "WinGet" / "Links" / filename)
            packages = local / "Microsoft" / "WinGet" / "Packages"
            if packages.is_dir():
                for package in sorted(packages.glob("Gyan.FFmpeg*")):
                    candidates.extend(sorted(package.glob(f"ffmpeg-*/bin/{filename}")))
            candidates.extend([
                local / "Microsoft" / "WinGet" / "Packages" / "Gyan.FFmpeg" / "bin" / filename,
            ])
        for variable in ("ProgramFiles", "ProgramFiles(x86)"):
            folder = os.getenv(variable, "")
            if folder:
                candidates.extend([
                    Path(folder) / "ffmpeg" / "bin" / filename,
                    Path(folder) / "FFmpeg" / "bin" / filename,
                ])
        candidates.extend([
            Path("C:/ffmpeg/bin") / filename,
            Path("C:/ProgramData/chocolatey/bin") / filename,
        ])
    else:
        candidates.extend([
            Path("/opt/homebrew/bin") / filename,
            Path("/usr/local/bin") / filename,
            Path("/usr/bin") / filename,
            Path("/bin") / filename,
        ])
    return candidates


def tool_executable(name: str) -> str:
    """Return a usable path or command name for an external media tool."""
    for candidate in _candidate_paths(name):
        try:
            if candidate.is_file():
                return str(candidate)
        except OSError:
            continue
    found = shutil.which(name)
    if found:
        return found
    return name


def tool_available(name: str) -> bool:
    """Return True when the tool can be resolved to an existing file."""
    resolved = tool_executable(name)
    try:
        if Path(resolved).is_file():
            return True
    except OSError:
        pass
    return shutil.which(resolved) is not None
