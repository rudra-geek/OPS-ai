"""Service Discovery Registry (replaces Netflix Eureka)."""

from __future__ import annotations

import time
from dataclasses import asdict, dataclass, field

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
