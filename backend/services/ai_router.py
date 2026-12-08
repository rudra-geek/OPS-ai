"""AI Assistant & Incident Analysis router protected by a Circuit Breaker."""

from __future__ import annotations

import os
from typing import Any

import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from backend.config_server.app import config_store
from backend.shared.circuit_breaker import circuit_registry
from backend.shared.security import get_current_user

router = APIRouter(prefix="/ai", tags=["AI"])


class AIAnalyzeRequest(BaseModel):
    """Prompt payload for AI incident/ops analysis."""

    prompt: str = Field(..., min_length=1)
    model: str | None = None
    simulate_failure: bool = False


async def _call_upstream_ai(prompt: str, model: str, simulate_failure: bool) -> dict[str, Any]:
    if simulate_failure:
        raise RuntimeError("Simulated upstream AI provider failure")

    api_key = os.getenv("AI_PROVIDER_API_KEY", "").strip()
    base_url = os.getenv("AI_PROVIDER_BASE_URL", "https://api.openai.com/v1").rstrip("/")

    if not api_key:
        return {
            "provider": "local-ops-core",
            "model": model,
            "fallback_used": False,
            "response": (
                f"[OPSai Local Core] Analyzed request: '{prompt[:120]}'. "
                "Recommended next steps: inspect service health, verify Redis/DB latency, "
                "and check recent config changes."
            ),
        }

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            f"{base_url}/chat/completions",
            headers={"Authorization": f"Bearer {api_key}"},
            json={
                "model": model,
                "messages": [
                    {"role": "system", "content": "You are OPSai, an SRE and incident assistant."},
                    {"role": "user", "content": prompt},
                ],
                "temperature": 0.3,
            },
        )
        resp.raise_for_status()
        data = resp.json()
        text = data["choices"][0]["message"]["content"]
        return {
            "provider": "upstream-ai",
            "model": model,
            "fallback_used": False,
            "response": text,
        }


@router.post("/analyze")
async def analyze_with_circuit_breaker(
    payload: AIAnalyzeRequest,
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Call the AI provider through a Circuit Breaker with graceful fallback."""
    cb_cfg = config_store.get_all().get("circuit_breaker", {})
    ai_cfg = config_store.get_all().get("ai", {})

    breaker = circuit_registry.get(
        "ai-provider",
        failure_threshold=int(cb_cfg.get("failure_threshold", 3)),
        recovery_timeout_seconds=float(cb_cfg.get("recovery_timeout_seconds", 30)),
    )
    model = payload.model or str(ai_cfg.get("default_model", "ops-core"))

    def _fallback(exc: Exception) -> dict[str, Any]:
        return {
            "provider": "circuit-breaker-fallback",
            "model": model,
            "fallback_used": True,
            "circuit_state": breaker.state.value,
            "reason": str(exc),
            "response": (
                "AI provider is temporarily unavailable. Fallback triage: "
                "check /registry/services for degraded instances and /incidents for open alerts."
            ),
        }

    result = await breaker.call(
        lambda: _call_upstream_ai(payload.prompt, model, payload.simulate_failure),
        fallback=_fallback,
    )
    result["circuit_state"] = breaker.state.value
    return result


@router.get("/circuit-status")
async def get_circuit_status(
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Inspect all circuit breaker states."""
    return {"breakers": circuit_registry.all_snapshots()}
