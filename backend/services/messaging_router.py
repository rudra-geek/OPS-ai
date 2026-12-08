"""Messaging router for Kafka event streams and RabbitMQ task queues."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from backend.shared.messaging import TaskMessage, kafka_bus, rabbitmq_queue
from backend.shared.security import get_current_user

router = APIRouter(prefix="/messaging", tags=["Messaging (Kafka & RabbitMQ)"])


class KafkaPublishRequest(BaseModel):
    """Payload to publish an event to a Kafka topic."""

    topic: str = Field(default="ops.events", min_length=2)
    event_type: str = Field(..., min_length=2)
    payload: dict[str, Any] = Field(default_factory=dict)
    key: str | None = None


class RabbitEnqueueRequest(BaseModel):
    """Payload to enqueue an individual task in RabbitMQ."""

    queue_name: str = Field(default="ops.tasks", min_length=2)
    task_type: str = Field(..., min_length=2)
    payload: dict[str, Any] = Field(default_factory=dict)
    max_retries: int = Field(default=3, ge=1, le=10)


class RabbitProcessRequest(BaseModel):
    """Options when consuming/processing the next RabbitMQ task."""

    simulate_failure: bool = False


@router.post("/kafka/publish")
async def publish_kafka_event(
    body: KafkaPublishRequest,
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Publish a log, metric, or domain event to a Kafka topic."""
    event = await kafka_bus.publish(
        topic=body.topic,
        event_type=body.event_type,
        payload=body.payload,
        key=body.key,
    )
    return {"status": "published", "event": event}


@router.get("/kafka/consume/{topic}")
async def consume_kafka_events(
    topic: str,
    group_id: str = Query(default="default"),
    from_offset: int | None = Query(default=None, ge=0),
    limit: int = Query(default=50, ge=1, le=500),
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Consume events for a consumer group or replay from a specific offset."""
    return await kafka_bus.consume(
        topic=topic,
        group_id=group_id,
        from_offset=from_offset,
        limit=limit,
    )


@router.post("/rabbitmq/enqueue")
async def enqueue_rabbitmq_task(
    body: RabbitEnqueueRequest,
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Enqueue an individual task (e.g. send_slack_alert, run_approved_fix)."""
    msg = await rabbitmq_queue.enqueue(
        queue_name=body.queue_name,
        task_type=body.task_type,
        payload=body.payload,
        max_retries=body.max_retries,
    )
    return {"status": "queued", "message": msg}


@router.post("/rabbitmq/process/{queue_name}")
async def process_rabbitmq_task(
    queue_name: str,
    body: RabbitProcessRequest | None = None,
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Process next task in `queue_name`; retries failures and moves exhausted tasks to DLQ."""
    should_fail = bool(body and body.simulate_failure)

    async def _worker(msg: TaskMessage) -> None:
        if should_fail:
            raise RuntimeError(f"Task '{msg.task_type}' failed during execution")

    return await rabbitmq_queue.process_next(queue_name, _worker)


@router.get("/rabbitmq/dlq/{queue_name}")
async def inspect_dlq(
    queue_name: str,
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """List undeliverable messages currently in the Dead-Letter Queue."""
    items = await rabbitmq_queue.list_dlq(queue_name)
    return {"dlq": f"{queue_name}.dlq", "count": len(items), "messages": items}


@router.post("/rabbitmq/dlq/{queue_name}/replay")
async def replay_dlq(
    queue_name: str,
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Requeue all Dead-Letter Queue messages back onto the main queue."""
    requeued = await rabbitmq_queue.replay_dlq(queue_name)
    return {"queue": queue_name, "requeued_count": requeued}
