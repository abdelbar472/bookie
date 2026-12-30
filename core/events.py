"""Kafka producer for social interaction events.

Social actions stay fast: ``core`` publishes an event and returns, while
``discovery`` rebuilds user vectors asynchronously. Kafka is optional – if the
broker is unavailable, publishing is skipped and the social API keeps working.
"""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Any
from uuid import UUID, uuid4

from aiokafka import AIOKafkaProducer

from .config import settings

logger = logging.getLogger(__name__)

_producer: AIOKafkaProducer | None = None
_enabled = False
_published = 0
_send_tasks: set[asyncio.Task[None]] = set()


def topic_name() -> str:
    return settings.USER_INTERACTION_TOPIC.strip() or "core.user.interaction"


def is_enabled() -> bool:
    return _enabled


def published_count() -> int:
    return _published


async def start_events() -> None:
    """Start the producer; never prevent core from starting when Kafka is down."""
    global _producer, _enabled, _published
    if not settings.KAFKA_ENABLED:
        logger.info("Kafka interaction events disabled by KAFKA_ENABLED=false")
        return
    try:
        producer = AIOKafkaProducer(
            bootstrap_servers=settings.KAFKA_BOOTSTRAP_SERVERS,
            client_id=settings.KAFKA_CLIENT_ID,
            key_serializer=lambda key: str(key).encode("utf-8") if key else None,
            value_serializer=lambda value: json.dumps(
                value, ensure_ascii=False, default=str
            ).encode("utf-8"),
            request_timeout_ms=5000,
        )
        await producer.start()
        _producer = producer
        _enabled = True
        _published = 0
        logger.info(
            "Kafka producer ready at %s (topic: %s)",
            settings.KAFKA_BOOTSTRAP_SERVERS,
            topic_name(),
        )
    except Exception as exc:
        _producer = None
        _enabled = False
        logger.warning("Kafka unavailable; interaction events disabled: %s", exc)


def _track_task(task: asyncio.Task[None]) -> None:
    _send_tasks.discard(task)
    if task.cancelled():
        return
    exc = task.exception()
    if exc is not None:
        logger.warning("Could not publish interaction event: %s", exc)


async def _send(payload: dict[str, Any]) -> None:
    global _published
    if _producer is None:
        return
    await _producer.send_and_wait(topic_name(), key=payload["user_id"], value=payload)
    _published += 1


async def publish_interaction(
    *,
    user_id: UUID | str,
    book_id: str,
    interaction_type: str,
    value: float = 0.0,
) -> bool:
    """Queue one interaction event without waiting for the broker acknowledgement."""
    if not _enabled or _producer is None:
        return False
    payload = {
        "event_id": str(uuid4()),
        "type": "user.interaction",
        "occurred_at": datetime.now(timezone.utc).isoformat(),
        "source": "core",
        "user_id": str(user_id),
        "book_id": str(book_id),
        "interaction_type": str(interaction_type).strip().lower(),
        "value": float(value),
    }
    task = asyncio.create_task(_send(payload))
    _send_tasks.add(task)
    task.add_done_callback(_track_task)
    return True


async def stop_events() -> None:
    """Flush queued events, then close the producer."""
    global _producer, _enabled
    if _send_tasks:
        await asyncio.gather(*list(_send_tasks), return_exceptions=True)
        _send_tasks.clear()
    if _producer is not None:
        await _producer.stop()
        _producer = None
    _enabled = False


__all__ = [
    "is_enabled",
    "published_count",
    "publish_interaction",
    "start_events",
    "stop_events",
    "topic_name",
]
