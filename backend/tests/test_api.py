"""End-to-end tests for the OPSai FastAPI platform."""

from __future__ import annotations

import asyncio
import os
import tempfile
import unittest

# Force isolated SQLite DB & in-memory Redis for deterministic tests
_TEMP_DB = os.path.join(tempfile.gettempdir(), "opsai_test.db")
if os.path.exists(_TEMP_DB):
    os.remove(_TEMP_DB)

os.environ["DATABASE_URL"] = f"sqlite:///{_TEMP_DB}"
os.environ["OPSAI_FORCE_MEMORY_REDIS"] = "true"

import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import config_store  # noqa: E402
from app.main import app  # noqa: E402
from app.utils.circuit_breaker import circuit_registry  # noqa: E402
from app.utils.redis_store import redis_store  # noqa: E402


class TestOPSaiFastAPI(unittest.TestCase):
    """Covers Gateway, Auth/JWT, Redis, Registry, Config, Domain Services, and Circuit Breaker."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)
        cls.client.__enter__()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.client.__exit__(None, None, None)
        if os.path.exists(_TEMP_DB):
            os.remove(_TEMP_DB)

    def setUp(self) -> None:
        asyncio.run(redis_store.reset_memory())
        config_store.reload()

    def _register_and_login(self, email: str, role: str = "engineer") -> str:
        self.client.post(
            "/api/auth/register",
            json={
                "email": email,
                "full_name": "Test User",
                "password": "StrongPassword123!",
                "role": role,
            },
        )
        resp = self.client.post(
            "/api/auth/login",
            json={"email": email, "password": "StrongPassword123!"},
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        return resp.json()["access_token"]

    def test_health_and_auth_jwt_logout_flow(self) -> None:
        health = self.client.get("/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json()["framework"], "fastapi")

        # Unauthenticated request blocked at API Gateway
        unauth = self.client.get("/api/incidents")
        self.assertEqual(unauth.status_code, 401)

        token = self._register_and_login("alice@opsai.dev", role="engineer")
        headers = {"Authorization": f"Bearer {token}"}

        me = self.client.get("/api/auth/me", headers=headers)
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()["email"], "alice@opsai.dev")

        # Logout revokes JWT in Redis
        out = self.client.post("/api/auth/logout", headers=headers)
        self.assertEqual(out.status_code, 200)

        after_logout = self.client.get("/api/auth/me", headers=headers)
        self.assertEqual(after_logout.status_code, 401)

    def test_service_registry_and_config_server(self) -> None:
        token = self._register_and_login("bob@opsai.dev")
        headers = {"Authorization": f"Bearer {token}"}

        reg = self.client.post(
            "/api/registry/register",
            headers=headers,
            json={
                "service_name": "incident-service",
                "instance_id": "inc-2",
                "base_url": "http://10.0.0.42:8001",
            },
        )
        self.assertEqual(reg.status_code, 200)

        resolved = self.client.get("/api/registry/resolve/incident-service", headers=headers)
        self.assertEqual(resolved.status_code, 200)
        self.assertIn("instance", resolved.json())

        cfg = self.client.get("/api/config", headers=headers)
        self.assertEqual(cfg.status_code, 200)
        self.assertEqual(cfg.json()["config"]["gateway"]["rate_limit_per_minute"], 100)

    def test_rate_limiting_in_gateway(self) -> None:
        token = self._register_and_login("ratelimit@opsai.dev")
        headers = {"Authorization": f"Bearer {token}"}

        # Temporarily lower rate limit via Config Server
        patch = self.client.patch(
            "/api/config",
            headers=headers,
            json={"section": "gateway", "key": "rate_limit_per_minute", "value": 3},
        )
        self.assertEqual(patch.status_code, 200)

        # Request 1 was the PATCH above; requests 2 and 3 should succeed, 4th should 429
        self.assertEqual(self.client.get("/api/auth/me", headers=headers).status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me", headers=headers).status_code, 200)
        blocked = self.client.get("/api/auth/me", headers=headers)
        self.assertEqual(blocked.status_code, 429)

    def test_services_cache_incidents_approvals_policies(self) -> None:
        eng_token = self._register_and_login("eng@opsai.dev", role="engineer")
        approver_token = self._register_and_login("lead@opsai.dev", role="approver")
        eng_h = {"Authorization": f"Bearer {eng_token}"}
        app_h = {"Authorization": f"Bearer {approver_token}"}

        # Create Service & verify Redis caching
        svc = self.client.post(
            "/api/services",
            headers=eng_h,
            json={"name": "payments-api", "owner_team": "core", "tier": "tier-0"},
        )
        self.assertEqual(svc.status_code, 201)
        svc_id = svc.json()["id"]

        first_list = self.client.get("/api/services", headers=eng_h)
        self.assertEqual(first_list.json()["source"], "database")
        second_list = self.client.get("/api/services", headers=eng_h)
        self.assertEqual(second_list.json()["source"], "redis-cache")

        # Create Incident & Triage with distributed lock
        inc = self.client.post(
            "/api/incidents",
            headers=eng_h,
            json={
                "title": "High 5xx rate on payments-api",
                "severity": "critical",
                "service_id": svc_id,
            },
        )
        self.assertEqual(inc.status_code, 201)
        inc_id = inc.json()["id"]

        triage = self.client.post(f"/api/incidents/{inc_id}/triage", headers=eng_h)
        self.assertEqual(triage.status_code, 200)
        self.assertEqual(triage.json()["incident"]["status"], "investigating")

        # Request Approval; engineer cannot decide (403), approver can (200)
        req_app = self.client.post(
            "/api/approvals",
            headers=eng_h,
            json={"incident_id": inc_id, "action_type": "rollback", "reason": "Stop 5xx spike"},
        )
        self.assertEqual(req_app.status_code, 201)
        app_id = req_app.json()["id"]

        forbidden = self.client.post(
            f"/api/approvals/{app_id}/decide",
            headers=eng_h,
            json={"decision": "approved", "decision_note": "self-approve"},
        )
        self.assertEqual(forbidden.status_code, 403)

        approved = self.client.post(
            f"/api/approvals/{app_id}/decide",
            headers=app_h,
            json={"decision": "approved", "decision_note": "Approved by SRE lead"},
        )
        self.assertEqual(approved.status_code, 200)
        self.assertEqual(approved.json()["status"], "approved")

        # Policy creation (approver/admin) & evaluation
        pol = self.client.post(
            "/api/policies",
            headers=app_h,
            json={
                "name": "page-oncall-critical",
                "condition_expr": "critical",
                "action": "page_primary_oncall",
            },
        )
        self.assertEqual(pol.status_code, 201)

        eval_resp = self.client.post(
            "/api/policies/evaluate",
            headers=eng_h,
            json={"severity": "critical", "service_tier": "tier-0"},
        )
        self.assertEqual(eval_resp.status_code, 200)
        self.assertGreaterEqual(eval_resp.json()["matched_count"], 1)

    def test_ai_circuit_breaker_trips_and_serves_fallback(self) -> None:
        token = self._register_and_login("ai@opsai.dev")
        headers = {"Authorization": f"Bearer {token}"}

        breaker = circuit_registry.get("ai-provider")
        asyncio.run(breaker.reset())

        # Trigger 3 failures (threshold=3 in config.yaml) -> circuit opens
        for _ in range(3):
            resp = self.client.post(
                "/api/ai/analyze",
                headers=headers,
                json={"prompt": "Why is DB slow?", "simulate_failure": True},
            )
            self.assertEqual(resp.status_code, 200)
            self.assertTrue(resp.json()["fallback_used"])

        # Next call even with simulate_failure=False is short-circuited while OPEN
        open_resp = self.client.post(
            "/api/ai/analyze",
            headers=headers,
            json={"prompt": "Why is DB slow?", "simulate_failure": False},
        )
        self.assertEqual(open_resp.status_code, 200)
        self.assertTrue(open_resp.json()["fallback_used"])
        self.assertEqual(open_resp.json()["circuit_state"], "OPEN")


if __name__ == "__main__":
    unittest.main()
