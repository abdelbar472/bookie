# Bookie Services Guide

This document explains **every service in the Bookie stack** — what it owns, which ports and storage it uses, what functions/endpoints it exposes, and how it talks to the other services.

For the high-level architecture and Mermaid diagrams, see [README.md](README.md). Each service folder also has its own `SERVICE.md` deep dive:

- [core/SERVICE.md](core/SERVICE.md) — auth, users, follow, reading, social
- [catalogue/SERVICE.md](catalogue/SERVICE.md) — books, authors, series, ingest
- [discovery/SERVICE.md](discovery/SERVICE.md) — embeddings, search, recommendations, RAG
- [web/SERVICE.md](web/SERVICE.md) — Next.js frontend + BFF + share cards
- [monitoring/SERVICE.md](monitoring/SERVICE.md) — exporter, Prometheus, Grafana

---

## Service map

`docker-compose.yml` defines 11 containers on the shared `bookiev2` bridge network:

| Container / service | Stack | Host port(s) | Data | Role |
|---------------------|-------|--------------|------|------|
| **core** | FastAPI + SQLite | `8000` | `core_data` volume | Identity, profiles, follows, reading progress, social activity |
| **catalogue** | FastAPI + gRPC | `8001`, `50057` | MongoDB (`mongo_data`) | Books, authors, series + ingestion from external APIs |
| **discovery** | FastAPI + gRPC | `8002`, `50056` | Qdrant (`qdrant_storage`), `fastembed_cache` | Embeddings, semantic search, recommendations, RAG |
| **web** | Next.js (BFF + UI) | `3001` → container `3000` | — | Frontend, BFF proxy, SSR metadata, OG share images |
| **metrics-exporter** | Python stdlib HTTP | `9115` | — | Scrapes service `/health` + event stats, exposes Prometheus metrics |
| **prometheus** | Prometheus v2.54.1 | `9090` | `prometheus_data` | Scrapes and stores metrics |
| **grafana** | Grafana 11.3.0 | `3000` | `grafana_data` | Dashboards over Prometheus |
| **ngrok** | ngrok tunnel | `4040` (inspect UI) | — | Exposes `web:3000` at the configured public HTTPS URL |
| **mongo** | MongoDB 7 | `27017` | `mongo_data` | Catalogue documents (`books`, `authors`, `series`) |
| **qdrant** | Qdrant | `6333`, `6334` | `qdrant_storage` | Book and user vectors |
| **kafka** | Apache Kafka 3.8 (KRaft) | `9092` (host), `9093` (containers) | `kafka_data` | Event bus between services |

> Containers reach each other by service name (`core:8000`, `catalogue:8001`, `discovery:8002`, `kafka:9093`). From the host, use the mapped ports above.

---

## 1. `core` — the modular monolith

**Image:** built from `core/Dockerfile` · **HTTP:** `8000` · **Storage:** SQLite at `/app/core/data/bookiev2.db` (`core_data` volume) · **Swagger:** `/docs`

Core is the account and social hub. Four formerly separate microservices (`auth`, `user`, `follow`, `social`) plus a `reading` module now live in **one FastAPI process** (`core/main.py`), sharing one database and calling each other in-process through their `services.py` modules.

### Modules and what they do

| Module | Folder | Responsibility |
|--------|--------|----------------|
| `auth` | `core/auth/` | Register, login, JWT access + refresh tokens, logout, token verification; password hashing |
| `user` | `core/user/` | `/me` profile read/update, avatar upload (served from `/api/v1/uploads`), public profile lookup by username or ID (`/users/by-id/{user_id}`), follow stats/lists |
| `follow` | `core/follow/` | Follow / unfollow users, follower & following lists, relationship checks |
| `reading` | `core/reading/` | Per-book reading progress (`status`, `current_page`, percentage), quotes, editions, book view events, recommendations |
| `social` | `core/social/` | Likes, fractional ratings, reviews with replies and review-likes, personal shelves with visibility and items |

### Main endpoints

All are under `/api/v1`:

