"""Qdrant embeddings for books/users, semantic search, recommendations and RAG.

Embeddings are generated locally with FastEmbed using a multilingual model, so
Arabic and English catalogue text work without an external embedding API key.
"""

from __future__ import annotations

import asyncio
import logging
import math
import uuid
from typing import Any, Iterable

import httpx
from fastapi import HTTPException
from fastembed import TextEmbedding
from qdrant_client import AsyncQdrantClient
from qdrant_client.http import models

from .config import settings
from .circuit_breaker import openai_breaker, CircuitBreakerOpenError

logger = logging.getLogger(__name__)

_client: AsyncQdrantClient | None = None
_embedder: TextEmbedding | None = None


def get_qdrant_client() -> AsyncQdrantClient:
    global _client
    if _client is None:
        _client = AsyncQdrantClient(
            url=settings.QDRANT_URL,
            api_key=settings.QDRANT_API_KEY or None,
            timeout=30,
        )
    return _client


def get_embedder() -> TextEmbedding:
    global _embedder
    if _embedder is None:
        logger.info("Loading embedding model: %s", settings.EMBEDDING_MODEL)
        _embedder = TextEmbedding(model_name=settings.EMBEDDING_MODEL)
    return _embedder


async def close_qdrant() -> None:
    global _client
    if _client is not None:
        await _client.close()
        _client = None


async def ping_qdrant() -> bool:
    try:
        await get_qdrant_client().get_collections()
        return True
    except Exception as exc:
        logger.warning("Qdrant ping failed: %s", exc)
        return False


async def require_qdrant() -> AsyncQdrantClient:
    if not await ping_qdrant():
        raise HTTPException(
            status_code=503,
            detail="Qdrant is unavailable. Start it with: docker compose up -d qdrant",
        )
    return get_qdrant_client()


async def ensure_collections() -> None:
    client = get_qdrant_client()
    vector_config = models.VectorParams(
        size=settings.EMBEDDING_DIM,
        distance=models.Distance.COSINE,
    )
    for name in (settings.QDRANT_BOOKS_COLLECTION, settings.QDRANT_USERS_COLLECTION):
        if not await client.collection_exists(name):
            await client.create_collection(
                collection_name=name,
                vectors_config=vector_config,
            )
            logger.info("Created Qdrant collection: %s", name)


def point_id(prefix: str, key: str) -> str:
    """Qdrant point ids must be integers or UUIDs; derive a stable UUID."""
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, f"bookiev2:{prefix}:{key}"))


async def embed_texts(texts: list[str]) -> list[list[float]]:
    """Embed texts off the event loop."""
    if not texts:
        return []
    def _run() -> list[list[float]]:
        # Loading the model can download weights; keep it off the event loop.
        embedder = get_embedder()
        return [
            vector.tolist()
            for vector in embedder.embed(
                texts,
                batch_size=settings.EMBEDDING_BATCH_SIZE,
            )
        ]

    vectors = await asyncio.to_thread(_run)
    if vectors and len(vectors[0]) != settings.EMBEDDING_DIM:
        logger.warning(
            "Embedding dimension mismatch: model=%s config=%s",
            len(vectors[0]),
            settings.EMBEDDING_DIM,
        )
    return vectors


def text_for_book(doc: dict[str, Any]) -> str:
    """Text used for a book embedding."""
    series = doc.get("series") or {}
    parts = [
        str(doc.get("title") or ""),
        " ".join(str(author) for author in doc.get("authors") or []),
        str(series.get("name") or ""),
        str(doc.get("description") or ""),
        " ".join(str(subject) for subject in doc.get("subjects") or []),
    ]
    return " | ".join(part.strip() for part in parts if part and part.strip())


def _chunks(items: list[Any], size: int) -> Iterable[list[Any]]:
    for start in range(0, len(items), size):
        yield items[start : start + size]


