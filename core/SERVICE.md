# Core Service — Identity, Reading & Social

`core` is the Bookie **modular monolith**: one FastAPI application that owns accounts, profiles, follows, reading progress, and social activity. Formerly separate `auth`, `user`, `follow`, and `social` services now share one process, one configuration object, and one SQLite database; modules call each other in-process via their `services.py` interfaces.

## Runtime

| Item | Value |
|------|-------|
| Container | `bookiev2-core` (`core/Dockerfile`) |
| HTTP | `:8000` inside Docker, `127.0.0.1:8000` on host |
| Docs / health / metrics | `/docs`, `/health` (also `/api/v1/health`), `/metrics` |
| Database | SQLite `sqlite+aiosqlite:////app/core/data/bookiev2.db` in the `core_data` volume |
| Uploads | `core/data/uploads` mounted at `/api/v1/uploads` (avatars) |
| Depends on | `kafka` (healthy), `catalogue` (healthy) |
| Start locally | `python -m uvicorn core.main:app --reload --port 8000` (from repo root) |

## Entry points

| File | What it does |
|------|--------------|
| `main.py` | FastAPI app, CORS + metrics + request-logging middleware, router mounting, lifespan (`create_db_and_tables`, Kafka producer startup), `/health`, `/metrics`, static uploads |
| `config.py` | Single `Settings` object loaded from environment / `core/.env` |
| `database.py` | Async SQLAlchemy engine/session and `create_all` for every module's tables |
| `security.py` | Shared `get_current_user` / `get_optional_current_user` Bearer JWT dependencies |
| `integrations.py` | Optional gRPC `BookService` client to `catalogue:50057` for ISBN validation and book metadata |
| `events.py` | Optional fire-and-forget Kafka producer for `core.user.interaction` |
| `metrics.py` | `MetricsMiddleware` + `/metrics` response |

## Modules

Each module owns its own `models.py`, `schemas.py`, `services.py`, and `routers.py`, all mounted under `/api/v1` in `main.py`.

### `auth/` — authentication
`POST /api/v1/register`, `POST /api/v1/login`, `POST /api/v1/refresh`, `POST /api/v1/logout`, `GET /api/v1/verify`. Issues JWT access + refresh tokens and hashes passwords.

### `user/` — profiles & discovery of users
`GET/PATCH /api/v1/me`, `POST /api/v1/me/avatar`, `GET /api/v1/users/{username}`, `GET /api/v1/users/by-id/{user_id}` (public lookup used for shelf owner attribution), plus `/users/{user_id}/follow-stats`, `/followers`, `/following`, `/is-following/{followee_id}`. Also `POST /api/v1/refresh` for token rotation.

### `follow/` — social graph
Router prefix `/api/v1/follow`: `POST/DELETE /{followee_id}`, `GET /check/{followee_id}`, `GET /users/{user_id}/followers`, `/following`, `/stats`.

### `reading/` — per-book reading progress & extras
Router prefix `/api/v1/reading`:
- `GET /progress/me`, `GET /progress/users/{user_id}` *(public — powers reading progress on every reader profile)*, `PUT/GET /progress/{isbn}` (status, current page, percentage)
- `POST /quotes`, `GET /books/{isbn}/quotes`, `GET /quotes/me`, `DELETE /quotes/{quote_id}`
- `POST/GET /editions`, `POST /view/{isbn}`, `GET /recommendations`

### `social/` — likes, ratings, reviews, shelves
Router prefix `/api/v1/social`:
- `POST/DELETE /likes/{isbn}`, `PUT /ratings/{isbn}`, `GET /ratings/{isbn}/me`, `GET /books/{isbn}/stats`
- `POST /reviews`, `PATCH/DELETE /reviews/{review_id}`, replies, review likes, `GET /books/{isbn}/reviews`, `/reviews/me`, `/users/{user_id}/reviews`
- Shelves: `POST /shelves`, `GET /shelves/me`, `GET /shelves/public`, `GET /books/{isbn}/shelves/public`, `GET /users/{user_id}/shelves`, `GET/PATCH/DELETE /shelves/{shelf_id}`, `POST/GET /shelves/{shelf_id}/items`, `GET /shelves/{shelf_id}/books`, `DELETE /shelves/{shelf_id}/items/{isbn}`

Private shelves return HTTP 403 to non-owners; the web UI renders a "This shelf is private" state for that response.

## Connections to other services

- **→ Catalogue (gRPC `catalogue:50057`):** `BookService.GetBook` validates ISBNs and enriches shelves/reviews with catalogue metadata. Controlled by `EXTERNAL_SERVICES_ENABLED`.
- **→ Kafka (`kafka:9093`):** `core.user.interaction` is published fire-and-forget on likes/ratings/reviews so `discovery` can rebuild user vectors. Controlled by `KAFKA_ENABLED`.
- **← Web (`web`):** the Next.js BFF proxies browser requests to `/api/v1/...`, forwarding `Authorization: Bearer <token>`.

Set `EXTERNAL_SERVICES_ENABLED=false` and `KAFKA_ENABLED=false` to run Core completely standalone. If Kafka is down, the HTTP API keeps working and publishing becomes a no-op.

## Health payload

`GET /health` returns `status`, `service: bookiev2-monolith`, `modules` (`auth`, `user`, `follow`, `reading`, `social`), `external_gateways`, `kafka_events`, `interaction_topic`, and `interactions_published`. This is scraped by `monitoring/exporter.py`.

## Testing

Postman collection: `postman/core/Bookiev2-Monolith.postman_collection.json` (run `00 Setup → 01 Auth → 02 User → 03 Follow → 04 Social`).
