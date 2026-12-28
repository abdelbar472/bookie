# Discovery Service — Embeddings, Search, Recommendations & RAG

`discovery` is a standalone FastAPI service that turns the catalogue into multilingual vectors and powers semantic search, personalized recommendations, and retrieval-augmented answers (RAG). It reads books from the shared MongoDB catalogue (or via gRPC), stores vectors in Qdrant, and keeps up to date by consuming Kafka events. It never imports `core` or `catalogue` code.

## Runtime

| Item | Value |
|------|-------|
| Container | `bookiev2-discovery` (`discovery/Dockerfile`) |
| HTTP | `:8002` (`127.0.0.1:8002` on host) |
| gRPC | `:50056` — `RecommendationService` (`proto/recommendation.proto`) |
| Docs / health / metrics | `/docs`, `/health` (also `/api/v1/health`), `/metrics` |
| Storage | Qdrant collections `catalogue_books`, `catalogue_users`; embedding model cache in `fastembed_cache` volume |
| Depends on | `mongo`, `qdrant`, `kafka`, `catalogue` (all healthy) |
| Start locally | `python -m uvicorn discovery.main:app --reload --port 8002` (from repo root) |

## Embeddings & RAG

- Local FastEmbed model `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, 384 dimensions — supports Arabic + English with no external embedding API key. First startup downloads the model; in Docker it is cached in `fastembed_cache`.
- Qdrant point IDs are deterministic UUIDs derived from book/user IDs, so re-indexing never duplicates points.
- `RAG_ANSWER_MODE=auto` returns extractive answers by default; if `OPENAI_API_KEY` is set, answers can be generated with `OPENAI_MODEL` (default `gpt-4o-mini`).

## File layout

| Path | Responsibility |
|------|----------------|
| `main.py` | FastAPI app, lifespan (MongoDB/Qdrant ping + collection setup, gRPC client, Kafka consumer, gRPC server), `/health`, `/metrics` |
| `vector.py` | Qdrant client, collection creation, deterministic IDs, upsert/query |
| `search/`, `recommend/`, `rag/` | Semantic search, user-vector recommendations, context retrieval + answering |
| `catalogue_client.py` | gRPC client of `catalogue:50057`, with MongoDB fallback |
| `events.py` | Kafka consumer group `discovery-indexer` (`auto_offset_reset=latest`) |
| `interactions.py` | Translates likes / negative interactions into user-vector updates |
| `routers.py`, `schemas.py`, `config.py`, `database.py`, `metrics.py`, `grpc_server.py`, `rate_limit.py`, `circuit_breaker.py` | HTTP router (`/api/v1/discovery`), models, settings, MongoDB helper, metrics, gRPC server, resilience |

## HTTP endpoints (`/api/v1/discovery`)

- `POST /vectors/books/reindex` — embed MongoDB books and upsert into Qdrant
- `GET /vectors/books/search?q=...&limit=...` — semantic search
- `POST /vectors/users` — create/update a user vector (`user_id`, `liked_book_ids`, `profile_text`)
- `GET /vectors/recommendations?user_id=...&limit=...` — recommend books near a user vector
- `POST /rag/ask` — retrieve context and answer a question
- `GET /events/status` — consumer state, counters, and Catalogue gRPC connection status
- `GET /health`, `GET /metrics`

## gRPC `RecommendationService` (`:50056`)

`UpdateUserProfile` (direct interaction updates), `Recommend`, `AskRag`, `Health`. Note: `core` no longer calls `UpdateUserProfile` directly — social actions arrive over Kafka instead.

Discovery is also a **gRPC client** of Catalogue's `BookService` (`catalogue:50057`) to resolve ISBNs and fetch books during indexing; if gRPC is down it falls back to MongoDB.

## Kafka consumption

| Topic | Producer | Action |
|-------|----------|--------|
| `catalogue.book.ingested` | catalogue | Re-embed that book |
| `catalogue.author.upserted` | catalogue | Re-embed books by that author |
| `catalogue.series.ingested` | catalogue | Re-embed the series' `book_ids` |
| `core.user.interaction` | core | Rebuild the affected user's Qdrant vector |

Negative interactions (`dislike`, `unlike`, `hide`, `remove`, `ignore`) remove the book from the user's liked list. If Kafka is unavailable, all HTTP/gRPC routes still work and `/health` reports `"kafka": false`.

## Health payload

`GET /health` reports `status` (`healthy` only when MongoDB and Qdrant both answer), `mongodb`, `qdrant`, `kafka`, `grpc`, `model`, and `dimensions`. Event counters from `/events/status` are scraped by `monitoring/exporter.py`.

## Testing

Postman collection: `postman/discovery/Bookiev2-Discovery.postman_collection.json`.