def _index_stats(indexed: int) -> dict[str, Any]:
    return {
        "books_indexed": indexed,
        "collections": [
            settings.QDRANT_BOOKS_COLLECTION,
            settings.QDRANT_USERS_COLLECTION,
        ],
        "model": settings.EMBEDDING_MODEL,
        "dimensions": settings.EMBEDDING_DIM,
    }


async def upsert_book_docs(docs: list[dict[str, Any]]) -> dict[str, Any]:
    """Embed already-fetched book documents and upsert them into Qdrant.

    Callers can supply documents from MongoDB or from catalogue over gRPC.
    """
    await ensure_collections()
    if not docs:
        return _index_stats(0)

    # Deduplicate by book_id to avoid upserting the same book multiple times.
    seen_ids: set[str] = set()
    unique_docs: list[dict[str, Any]] = []
    for doc in docs:
        book_id = str(doc.get("_id") or doc.get("id") or "")
        if book_id and book_id not in seen_ids:
            seen_ids.add(book_id)
            unique_docs.append(doc)

    if not unique_docs:
        return _index_stats(0)

    client = get_qdrant_client()
    indexed = 0
    for chunk in _chunks(unique_docs, max(1, settings.EMBEDDING_BATCH_SIZE)):
        texts = [text_for_book(doc) for doc in chunk]
        vectors = await embed_texts(texts)
        points = []
        for doc, vector in zip(chunk, vectors):
            book_id = str(doc.get("_id") or doc.get("id") or "")
            if not book_id:
                continue
            points.append(
                models.PointStruct(
                    id=point_id("book", book_id),
                    vector=vector,
                    payload={
                        "book_id": book_id,
                        "title": doc.get("title"),
                        "authors": doc.get("authors") or [],
                        "description": doc.get("description"),
                        "language": doc.get("language"),
                        "series": doc.get("series"),
                        "cover_url": doc.get("cover_url"),
                        "url": doc.get("url"),
                        "subjects": doc.get("subjects") or [],
                    },
                )
            )
        if points:
            await client.upsert(
                collection_name=settings.QDRANT_BOOKS_COLLECTION,
                points=points,
                wait=True,
            )
            indexed += len(points)

    return _index_stats(indexed)


async def reindex_books(
    db: Any,
    limit: int,
    book_ids: list[str] | None = None,
) -> dict[str, Any]:
    """Embed MongoDB books (optionally only ``book_ids``) and upsert into Qdrant."""
    query: dict[str, Any] = {}
    if book_ids:
        ids = [str(book_id) for book_id in book_ids]
        query = {"_id": {"$in": ids}}
        limit = max(limit, len(ids))
    docs = await db.books.find(query).to_list(length=limit)
    return await upsert_book_docs(docs)


def _search_result(point: Any) -> dict[str, Any]:
    payload = dict(point.payload or {})
    return {
        "book_id": payload.get("book_id"),
        "score": round(float(point.score), 6),
        "title": payload.get("title"),
        "authors": payload.get("authors") or [],
        "description": payload.get("description"),
        "language": payload.get("language"),
        "series": payload.get("series"),
        "cover_url": payload.get("cover_url"),
        "url": payload.get("url"),
    }


async def search_books_semantic(
    query: str,
    limit: int = 5,
    language: str | None = None,
) -> list[dict[str, Any]]:
    await ensure_collections()
    vector = (await embed_texts([query]))[0]
    query_filter = None
    if language:
        query_filter = models.Filter(
            must=[
                models.FieldCondition(
                    key="language",
                    match=models.MatchValue(value=language),
                )
            ]
        )
    response = await get_qdrant_client().query_points(
        collection_name=settings.QDRANT_BOOKS_COLLECTION,
        query=vector,
        limit=limit,
        query_filter=query_filter,
        with_payload=True,
    )
    return [_search_result(point) for point in response.points]


