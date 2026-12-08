"""Service Discovery Registry (replaces Netflix Eureka).

Services register their name and network address, send heartbeats, and
the API Gateway resolves service names (e.g. 'incident-service') dynamically.
"""

from __future__ import annotations

import time
from dataclasses import asdict, dataclass, field

from fastapi import APIRouter, FastAPI, HTTPException
from pydantic import BaseModel, Field

DEFAULT_TTL_SECONDS = 60.0


@dataclass
class ServiceInstance:
    """Registered microservice instance."""

    service_name: str
    instance_id: str
    base_url: str
    health_url: str = ""
    metadata: dict[str, str] = field(default_factory=dict)
    last_heartbeat: float = field(default_factory=time.monotonic)


class ServiceRegistry:
    """In-memory service directory with heartbeat TTL expiration."""

    def __init__(self, ttl_seconds: float = DEFAULT_TTL_SECONDS) -> None:
        self.ttl_seconds = ttl_seconds
        self._services: dict[str, dict[str, ServiceInstance]] = {}
        self._rr_cursor: dict[str, int] = {}

    def _prune_expired(self) -> None:
        now = time.monotonic()
        for service_name in list(self._services.keys()):
            instances = self._services[service_name]
            expired_ids = [
                iid
                for iid, inst in instances.items()
                if (now - inst.last_heartbeat) > self.ttl_seconds
            ]
            for iid in expired_ids:
                del instances[iid]
            if not instances:
                del self._services[service_name]

    def register(
        self,
        *,
        service_name: str,
        instance_id: str,
        base_url: str,
        health_url: str = "",
        metadata: dict[str, str] | None = None,
    ) -> ServiceInstance:
        """Register or refresh a service instance."""
        inst = ServiceInstance(
            service_name=service_name,
            instance_id=instance_id,
            base_url=base_url.rstrip("/"),
            health_url=health_url,
            metadata=metadata or {},
            last_heartbeat=time.monotonic(),
        )
        self._services.setdefault(service_name, {})[instance_id] = inst
        return inst

    def heartbeat(self, service_name: str, instance_id: str) -> bool:
        """Renew TTL for an existing instance."""
        inst = self._services.get(service_name, {}).get(instance_id)
        if inst is None:
            return False
        inst.last_heartbeat = time.monotonic()
        return True

    def deregister(self, service_name: str, instance_id: str) -> bool:
        """Remove an instance from the directory."""
        instances = self._services.get(service_name)
        if not instances or instance_id not in instances:
            return False
        del instances[instance_id]
        if not instances:
            del self._services[service_name]
        return True

    def list_all(self) -> dict[str, list[dict[str, object]]]:
        """Return all active services and their instances."""
        self._prune_expired()
        return {
            name: [asdict(inst) for inst in instances.values()]
            for name, instances in self._services.items()
        }

    def resolve(self, service_name: str) -> ServiceInstance | None:
        """Resolve a service name to an active instance using round-robin."""
        self._prune_expired()
        instances = list(self._services.get(service_name, {}).values())
        if not instances:
            return None
        idx = self._rr_cursor.get(service_name, 0) % len(instances)
        self._rr_cursor[service_name] = idx + 1
        return instances[idx]


registry = ServiceRegistry()
router = APIRouter(prefix="/registry", tags=["Service Discovery"])


class RegisterRequest(BaseModel):
    """Payload for registering a service instance."""

    service_name: str = Field(..., min_length=2)
    instance_id: str = Field(..., min_length=1)
    base_url: str = Field(..., min_length=4)
    health_url: str = ""
    metadata: dict[str, str] = Field(default_factory=dict)


class HeartbeatRequest(BaseModel):
    """Payload for renewing a service heartbeat."""

    service_name: str
    instance_id: str


@router.post("/register")
async def register_service(payload: RegisterRequest) -> dict[str, object]:
    """Register a microservice in the directory."""
    inst = registry.register(
        service_name=payload.service_name,
        instance_id=payload.instance_id,
        base_url=payload.base_url,
        health_url=payload.health_url,
        metadata=payload.metadata,
    )
    return {"status": "registered", "instance": asdict(inst)}


@router.post("/heartbeat")
async def heartbeat(payload: HeartbeatRequest) -> dict[str, str]:
    """Renew an instance's registration TTL."""
    ok = registry.heartbeat(payload.service_name, payload.instance_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Service instance not registered")
    return {"status": "alive"}


@router.delete("/deregister/{service_name}/{instance_id}")
async def deregister_service(service_name: str, instance_id: str) -> dict[str, str]:
    """Deregister a service instance."""
    ok = registry.deregister(service_name, instance_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Service instance not found")
    return {"status": "deregistered"}


@router.get("/services")
async def list_services() -> dict[str, object]:
    """List all active registered services."""
    return {"services": registry.list_all()}


@router.get("/resolve/{service_name}")
async def resolve_service(service_name: str) -> dict[str, object]:
    """Resolve a service name to a live instance URL."""
    inst = registry.resolve(service_name)
    if inst is None:
        raise HTTPException(status_code=404, detail=f"Service '{service_name}' not available")
    return {"service_name": service_name, "instance": asdict(inst)}


def create_app() -> FastAPI:
    """Standalone Service Discovery FastAPI application."""
    app = FastAPI(title="OPSai Service Registry", version="1.0.0")
    app.include_router(router)

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "UP", "service": "service-registry"}

    return app


app = create_app()
