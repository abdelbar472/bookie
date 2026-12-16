"""Kafka consumer that refreshes Qdrant when catalogue or core data changes.

Subscribes to catalogue book/author/series events and ``core.user.interaction``.
Book records are fetched over the gRPC BookService boundary first; direct
MongoDB reads are only a fallback. Kafka is optional: discovery still works
without a broker.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
from typing import Any

from aiokafka import AIOKafkaConsumer

from . import catalogue_client
from .config import settings
from .database import database
from .interactions import update_user_from_interaction
from .vector import upsert_book_docs

logger = logging.getLogger(__name__)

_consumer: AIOKafkaConsumer | None = None
_task: asyncio.Task | None = None
_stats: dict[str, Any] = {
    "processed": 0,
    "books": 0,
    "authors": 0,
    "series": 0,
    "interactions": 0,
    "errors": 0,
    "grpc_fetches": 0,
    "grpc_books": 0,
    "mongo_fallbacks": 0,
    "last_event": None,
    "last_book_ids": [],
}


def interaction_topic() -> str:
    return settings.USER_INTERACTION_TOPIC.strip() or "core.user.interaction"


def topic_names() -> list[str]:
    prefix = settings.KAFKA_TOPIC_PREFIX.strip().strip(".") or "catalogue"
    return [
        f"{prefix}.book.ingested",
        f"{prefix}.author.upserted",
        f"{prefix}.series.ingested",
        interaction_topic(),
    ]


def is_running() -> bool:
    return _consumer is not None and _task is not None and not _task.done()


def status() -> dict[str, Any]:
    return {
        "enabled": settings.KAFKA_ENABLED,
        "running": is_running(),
        "bootstrap_servers": settings.KAFKA_BOOTSTRAP_SERVERS,
        "group_id": settings.KAFKA_CONSUMER_GROUP,
        "topics": topic_names(),
        "catalogue_grpc": catalogue_client.status(),
        "stats": dict(_stats),
    }


async def start_consumer() -> None:
    global _consumer, _task
    if not settings.KAFKA_ENABLED:
        logger.info("Kafka consumer disabled by KAFKA_ENABLED=false")
        return
    try:
        consumer = AIOKafkaConsumer(
            *topic_names(),
            bootstrap_servers=settings.KAFKA_BOOTSTRAP_SERVERS,
            group_id=settings.KAFKA_CONSUMER_GROUP,
            auto_offset_reset="latest",
            enable_auto_commit=True,
            value_deserializer=lambda raw: json.loads(raw.decode("utf-8")),
            request_timeout_ms=5000,
        )
        await consumer.start()
        _consumer = consumer
        _task = asyncio.create_task(_consume(consumer))
        logger.info("Kafka consumer ready: %s", ", ".join(topic_names()))
    except Exception as exc:
        _consumer = None
        _task = None
        logger.warning("Kafka consumer unavailable; events ignored: %s", exc)


async def _consume(consumer: AIOKafkaConsumer) -> None:
    try:
        async for message in consumer:
            await _handle(message.topic, message.value)
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        logger.warning("Kafka consumer loop stopped: %s", exc)


async def _index_by_ids(book_ids: list[str]) -> int:
    """Fetch books via gRPC, falling back to MongoDB, then embed them."""
    ids = list(dict.fromkeys(str(book_id) for book_id in book_ids if str(book_id).strip()))
    if not ids:
        return 0

    grpc_docs = await catalogue_client.get_books_by_ids(ids)
    if grpc_docs:
        _stats["grpc_fetches"] += 1
        _stats["grpc_books"] += len(grpc_docs)
        await upsert_book_docs(grpc_docs)
        return len(grpc_docs)

    _stats["mongo_fallbacks"] += 1
    docs = await database.books.find({"_id": {"$in": ids}}).to_list(
        length=max(1, len(ids))
    )
    await upsert_book_docs(docs)
    return len(docs)


async def _index_by_author(name: str, normalized: str) -> list[str]:
    """Find an author's books via gRPC first, then MongoDB if needed."""
    grpc_docs = await catalogue_client.get_books_by_author(name)
    if grpc_docs:
        _stats["grpc_fetches"] += 1
        _stats["grpc_books"] += len(grpc_docs)
        await upsert_book_docs(grpc_docs)
        return [str(doc.get("_id") or doc.get("id")) for doc in grpc_docs]

    _stats["mongo_fallbacks"] += 1
    query: dict[str, Any] = {"authors": name}
    if normalized:
        query = {
            "$or": [
                {"authors": name},
                {"normalized_authors": normalized},
            ]
        }
    docs = await database.books.find(query).to_list(length=100)
    await upsert_book_docs(docs)
    return [str(doc.get("_id") or doc.get("id")) for doc in docs]


async def _handle(topic: str, event: Any) -> None:
    if not isinstance(event, dict):
        _stats["errors"] += 1
        return

    book_ids: list[str] = []
    kind = "unknown"
    label = event.get("type") or topic
    try:
        if topic == interaction_topic() or topic.endswith(".user.interaction"):
            kind = "interactions"
            user_id = str(event.get("user_id") or "").strip()
            if not user_id:
                raise ValueError("user.interaction event is missing user_id")
            result = await update_user_from_interaction(
                user_id=user_id,
                book_id=str(event.get("book_id") or ""),
                interaction_type=str(event.get("interaction_type") or ""),
                value=float(event.get("value") or 0.0),
            )
            resolved = str(result.get("resolved_book_id") or "")
            book_ids = [resolved] if resolved else []
        elif topic.endswith(".book.ingested"):
            kind = "books"
            book_id = event.get("book_id") or event.get("record_id")
            if book_id:
                book_ids = [str(book_id)]
                await _index_by_ids(book_ids)
        elif topic.endswith(".author.upserted"):
            kind = "authors"
            name = str(event.get("name") or "").strip()
            normalized = str(event.get("normalized_name") or "").strip()
            if name or normalized:
                book_ids = await _index_by_author(name or normalized, normalized)
        elif topic.endswith(".series.ingested"):
            kind = "series"
            book_ids = [
                str(book_id)
                for book_id in (event.get("book_ids") or [])
                if str(book_id).strip()
            ]
            if book_ids:
                await _index_by_ids(book_ids)

        _stats["processed"] += 1
        _stats[kind] = _stats.get(kind, 0) + 1
        _stats["last_event"] = label
        _stats["last_book_ids"] = book_ids[:20]
        if kind == "interactions":
            logger.info("Kafka event %s: updated user profile", label)
        else:
            logger.info(
                "Kafka event %s: reindexed %d book(s)",
                label,
                len(book_ids),
            )
    except Exception as exc:
        _stats["errors"] += 1
        logger.warning("Could not handle Kafka event on %s: %s", topic, exc)


async def stop_consumer() -> None:
    global _consumer, _task
    if _task is not None:
        _task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await _task
        _task = None
    if _consumer is not None:
        await _consumer.stop()
        _consumer = None


__all__ = [
    "interaction_topic",
    "is_running",
    "start_consumer",
    "status",
    "stop_consumer",
    "topic_names",
]
