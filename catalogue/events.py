"""Kafka producer for catalogue change events.

Books, authors and series that are upserted into MongoDB are published as
events so the discovery service can refresh its Qdrant vectors. Kafka is
optional: if the broker is down, publishing becomes a no-op and the catalogue
API keeps working.
"""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Any, Iterable
from uuid import uuid4

from aiokafka import AIOKafkaProducer

from .config import settings

logger = logging.getLogger(__name__)

_producer: AIOKafkaProducer | None = None
_enabled = False
_published = 0


def topic_names() -> dict[str, str]:
    prefix = settings.KAFKA_TOPIC_PREFIX.strip().strip(".") or "catalogue"
    return {
        "book": f"{prefix}.book.ingested",
        "author": f"{prefix}.author.upserted",
        "series": f"{prefix}.series.ingested",
    }


def is_enabled() -> bool:
    return _enabled


def published_count() -> int:
    return _published


async def start_events() -> None:
    global _producer, _enabled, _published
    if not settings.KAFKA_ENABLED:
        logger.info("Kafka events disabled by KAFKA_ENABLED=false")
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
            "Kafka producer ready at %s (topics: %s)",
            settings.KAFKA_BOOTSTRAP_SERVERS,
            ", ".join(topic_names().values()),
        )
    except Exception as exc:
        _producer = None
        _enabled = False
        logger.warning("Kafka unavailable; change events disabled: %s", exc)


async def stop_events() -> None:
    global _producer, _enabled
    if _producer is not None:
        await _producer.stop()
        _producer = None
    _enabled = False


async def publish(kind: str, key: str, payload: dict[str, Any]) -> bool:
    """Publish one event. Never raises: catalogue requests must not fail on Kafka."""
    global _published
    if not _enabled or _producer is None:
        return False
    try:
        await _producer.send_and_wait(topic_names()[kind], key=key, value=payload)
        _published += 1
        return True
    except Exception as exc:
        logger.warning("Could not publish %s event: %s", kind, exc)
        return False


def _doc_id(doc: dict[str, Any]) -> str:
    """Get the record id from a doc, whether it has _id (raw) or id (serialized)."""
    return str(doc.get("_id") or doc.get("id") or "")


def _base_event(event_type: str, record_id: str) -> dict[str, Any]:
    return {
        "event_id": str(uuid4()),
        "type": event_type,
        "occurred_at": datetime.now(timezone.utc).isoformat(),
        "source": "catalogue",
        "record_id": str(record_id),
    }


def book_event(doc: dict[str, Any]) -> dict[str, Any]:
    event = _base_event("book.ingested", _doc_id(doc))
    event.update(
        {
            "book_id": _doc_id(doc),
            "title": doc.get("title"),
            "authors": doc.get("authors") or [],
            "language": doc.get("language"),
            "series": doc.get("series"),
        }
    )
    return event


def author_event(doc: dict[str, Any]) -> dict[str, Any]:
    event = _base_event("author.upserted", _doc_id(doc))
    event.update(
        {
            "author_id": _doc_id(doc),
            "name": doc.get("name"),
            "normalized_name": doc.get("normalized_name"),
            "language": doc.get("language"),
            "book_ids": [str(book_id) for book_id in doc.get("book_ids") or []],
        }
    )
    return event


def series_event(doc: dict[str, Any]) -> dict[str, Any]:
    event = _base_event("series.ingested", _doc_id(doc))
    event.update(
        {
            "series_id": _doc_id(doc),
            "name": doc.get("name"),
            "normalized_name": doc.get("normalized_name"),
            "language": doc.get("language"),
            "book_ids": [str(book_id) for book_id in doc.get("book_ids") or []],
        }
    )
    return event


async def publish_books(docs: Iterable[dict[str, Any]]) -> None:
    items = list(docs)
    if not items:
        return
    await asyncio.gather(
        *(
            publish("book", _doc_id(doc), book_event(doc))
            for doc in items
        )
    )


async def publish_authors(docs: Iterable[dict[str, Any]]) -> None:
    items = list(docs)
    if not items:
        return
    await asyncio.gather(
        *(
            publish("author", _doc_id(doc), author_event(doc))
            for doc in items
        )
    )


async def publish_series(docs: Iterable[dict[str, Any]]) -> None:
    items = list(docs)
    if not items:
        return
    await asyncio.gather(
        *(
            publish("series", _doc_id(doc), series_event(doc))
            for doc in items
        )
    )


__all__ = [
    "is_enabled",
    "published_count",
    "publish_authors",
    "publish_books",
    "publish_series",
    "start_events",
    "stop_events",
    "topic_names",
]