- **Auth:** `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`, `GET /verify`
- **User:** `GET/PATCH /me`, `POST /me/avatar`, `GET /users/{username}`, `GET /users/by-id/{user_id}`, `GET /users/{user_id}/follow-stats`, `/followers`, `/following`, `/is-following/{followee_id}`
- **Follow:** `POST/DELETE /follow/{followee_id}`, `GET /follow/check/{followee_id}`, `GET /follow/users/{user_id}/{followers|following|stats}`
- **Reading:** `GET /reading/progress/me`, `GET /reading/progress/users/{user_id}` *(public — powers reading progress on every reader profile)*, `PUT/GET /reading/progress/{isbn}`, `POST /reading/quotes`, `GET /reading/books/{isbn}/quotes`, `GET /reading/quotes/me`, `DELETE /reading/quotes/{quote_id}`, `POST/GET /reading/editions`, `POST /reading/view/{isbn}`, `GET /reading/recommendations`
- **Social:** `POST/DELETE /social/likes/{isbn}`, `PUT /social/ratings/{isbn}`, `GET /social/ratings/{isbn}/me`, `GET /social/books/{isbn}/stats`, `POST /social/reviews`, `PATCH/DELETE /social/reviews/{review_id}`, replies, review likes, `GET /social/books/{isbn}/reviews`, `/reviews/me`, `/users/{user_id}/reviews`, shelf CRUD (`/social/shelves`, `/shelves/me`, `/shelves/public`, `/shelves/{shelf_id}`, `/shelves/{shelf_id}/items`, `/shelves/{shelf_id}/books`)

Protected routes use `Authorization: Bearer <access_token>` (`core/security.py`).

### External connections

- **Catalogue (gRPC, `catalogue:50057`):** `core/integrations.py` calls `BookService.GetBook` to validate ISBNs and enrich shelf/review entries with book metadata. Disable with `EXTERNAL_SERVICES_ENABLED=false`.
- **Kafka (`kafka:9093`):** `core/events.py` publishes fire-and-forget `core.user.interaction` events on likes/ratings/reviews so Discovery can rebuild user vectors. Disable with `KAFKA_ENABLED=false`.
- **Health & metrics:** `GET /health` (also `/api/v1/health`) reports module list and gateway/Kafka status; `GET /metrics` exposes Prometheus counters.

**Run standalone:** `python -m uvicorn core.main:app --reload --port 8000` (set both flags above to `false` to avoid external dependencies).

---

## 2. `catalogue` — books, authors & series

**Image:** built from `catalogue/Dockerfile` · **HTTP:** `8001` · **gRPC:** `50057` (`BookService`) · **Storage:** MongoDB `bookiev2_catalogue` (`books`, `authors`, `series`) · **Swagger:** `/docs`

Catalogue owns the book data and has **no dependency on Core**. It ingests from external sources, normalizes Arabic + English text, generates stable IDs and SEO slugs, and publishes change events.

### Key parts

| File / folder | Responsibility |
|---------------|----------------|
| `catalogue/sources/` | Source adapters for Google Books, Open Library, Internet Archive, Wikipedia (Arabic Wikipedia for Arabic queries) |
| `catalogue/external.py` | Async HTTP client + `circuit_breaker.py` (skip a source for 30s after 5 failures) + `rate_limit.py` (rate limits on search/ingest) |
| `catalogue/book/`, `author/`, `series/` | Domain models, schemas, services, and ingestion logic |
| `catalogue/database.py` | MongoDB connection, indexes, health ping |
| `catalogue/events.py` | Kafka producer for `catalogue.book.ingested`, `catalogue.author.upserted`, `catalogue.series.ingested` |
| `catalogue/grpc_server.py` | `BookService` implementation on port `50057` |
| `catalogue/routers.py` | HTTP API under `/api/v1/catalogue` |

### Main endpoints

