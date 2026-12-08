"""Lightweight zero-dependency .env loader."""

from __future__ import annotations

import os
from pathlib import Path

_LOADED = False


def load_env() -> None:
    """Load key=value pairs from root `.env` or `backend/.env` if present."""
    global _LOADED
    if _LOADED:
        return
    _LOADED = True

    root_dir = Path(__file__).resolve().parent.parent.parent
    candidates = [root_dir / ".env", root_dir / "backend" / ".env"]

    for env_path in candidates:
        if not env_path.is_file():
            continue
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val
        break
