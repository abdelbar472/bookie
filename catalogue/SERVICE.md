# Catalogue Service — Books, Authors & Series

`catalogue` is a standalone FastAPI service that owns the book catalogue. It ingests book, author, and series data from external APIs, normalizes Arabic and English text, stores records in MongoDB, and exposes both an HTTP API and a gRPC `BookService` used by `core` and `discovery`. It has **no dependency on Core**.

## Runtime

| Item | Value |
|------|-------|
| Container | `bookiev2-catalogue` (`catalogue/Dockerfile`) |
| HTTP | `:8001` (`127.0.0.1:8001` on host) |
| gRPC | `:50057` — `BookService` (`proto/book_v4.proto`) |
| Docs / health / metrics | `/docs`, `/health` (also `/api/v1/health`), `/metrics` |
| Storage | MongoDB `bookiev2_catalogue` (`mongo_data` volume): `books`, `authors`, `series` |
| Depends on | `mongo` (healthy), `kafka` (healthy) |
| Start locally | `python -m uvicorn catalogue.main:app --reload --port 8001` (from repo root) |

## External data sources

| Source | Notes |
|--------|-------|
| Google Books | Uses `GOOGLE_BOOKS_API_KEY`, falls back to anonymous requests if rejected |
| Open Library | No key required |
| Internet Archive | No key required |
| Wikipedia | Uses `ar.wikipedia.org` for Arabic queries, English otherwise |

`external.py` manages the async HTTP client; `circuit_breaker.py` skips a failing source for 30 seconds after 5 consecutive failures; `rate_limit.py` limits `books/search` (30 req/min/IP) and `books/ingest` (10 req/min/IP) with HTTP 429 on exceed.

## File layout

| Path | Responsibility |
|------|----------------|
| `main.py` | FastAPI app, CORS + metrics middleware, lifespan (MongoDB indexes, Kafka producer, gRPC server), `/health`, `/metrics` |
| `config.py`, `database.py`, `schemas.py`, `helpers.py`, `services.py`, `routers.py` | Settings, MongoDB connection/indexes, Pydantic models, shared helpers, domain services, HTTP router (`/api/v1/catalogue`) |
| `sources/`, `external.py`, `extrenal.py` | External source adapters and HTTP client |
| `book/`, `author/`, `series/` | Domain-specific models, schemas, services, and ingestion logic |
| `events.py` | Kafka producer for catalogue change events |
| `grpc_server.py`, `metrics.py`, `run.py` | gRPC `BookService`, Prometheus middleware, standalone launcher |

## HTTP endpoints

All catalogue routes have prefix `/api/v1/catalogue`:

- `GET /sources/*` — test individual external sources directly (does not need MongoDB)
- `GET /search?q=...` — combined search across books, authors, and series
- `GET /books/search?q=...`, `POST /books/ingest` — fetch from sources and store
- `GET /books`, `GET /books/{id}` — list/get by ID, ISBN, or SEO slug
- `GET /authors/search`, `POST /authors/resolve`, `GET /authors`, `GET /authors/{id}`
- `GET /series/search`, `POST /series/ingest`, `GET /series`, `GET /series/{id}`
- `GET /sitemap/books`, `/sitemap/authors`, `/sitemap/series` — paginated SEO/sitemap feeds used by `web/app/sitemap.ts`

Arabic text is normalized (Alef unification, `ى→ي`, `ة→ه`, diacritics, tatweel removal) before storage and search. Record IDs are stable hashes of natural keys, so repeated ingests update rather than duplicate. Book documents carry a `slug` derived from title + ID suffix for URLs like `/books/harry-potter-abc123def4`.

## gRPC `BookService` (`:50057`)

| RPC | Used by | Purpose |
|-----|---------|---------|
| `GetBook` | `core` | Lookup by ISBN-13 / ISBN-10 for shelf validation |
| `GetBooksByIds` | `discovery` | Fetch fresh book records during reindexing |
| `GetBooksByAuthor` | `discovery` | Re-embed books by an updated author |
| `Health` | monitoring / clients | Server + MongoDB status |

If the gRPC port is unavailable, only the gRPC server is skipped — HTTP keeps working.

## Kafka events published

| Topic | Trigger |
|-------|---------|
| `catalogue.book.ingested` | Book search, ingest, series ingest, author search/resolve |
| `catalogue.author.upserted` | Author search / resolve |
| `catalogue.series.ingested` | Series ingest |

`discovery` consumes these to re-embed only the affected books. Kafka is optional: if the broker is down, events are skipped and HTTP/gRPC continue.

## Degradation & health

If MongoDB is unreachable, the process still starts, `/health` reports `"mongodb": false` with status `degraded`, and catalogue data routes return HTTP 503. `/sources/*` still work. `GET /health` also reports `kafka`, `grpc`, `sources`, and `google_books_configured`, and is scraped by `monitoring/exporter.py`.

## Testing

Postman collections: `postman/catalogue/Bookiev2-Catalogue.postman_collection.json` and `postman/external/`.