- `GET /api/v1/catalogue/sources/*` — test external sources directly (no MongoDB needed)
- `GET /api/v1/catalogue/search?q=...` — combined book/author/series search
- `GET /api/v1/catalogue/books/search?q=...`, `POST /api/v1/catalogue/books/ingest` — fetch + store books
- `GET /api/v1/catalogue/books`, `GET /api/v1/catalogue/books/{id}` — list/get by ID, ISBN, or slug
- `GET /api/v1/catalogue/authors/search`, `POST /api/v1/catalogue/authors/resolve`, `GET /api/v1/catalogue/authors/{id}`
- `GET /api/v1/catalogue/series/search`, `POST /api/v1/catalogue/series/ingest`, `GET /api/v1/catalogue/series/{id}`
- `GET /api/v1/catalogue/sitemap/{books|authors|series}` — paginated SEO feeds
- `GET /health`, `GET /metrics`

### gRPC `BookService` (`:50057`)

Defined in `proto/book_v4.proto`: `GetBook` (ISBN lookup, used by Core), `GetBooksByIds` and `GetBooksByAuthor` (used by Discovery), `Health`.

If MongoDB is down, `/health` returns `degraded` and catalogue routes return 503; if Kafka is down, events are skipped while HTTP/gRPC keep working.

---

## 3. `discovery` — embeddings, search, recommendations & RAG

**Image:** built from `discovery/Dockerfile` · **HTTP:** `8002` · **gRPC:** `50056` (`RecommendationService`) · **Storage:** Qdrant collections `catalogue_books`, `catalogue_users` (+ reads MongoDB) · **Swagger:** `/docs`

Discovery turns catalogue text into multilingual vectors and serves semantic search, personalized recommendations, and retrieval-augmented answers. It never imports `core` or `catalogue` code.

### Key parts

| File / folder | Responsibility |
|---------------|----------------|
| `discovery/vector.py` | Qdrant client, deterministic point IDs, collection setup |
| `discovery/search/`, `recommend/`, `rag/` | Semantic search, user-vector recommendations, RAG retrieval + answer generation |
| `discovery/catalogue_client.py` | gRPC client of `BookService` (`catalogue:50057`), falls back to MongoDB |
| `discovery/events.py` | Kafka consumer group `discovery-indexer` for the four topics below |
| `discovery/interactions.py` | Turns likes / dislikes / unlikes into user-vector updates |
| `discovery/grpc_server.py` | `RecommendationService` on port `50056` |
| `discovery/routers.py` | HTTP API under `/api/v1/discovery` |