async def _get_book_vector(book_id: str, db: Any) -> list[float] | None:
    """Fetch a single book's vector from Qdrant, falling back to re-embedding.

    Used when computing a weighted user embedding from individual book vectors.
    """
    client = get_qdrant_client()
    try:
        records = await client.retrieve(
            collection_name=settings.QDRANT_BOOKS_COLLECTION,
            ids=[point_id("book", book_id)],
            with_vectors=True,
            with_payload=False,
        )
        if records:
            vector = records[0].vector
            if isinstance(vector, dict):
                vector = next(iter(vector.values()))
            return list(vector)
    except Exception as exc:
        logger.warning("Could not fetch Qdrant vector for book %s: %s", book_id, exc)
    # Fallback: re-embed from the catalogue document.
    try:
        doc = await db.books.find_one({"_id": book_id})
        if doc:
            vectors = await embed_texts([text_for_book(doc)])
            if vectors:
                return vectors[0]
    except Exception as exc:
        logger.warning("Could not re-embed book %s from MongoDB: %s", book_id, exc)
    return None


async def _weighted_average_vectors(
    weighted: list[tuple[list[float], float]],
) -> list[float] | None:
    """Compute the weighted average of vectors, normalized to unit length.

    Each ``(vector, weight)`` pair contributes proportionally to its weight,
    so higher-rated books pull a user's embedding toward their content.
    """
    if not weighted:
        return None
    dim = len(weighted[0][0])
    total_weight = 0.0
    accum = [0.0] * dim
    for vector, weight in weighted:
        if not vector or weight <= 0:
            continue
        for i, v in enumerate(vector):
            accum[i] += v * weight
        total_weight += weight
    if total_weight <= 0:
        return None
    result = [v / total_weight for v in accum]
    norm = math.sqrt(sum(v * v for v in result))
    if norm > 0:
        result = [v / norm for v in result]
    return result


