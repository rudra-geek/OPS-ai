"""Central configuration loader and dynamic Config Server (replaces Spring Cloud Config)."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import yaml
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

_ENV_LOADED = False


def load_env() -> None:
    """Load key=value pairs from root `.env` or `backend/.env` if present."""
    global _ENV_LOADED
    if _ENV_LOADED:
        return
    _ENV_LOADED = True

    backend_dir = Path(__file__).resolve().parent.parent.parent
    root_dir = backend_dir.parent
    candidates = [root_dir / ".env", backend_dir / ".env"]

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


load_env()

CONFIG_REPO_PATH = Path(
    os.getenv(
        "CONFIG_REPO_PATH",
        Path(__file__).resolve().parent.parent.parent / "config_repo" / "config.yaml",
    )
)


class ConfigStore:
    """In-memory view of the YAML config repository, reloadable at runtime."""

    def __init__(self, path: Path = CONFIG_REPO_PATH) -> None:
        self.path = path
        self._data: dict[str, Any] = {}
        self.reload()

    def reload(self) -> dict[str, Any]:
        """Reload configuration from disk."""
        if not self.path.exists():
            self._data = {}
            return self._data
        with self.path.open("r", encoding="utf-8") as fh:
            loaded = yaml.safe_load(fh) or {}
        self._data = loaded if isinstance(loaded, dict) else {}
        return self._data

    def get_all(self) -> dict[str, Any]:
        """Return full configuration dictionary."""
        return self._data

    def get_section(self, section: str) -> dict[str, Any] | Any:
        """Return a top-level configuration section."""
        if section not in self._data:
            raise KeyError(section)
        return self._data[section]

    def update_override(self, section: str, key: str, value: Any) -> dict[str, Any]:
        """Update a runtime setting or feature flag in memory."""
        if section not in self._data or not isinstance(self._data[section], dict):
            self._data[section] = {}
        self._data[section][key] = value
        return self._data[section]


config_store = ConfigStore()
router = APIRouter(prefix="/config", tags=["Config Server"])


class ConfigPatchRequest(BaseModel):
    """Payload to update a dynamic configuration key."""

    section: str
    key: str
    value: Any


@router.get("")
async def get_all_config() -> dict[str, Any]:
    """Return all central configuration settings and feature flags."""
    return {"source": str(config_store.path), "config": config_store.get_all()}


@router.get("/{section}")
async def get_config_section(section: str) -> dict[str, Any]:
    """Return a specific configuration section."""
    try:
        return {"section": section, "values": config_store.get_section(section)}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"Config section '{section}' not found") from exc


@router.post("/refresh")
async def refresh_config() -> dict[str, Any]:
    """Reload settings from the config repository without rebuilding services."""
    reloaded = config_store.reload()
    return {"status": "reloaded", "config": reloaded}


@router.patch("")
async def patch_config(payload: ConfigPatchRequest) -> dict[str, Any]:
    """Dynamically update a runtime setting or feature flag."""
    updated = config_store.update_override(payload.section, payload.key, payload.value)
    return {"status": "updated", "section": payload.section, "values": updated}