Embeddings run locally with FastEmbed (`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, 384 dimensions); the model is cached in the `fastembed_cache` volume. RAG answers are extractive by default, or generated via OpenAI only when `OPENAI_API_KEY` is set (`RAG_ANSWER_MODE=auto`).

### Main endpoints

- `POST /api/v1/discovery/vectors/books/reindex` — embed MongoDB books into Qdrant
- `GET /api/v1/discovery/vectors/books/search?q=...` — semantic search (Arabic + English)
- `POST /api/v1/discovery/vectors/users` — create/update a user vector
- `GET /api/v1/discovery/vectors/recommendations?user_id=...` — recommend nearby books
- `POST /api/v1/discovery/rag/ask` — retrieve context and answer a question
- `GET /api/v1/discovery/events/status` — consumer state and processed-event counters
- `GET /health`, `GET /metrics`

### Kafka consumer

Consumes `catalogue.book.ingested`, `catalogue.author.upserted`, `catalogue.series.ingested` (re-embed affected books) and `core.user.interaction` (rebuild the user's preference vector). Negative interactions (`dislike`, `unlike`, `hide`, `remove`, `ignore`) remove books from the user's liked list. If Kafka is unavailable, HTTP/gRPC still work and `/health` reports `"kafka": false`.

### gRPC `RecommendationService` (`:50056`)

Defined in `proto/recommendation.proto`: `UpdateUserProfile`, `Recommend`, `AskRag`, `Health`.

---

## 4. `web` — Next.js frontend + BFF

**Image:** built from `web/Dockerfile` · **Host port:** `3001` (container `3000`) · **Env:** `CATALOGUE_API_URL`, `CORE_API_URL`, `DISCOVERY_API_URL`, `NEXT_PUBLIC_SITE_URL`

`web` is the user-facing application and a **Backend for Frontend (BFF)**: the browser calls same-origin `/api/bff/*` route handlers, which forward to the three FastAPI services so backend URLs and auth headers stay server-side. Server components, metadata, and sitemaps call `web/lib/*` directly.

### Main pages (`web/app`)

| Route | Purpose |
|-------|---------|
| `/`, `/books`, `/books/[id]`, `/books/[id]/similar` | Home, catalogue browsing, book detail + similar-book recommendations |
| `/authors`, `/authors/[id]`, `/series`, `/series/[id]` | Author and series pages |
| `/login`, `/register`, `/profile` | Auth and own profile editing |
| `/users/[username]` | Letterboxd-style reader profile: stats, favorite covers, tabs, reviews, shelves, per-book reading progress, Share menu |
| `/reading/progress`, `/reading/quotes` | Reading progress and quote tools |
| `/shelves`, `/shelves/[id]` | Public shelf directory and shelf detail (private shelf shows a sign-in state); Share shelf menu |
| `/import/goodreads` | Goodreads import page |
| `/share/reading-card`, `/share/shelf`, `/share/profile` | Card-only share views; hide site header/footer and render dark navy share cards |
| `/api/og/reading-card` | Dynamic SVG Open Graph images for review, shelf, and profile share cards |
| `/api/bff/{catalogue\|core\|discovery}/[...path]` | BFF proxies to the backend services |
| `/api/metrics`, `/api/metrics/record`, `/api/import/goodreads` | Frontend metrics + importer API |

Auth tokens are stored in `localStorage` and forwarded as `Authorization: Bearer <token>` by the BFF. Server-rendered metadata, JSON-LD, `sitemap.ts`, and `robots.ts` support SEO.

Styling lives in `web/app/globals.css` with scoped class prefixes: `.lp-*` (reader profile), `.rc-*` (review, shelf and profile share cards), `.sa-*` (share menu). The single `<ReviewCard />` component lives in `web/components/review-card.tsx` and is used by `/share/reading-card?...`.

---

## 5. `metrics-exporter`, `prometheus` & `grafana` — observability

### `metrics-exporter` (`:9115`)

`monitoring/exporter.py` is a stdlib-only exporter that polls:
- `core:8000/health`
- `catalogue:8001/health`
- `discovery:8002/health`
- `discovery:8002/api/v1/discovery/events/status`

It exposes `GET /health` and `GET /metrics` with gauges such as `bookiev2_http_up`, `bookiev2_health_status`, `bookiev2_kafka_enabled`, `bookiev2_dependency_ok`, `bookiev2_kafka_consumer_running`, `bookiev2_interactions_published`, event counters (`bookiev2_events_*`), and `bookiev2_scrape_errors_total`.

### `prometheus` (`:9090`)

Uses `monitoring/prometheus.yml` (15s scrape interval) to scrape `metrics-exporter:9115` plus the services' own `/metrics` endpoints (`core`, `catalogue`, `discovery`, `web`). Data persists in `prometheus_data`.

### `grafana` (`:3000`)

Anonymous admin access is enabled in `docker-compose.yml`; default credentials `admin` / `secret123`. Provisioned datasource and the **Bookiev2 Overview** dashboard live under `monitoring/grafana/` (service health, dependencies, Kafka producer/consumer state, event throughput). Data persists in `grafana_data`.

---

## 6. `ngrok` — public tunnel

Runs `ngrok http --url=https://nita-solvolytic-robby.ngrok-free.dev web:3000` using `NGROK_AUTHTOKEN` from the root `.env`. The tunnel inspector UI is on `http://127.0.0.1:4040`. It depends on `web` being healthy. `NEXT_PUBLIC_SITE_URL` in `web` should match the public URL so generated share/canonical links point to it.

---

## 7. Infrastructure services

| Service | Ports | Purpose |
|---------|-------|---------|
| **mongo** | `27017` | MongoDB 7, database `bookiev2_catalogue`; stores `books`, `authors`, `series`. Shared by `catalogue` (read/write) and `discovery` (read / reindex fallback). Volume: `mongo_data`. |
| **qdrant** | `6333` (HTTP), `6334` (gRPC) | Vector database for `catalogue_books` and `catalogue_users`. Written and queried only by `discovery`. Volume: `qdrant_storage`. |
| **kafka** | `9092` (host `EXTERNAL`), `9093` (containers `INTERNAL`) | Single-node KRaft broker (`KAFKA_NODE_ID=1`). `catalogue` and `core` produce; `discovery` consumes. All producers/consumers degrade gracefully when Kafka is down. Volume: `kafka_data`. |

---

## 8. Supporting folders

The review card is part of `web` — see `web/components/review-card.tsx` and the `.rc-*` styles in `web/app/globals.css`. Supporting folders: `proto/` (gRPC contracts `book_v4.proto`, `recommendation.proto` and generated Python stubs), `postman/` (API collections for core, catalogue, discovery, external APIs), `scripts/` (`stress_user_flow.py`), and root test runners (`run_all_tests.py`, `tests_end_to_end.py`).

---

## How the services connect

### Startup order (from `depends_on`)

```
mongo, qdrant, kafka  →  catalogue  →  discovery
                     ↘  core      →  web  →  ngrok
core + catalogue + discovery  →  metrics-exporter  →  prometheus  →  grafana
```

### Runtime communication

| From | To | Protocol / port | Purpose |
|------|----|-----------------|---------|
| Browser | `web` | HTTP `3001` | UI, BFF, share cards |
| `web` (BFF / SSR) | `core`, `catalogue`, `discovery` | HTTP `8000` / `8001` / `8002` | Data and auth |
| `core` | `catalogue` | gRPC `50057` | ISBN validation & book metadata |
| `catalogue` | MongoDB, external APIs, Kafka | TCP `27017`, HTTPS, `9093` | Persist, ingest, emit change events |
| `core` | SQLite, Kafka | file (`core_data`), `9093` | Persist accounts/social, emit interaction events |
| `discovery` | Kafka, `catalogue`, MongoDB, Qdrant | `9093`, gRPC `50057`, `27017`, `6333` | Consume events, embed, index, query vectors |
| `metrics-exporter` | `core`, `catalogue`, `discovery` | HTTP `/health`, `/events/status` | Build metrics |
| `prometheus` → `grafana` | `metrics-exporter` / Prometheus | `9115` / `9090` | Scrape and visualize |

### Two event-driven flows

1. **Catalogue ingest:** `catalogue` fetches external records → upserts into MongoDB → publishes `catalogue.*` to Kafka → `discovery` consumes → loads fresh books over gRPC → upserts 384-dim vectors into Qdrant → semantic search sees the new book.
2. **Social interaction:** user likes/rates/reviews in `core` → `core` returns immediately and publishes `core.user.interaction` fire-and-forget → `discovery` consumes → resolves the ISBN via `catalogue` gRPC → rebuilds the user's Qdrant vector → recommendations reflect the interaction.

### Kafka topics

| Topic | Producer | Consumer | Effect |
|-------|----------|----------|--------|
| `catalogue.book.ingested` | catalogue | discovery | Re-embed that book |
| `catalogue.author.upserted` | catalogue | discovery | Re-embed books by that author |
| `catalogue.series.ingested` | catalogue | discovery | Re-embed the series' book IDs |
| `core.user.interaction` | core | discovery | Rebuild user preference vector |

---

## Common commands

```bash
# Start / rebuild everything
docker compose up -d --build
docker compose up -d --wait

# Check status and logs
docker compose ps
docker compose logs -f core catalogue discovery web

# Restart a single service after code changes
docker compose up -d --build core web

# Stop without deleting data
docker compose stop

# Stop and remove volumes (wipes SQLite, MongoDB, Qdrant, Kafka, Grafana, Prometheus)
docker compose down -v
```

Health endpoints: `core` `:8000/health`, `catalogue` `:8001/health`, `discovery` `:8002/health`, `web` `:3001/`, `metrics-exporter` `:9115/health`.
