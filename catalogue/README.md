# Catalogue �?" Books, Authors & Series

Standalone FastAPI service that owns the book catalogue.

It has **no dependency on Core**, supports Arabic + English search, fetches from multiple external sources, and stores everything in MongoDB. It also exposes a gRPC `BookService` used by Core and Discovery.

See the [root architecture map](../README.md#communication-map) for the full picture.

---

## Data sources

| Source | Notes |
|--------|-------|
| Google Books | Requires `GOOGLE_BOOKS_API_KEY` (falls back to anonymous if rejected) |
| Open Library | No key needed |
| Internet Archive | No key needed |
| Wikipedia | Automatically uses `ar.wikipedia.org` for Arabic queries, otherwise English |

---

## Quick start

**Full stack (recommended)**

```bash
docker compose up -d --build
```

**This service only**

```bash
pip install -r catalogue/requirements.txt
docker compose up -d --wait mongo kafka
python -m uvicorn catalogue.main:app --reload --port 8001
```

- Swagger UI �+' http://127.0.0.1:8001/docs  
- Health �+' `GET /health`
- Metrics �+' `GET /metrics` (Prometheus format)

> Run from the **repo root**. If you are already inside the `catalogue/` directory, use `python -m uvicorn main:app --reload --port 8001` instead.

The `mongo` service is defined in the root `docker-compose.yml`. It listens on `127.0.0.1:27017` and keeps data in the named volume `mongo_data`.
Stop it with `docker compose stop mongo`; delete its data with `docker compose down -v`.

A ready-to-import Postman collection is at `postman/catalogue/Bookiev2-Catalogue.postman_collection.json`. External API collections are in `postman/external/`.

---

## Environment

```dotenv
GOOGLE_BOOKS_API_KEY=your_key
MONGODB_URL=mongodb://127.0.0.1:27017
MONGODB_DB=bookiev2_catalogue
HTTP_PORT=8001

KAFKA_ENABLED=true
KAFKA_BOOTSTRAP_SERVERS=127.0.0.1:9092
KAFKA_TOPIC_PREFIX=catalogue

GRPC_ENABLED=true
GRPC_HOST=0.0.0.0
GRPC_PORT=50057
GRPC_MAX_WORKERS=8

# Optional �?" only needed behind broken CA / corporate proxies
HTTP_VERIFY_SSL=false
```

The service reads root `.env` and `catalogue/.env`. Real environment variables always win.

If MongoDB is unreachable the process still starts; `/health` reports `"mongodb": false` (status `degraded`) and catalogue routes return HTTP 503.

---

## Kafka events

Every successful upsert publishes an event that Discovery consumes to re-embed only the affected books:

| Topic | Triggered by |
|-------|--------------|
| `catalogue.book.ingested` | Book search, ingest, series ingest, author search/resolve |
| `catalogue.author.upserted` | Author search / resolve |
| `catalogue.series.ingested` | Series ingest |

Kafka is optional. If the broker is down, events are skipped and the HTTP/gRPC APIs keep working.

---

## gRPC BookService (port 50057)

| RPC | Purpose |
|-----|---------|
| `GetBook` | Lookup by ISBN-13 or ISBN-10 (used by Core for shelf validation) |
| `GetBooksByIds` | Fetch by stable catalogue id (used by Discovery indexing) |
| `GetBooksByAuthor` | All books by an author |
| `Health` | Server + MongoDB status |

If the gRPC port is already in use, only the gRPC server is skipped �?" the HTTP API continues to work.

Regenerate stubs after changing a contract:

```bash
python -m grpc_tools.protoc -I. --python_out=. --grpc_python_out=. \
  proto/book_v4.proto proto/recommendation.proto
```

---

## Main HTTP endpoints

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/health` | Service, MongoDB, Kafka, gRPC status |
| `GET` | `/metrics` | Prometheus metrics (request counts, durations) |
| `GET` | `/api/v1/catalogue/sources/*` | Test individual external sources |
| `GET` | `/api/v1/catalogue/search?q=...` | Search books + authors + series |
| `GET` | `/api/v1/catalogue/books/search?q=...` | Search books (fetch + store) |
| `POST` | `/api/v1/catalogue/books/ingest` | Ingest books for a query |
| `GET` | `/api/v1/catalogue/books` / `{id}` | List / get books (supports ID, ISBN, or slug) |
| `GET` | `/api/v1/catalogue/authors/search?q=...` | Search / resolve authors |
| `POST` | `/api/v1/catalogue/authors/resolve` | Resolve author + ingest their books |
| `GET` | `/api/v1/catalogue/authors` / `{id}` | List / get authors |
| `GET` | `/api/v1/catalogue/series/search?q=...` | Search series |
| `POST` | `/api/v1/catalogue/series/ingest` | Ingest one series |
| `GET` | `/api/v1/catalogue/series` / `{id}` | List / get series |
| `GET` | `/api/v1/catalogue/sitemap/books` | Paginated SEO/sitemap feed (id, slug, language, lastmod) |
| `GET` | `/api/v1/catalogue/sitemap/authors` | Paginated SEO/sitemap feed for authors |
| `GET` | `/api/v1/catalogue/sitemap/series` | Paginated SEO/sitemap feed for series |

The `/sources/*` endpoints call external APIs directly and do not require MongoDB.

**Arabic example**

```bash
curl "http://127.0.0.1:8001/api/v1/catalogue/books/search?q=%D8%A7%D9%84%D8%AE%D9%8A%D9%85%D9%89"
```

---

## Storage

MongoDB collections: `books`, `authors`, `series`.

Record IDs are stable hashes derived from natural keys, so repeated ingests update instead of duplicating. Arabic text is normalized (Alef unification, `ى→ي`, `ة→ه`, diacritics, tatweel removal) before both storage and search.

Each book document includes a `slug` field (URL-safe, derived from title + ID suffix) for SEO-friendly URLs like `/books/harry-potter-abc123def4`.

---

## Rate limiting

| Endpoint | Limit |
|----------|-------|
| `GET /api/v1/catalogue/books/search` | 30 requests/minute per IP |
| `POST /api/v1/catalogue/books/ingest` | 10 requests/minute per IP |

Exceeding the limit returns HTTP 429.

---

## Circuit breakers

External sources (Google Books, OpenLibrary, Internet Archive, Wikipedia) are protected by circuit breakers. After 5 consecutive failures, a source is skipped for 30 seconds to avoid cascading failures.

---

## Postman

Import `postman/catalogue/Bookiev2-Catalogue.postman_collection.json`.

Run folders in order: **00 Setup → 01 Auth → 02 User → 03 Follow → 04 Social**.

Setup creates two fresh users and stores tokens/IDs as collection variables so later requests just work.

---

## Notes for production / hosting

- Prefer environment variables over committed `.env` files.
- Provide a real `GOOGLE_BOOKS_API_KEY` for better coverage and higher quotas.
- MongoDB and (optionally) Kafka should be available before heavy ingest traffic.
- The gRPC port (`50057`) must be reachable by Core and Discovery inside your network.
- Rate limiting is in-memory; for multi-instance deployments, use Redis-backed rate limiting.
