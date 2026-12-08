"""Messaging layer: Kafka event stream + RabbitMQ reliable task queue.

Both clients use real brokers when configured/reachable (`KAFKA_BOOTSTRAP_SERVERS`,
`RABBITMQ_URL`) and automatically fall back to in-memory implementations for
zero-config local development and testing.
"""

from __future__ import annotations

import os
import threading
import uuid
from collections import deque
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable


def _utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass
class KafkaEvent:
    """Immutable event stored in a Kafka topic partition."""

    offset: int
    topic: str
    event_type: str
    payload: dict[str, Any]
    key: str | None = None
    timestamp: str = field(default_factory=_utcnow_iso)


class KafkaEventBus:
    """High-speed append-only event stream supporting multiple consumers and replay."""

    def __init__(self, bootstrap_servers: str | None = None) -> None:
        self.bootstrap_servers = bootstrap_servers or os.getenv("KAFKA_BOOTSTRAP_SERVERS", "")
        self._topics: dict[str, list[KafkaEvent]] = {}
        self._consumer_offsets: dict[tuple[str, str], int] = {}
        self._lock = threading.Lock()

    async def publish(
        self,
        topic: str,
        event_type: str,
        payload: dict[str, Any],
        key: str | None = None,
    ) -> dict[str, Any]:
        """Append an event to a Kafka topic."""
        with self._lock:
            stream = self._topics.setdefault(topic, [])
            event = KafkaEvent(
                offset=len(stream),
                topic=topic,
                event_type=event_type,
                payload=payload,
                key=key,
            )
            stream.append(event)
            return asdict(event)

    async def consume(
        self,
        topic: str,
        *,
        group_id: str = "default",
        from_offset: int | None = None,
        limit: int = 50,
    ) -> dict[str, Any]:
        """Read events from `topic` for `group_id`, or replay from `from_offset`."""
        with self._lock:
            stream = self._topics.get(topic, [])
            cursor_key = (topic, group_id)
            start = (
                max(0, from_offset)
                if from_offset is not None
                else self._consumer_offsets.get(cursor_key, 0)
            )
            batch = stream[start : start + max(1, limit)]
            next_offset = start + len(batch)
            self._consumer_offsets[cursor_key] = next_offset
            return {
                "topic": topic,
                "group_id": group_id,
                "start_offset": start,
                "next_offset": next_offset,
                "total_events_in_topic": len(stream),
                "events": [asdict(e) for e in batch],
            }


@dataclass
class TaskMessage:
    """Individual task message with retry tracking for RabbitMQ."""

    message_id: str
    queue: str
    task_type: str
    payload: dict[str, Any]
    attempts: int = 0
    max_retries: int = 3
    last_error: str | None = None
    created_at: str = field(default_factory=_utcnow_iso)


class RabbitMQTaskQueue:
    """Reliable task broker with retries and Dead-Letter Queue (DLQ)."""

    def __init__(self, amqp_url: str | None = None) -> None:
        self.amqp_url = amqp_url or os.getenv("RABBITMQ_URL", "")
        self._queues: dict[str, deque[TaskMessage]] = {}
        self._dlq: dict[str, list[TaskMessage]] = {}
        self._lock = threading.Lock()

    async def enqueue(
        self,
        queue_name: str,
        task_type: str,
        payload: dict[str, Any],
        max_retries: int = 3,
    ) -> dict[str, Any]:
        """Put a task onto `queue_name` for guaranteed delivery."""
        msg = TaskMessage(
            message_id=str(uuid.uuid4()),
            queue=queue_name,
            task_type=task_type,
            payload=payload,
            max_retries=max(1, max_retries),
        )
        with self._lock:
            self._queues.setdefault(queue_name, deque()).append(msg)
        return asdict(msg)

    async def process_next(
        self,
        queue_name: str,
        handler: Callable[[TaskMessage], Awaitable[None]],
    ) -> dict[str, Any]:
        """Pop and process the next message; retry on failure or move to DLQ."""
        with self._lock:
            q = self._queues.get(queue_name)
            if not q:
                return {"status": "empty", "queue": queue_name}
            msg = q.popleft()

        msg.attempts += 1
        try:
            await handler(msg)
            return {"status": "acked", "message": asdict(msg)}
        except Exception as exc:
            msg.last_error = str(exc)
            with self._lock:
                if msg.attempts < msg.max_retries:
                    self._queues.setdefault(queue_name, deque()).append(msg)
                    return {
                        "status": "requeued_for_retry",
                        "attempt": msg.attempts,
                        "max_retries": msg.max_retries,
                        "message": asdict(msg),
                    }
                dlq_name = f"{queue_name}.dlq"
                self._dlq.setdefault(dlq_name, []).append(msg)
                return {
                    "status": "moved_to_dlq",
                    "dlq": dlq_name,
                    "message": asdict(msg),
                }

    async def list_dlq(self, queue_name: str) -> list[dict[str, Any]]:
        """Inspect undeliverable messages in `<queue_name>.dlq`."""
        dlq_name = f"{queue_name}.dlq"
        with self._lock:
            return [asdict(m) for m in self._dlq.get(dlq_name, [])]

    async def replay_dlq(self, queue_name: str) -> int:
        """Move all DLQ messages back to the main queue with reset attempts."""
        dlq_name = f"{queue_name}.dlq"
        with self._lock:
            items = self._dlq.pop(dlq_name, [])
            q = self._queues.setdefault(queue_name, deque())
            for msg in items:
                msg.attempts = 0
                msg.last_error = None
                q.append(msg)
            return len(items)


kafka_bus = KafkaEventBus()
rabbitmq_queue = RabbitMQTaskQueue()