async def upsert_user_vector(
    db: Any,
    user_id: str,
    liked_book_ids: list[str],
    profile_text: str = "",
    book_weights: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Embed one user from liked books plus optional free-text profile.

    When ``book_weights`` is provided (e.g. per-book ratings), the user vector
    is a weighted average of individual book vectors, so books the user rated
    higher influence the profile more. Each user thus gets their own distinct
    embedding, and recommendations change from user to user accordingly.

    Falls back to the original combined-text embedding when no weights are
    supplied.
    """
    await ensure_collections()
    liked = [str(book_id).strip() for book_id in liked_book_ids if str(book_id).strip()]
    weights = dict(book_weights or {})

    # Build weighted book vectors when weights are provided.
    weighted_vectors: list[tuple[list[float], float]] = []
    docs: list[dict[str, Any]] = []
    if liked:
        docs = (
            await db.books.find({"_id": {"$in": liked}}).to_list(
                length=max(1, len(liked))
            )
        )
        for doc in docs:
            book_id = str(doc.get("_id") or doc.get("id") or "")
            if not book_id:
                continue
            weight = float(weights.get(book_id, 1.0))
            vector = await _get_book_vector(book_id, db)
            if vector is None:
                vectors = await embed_texts([text_for_book(doc)])
                if vectors:
                    vector = vectors[0]
            if vector:
                weighted_vectors.append((vector, weight))

    profile_text = str(profile_text or "").strip()
    profile_vector: list[float] | None = None
    if profile_text:
        profile_vector = (await embed_texts([profile_text]))[0]

    # Compute the final user vector.
    if weighted_vectors and profile_vector is not None:
        combined = list(weighted_vectors)
        combined.append((profile_vector, 1.0))
        vector = await _weighted_average_vectors(combined)
    elif weighted_vectors:
        vector = await _weighted_average_vectors(weighted_vectors)
    elif profile_vector is not None:
        vector = profile_vector
    else:
        raise ValueError(
            "Provide profile_text or at least one known liked_book_ids value."
        )

    # Normalize so cosine distance behaves consistently.
    if vector:
        norm = math.sqrt(sum(v * v for v in vector))
        if norm > 0:
            vector = [v / norm for v in vector]

    stored_weights = {bid: float(weights.get(bid, 1.0)) for bid in liked}
    await get_qdrant_client().upsert(
        collection_name=settings.QDRANT_USERS_COLLECTION,
        points=[
            models.PointStruct(
                id=point_id("user", user_id),
                vector=vector,
                payload={
                    "user_id": user_id,
                    "liked_book_ids": liked,
                    "book_weights": stored_weights,
                    "source_count": len(docs),
                    "profile_text": profile_text,
                },
            )
        ],
        wait=True,
    )
    return {"user_id": user_id, "books_used": len(docs), "indexed": True}


async def _get_popular_books(limit: int = 20) -> list[dict[str, Any]]:
    """Fetch recent books from MongoDB catalogue as fallback recommendations."""
    from .database import database

    try:
        cursor = database.books.find({}).sort("updated_at", -1).limit(limit * 3)
        docs = await cursor.to_list(length=limit * 3)

        results: list[dict[str, Any]] = []
        seen_authors: dict[str, int] = {}
        for doc in docs:
            book_authors = doc.get("authors") or []
            primary_author = book_authors[0] if book_authors else ""
            if seen_authors.get(primary_author, 0) >= 2:
                continue
            seen_authors[primary_author] = seen_authors.get(primary_author, 0) + 1

            results.append(
                {
                    "book_id": str(doc.get("_id") or doc.get("id") or ""),
                    "score": 0.0,
                    "title": doc.get("title"),
                    "authors": book_authors,
                    "description": doc.get("description"),
                    "language": doc.get("language"),
                    "series": doc.get("series"),
                    "cover_url": doc.get("cover_url"),
                    "url": doc.get("url"),
                    "reason": "Popular right now",
                }
            )

            if len(results) >= limit:
                break

        return results
    except Exception as exc:
        logger.warning("Could not fetch popular books: %s", exc)
        return []


async def recommend_books(user_id: str, limit: int = 5) -> list[dict[str, Any]]:
    """Find books close to a stored user vector, excluding already-liked books.

    Falls back to popular catalogue books when the user has no vector.
    Applies author diversity (max 2 books per author) and builds reason strings.
    """
    await ensure_collections()
    client = get_qdrant_client()
    user_records = await client.retrieve(
        collection_name=settings.QDRANT_USERS_COLLECTION,
        ids=[point_id("user", user_id)],
        with_payload=True,
        with_vectors=True,
    )
    if not user_records:
        return await _get_popular_books(limit)

    record = user_records[0]
    vector = record.vector
    if isinstance(vector, dict):
        vector = next(iter(vector.values()))
    vector = list(vector)

    liked = [str(item) for item in ((record.payload or {}).get("liked_book_ids") or []) if str(item).strip()]

    # Fetch more candidates than needed for diversity filtering
    fetch_limit = min(limit * 6, 200)

    query_filter = None
    if liked:
        query_filter = models.Filter(
            must_not=[
                models.FieldCondition(
                    key="book_id",
                    match=models.MatchValue(value=str(book_id)),
                )
                for book_id in liked
            ]
        )

    response = await client.query_points(
        collection_name=settings.QDRANT_BOOKS_COLLECTION,
        query=vector,
        limit=fetch_limit,
        query_filter=query_filter,
        with_payload=True,
    )

    # Fetch liked book authors for reason building
    liked_authors: set[str] = set()
    if liked:
        try:
            liked_docs = await catalogue_client.get_books_by_ids(liked[:20])
            for doc in liked_docs:
                for author in doc.get("authors") or []:
                    if author:
                        liked_authors.add(author)
        except Exception:
            # Fallback to MongoDB if gRPC is unavailable
            try:
                from .database import database as _db
                liked_docs = await _db.books.find(
                    {"_id": {"$in": liked[:20]}}
                ).to_list(length=20)
                for doc in liked_docs:
                    for author in doc.get("authors") or []:
                        if author:
                            liked_authors.add(author)
            except Exception:
                pass

    results: list[dict[str, Any]] = []
    author_count: dict[str, int] = {}

    for point in response.points:
        payload = dict(point.payload or {})
        book_id = payload.get("book_id")
        if not book_id:
            continue

        # Diversity: max 2 books per author
        book_authors = payload.get("authors") or []
        primary_author = book_authors[0] if book_authors else ""
        current_count = author_count.get(primary_author, 0)
        if current_count >= 2:
            continue
        author_count[primary_author] = current_count + 1

        score = round(float(point.score), 6)

        # Build reason based on author overlap with liked books
        reason = "Recommended for you"
        matching_authors = set(book_authors) & liked_authors
        if matching_authors:
            reason = f"By {', '.join(list(matching_authors)[:2])}, like your other reads"

        results.append(
            {
                "book_id": str(book_id),
                "score": score,
                "title": payload.get("title"),
                "authors": book_authors,
                "description": payload.get("description"),
                "language": payload.get("language"),
                "series": payload.get("series"),
                "cover_url": payload.get("cover_url"),
                "url": payload.get("url"),
                "reason": reason,
            }
        )

        if len(results) >= limit:
            break

    # If Qdrant returned nothing useful, fall back to popular books
    if not results:
        return await _get_popular_books(limit)

    return results


async def answer_rag(question: str, limit: int = 5) -> dict[str, Any]:
    """Retrieve book context, then answer with OpenAI or extractive mode."""
    contexts = await search_books_semantic(question, limit)
    mode = settings.RAG_ANSWER_MODE.lower()

    if mode not in ("auto", "openai", "extractive"):
        raise HTTPException(status_code=500, detail=f"Unknown RAG_ANSWER_MODE: {mode}")

    use_openai = mode == "openai" or (mode == "auto" and bool(settings.OPENAI_API_KEY))
    if not contexts:
        return {
            "question": question,
            "answer": "No relevant catalogue context was found.",
            "mode": "extractive" if not use_openai else "openai",
            "contexts": [],
        }

    if use_openai:
        if not settings.OPENAI_API_KEY:
            raise HTTPException(
                status_code=400,
                detail="RAG_ANSWER_MODE=openai requires OPENAI_API_KEY.",
            )
        context_text = "\n\n".join(
            f"[{index}] {item['title'] or 'Untitled'} — {item.get('description') or ''}"
            for index, item in enumerate(contexts, start=1)
        )
        payload = {
            "model": settings.OPENAI_MODEL,
            "temperature": 0,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "Answer using only the numbered catalogue context below. "
                        "If the answer is not present, say you do not know. "
                        "Cite context numbers when useful."
                    ),
                },
                {
                    "role": "user",
                    "content": f"Context:\n{context_text}\n\nQuestion: {question}",
                },
            ],
        }
        async def _call_openai() -> str:
            async with httpx.AsyncClient(timeout=60) as http:
                response = await http.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY}"},
                    json=payload,
                )
            if response.status_code != 200:
                raise Exception(f"OpenAI returned HTTP {response.status_code}: {response.text[:300]}")
            return response.json()["choices"][0]["message"]["content"]

        try:
            answer = await openai_breaker.call_async(_call_openai)
        except CircuitBreakerOpenError:
            raise HTTPException(
                status_code=503,
                detail="OpenAI service is temporarily unavailable. Please try again later.",
            )
        mode_used = "openai"
    else:
        lines = [
            f"[{index}] {item['title'] or 'Untitled'}: "
            f"{(item.get('description') or 'No description available.')[:400]}"
            for index, item in enumerate(contexts, start=1)
        ]
        answer = "Retrieved catalogue context:\n" + "\n".join(lines)
        mode_used = "extractive"

    return {
        "question": question,
        "answer": answer,
        "mode": mode_used,
        "contexts": contexts,
    }


__all__ = [
    "answer_rag",
    "close_qdrant",
    "embed_texts",
    "ensure_collections",
    "get_qdrant_client",
    "ping_qdrant",
    "recommend_books",
    "reindex_books",
    "require_qdrant",
    "search_books_semantic",
    "text_for_book",
    "upsert_book_docs",
    "upsert_user_vector",
]
