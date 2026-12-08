# Bookiev2 — modular monolith

The four former microservices (`auth`, `user`, `follow`, `social`) now live in
one FastAPI application and one process.

See the [root communication map](../README.md#communication-diagram) for the
`catalogue` gRPC gateway and the Kafka interaction events consumed by
`discovery`.

## Run

With the full stack in Docker (recommended):

```powershell
docker compose up -d --build
```

To run only this service locally:

```powershell
pip install -r core/requirements.txt
python -m uvicorn core.main:app --reload --port 8000
```

Health check: `GET /health` (also `/api/v1/health`). Interactive docs:
`http://localhost:8000/docs`.

Settings come from environment variables or `core/.env` (see `core/config.py`).

## Postman collection

Import `Bookiev2-Monolith.postman_collection.json` (repo root). Run the folders
in order: `00 Setup` → `01 Auth` → `02 User` → `03 Follow` → `04 Social`.
Setup registers two fresh users on every run and logs in; the token/user ids
are stored as collection variables, so all later requests inherit the Bearer
token. Re-running the collection does not produce duplicate-user (400) or
already-following (400) errors.
The included `core/.env` enables the Book gateway and Kafka events; for a fully
standalone run set both `EXTERNAL_SERVICES_ENABLED=false` and
`KAFKA_ENABLED=false`.

## Layout

```
core/
  main.py           single FastAPI app, middleware, router mounting, lifespan
  config.py         one Settings object
  database.py       one async engine/session + create_all for all module tables
  security.py       shared Bearer-token dependencies (auth module call, in-process)
  integrations.py   optional BookService gRPC gateway
  events.py         Kafka producer for core.user.interaction
  auth/             auth module: models, schemas, services, routers
  user/             profile module
  follow/           follow module
  social/           likes, ratings, reviews, shelves module
```

Each module owns its `models.py`, `schemas.py`, `services.py` and `routers.py`.
`services.py` is the module's public interface; other modules call it directly
instead of going over gRPC. HTTP routes are module-internal adapters mounted by
`core/main.py`.

## What changed

| Before (microservices) | Now (modular monolith) |
| --- | --- |
| 4 FastAPI apps + 4 gRPC servers | 1 FastAPI app, no internal gRPC |
| Per-service `main.py`, `config.py`, `database.py` | Shared `core/main.py`, `config.py`, `database.py` |
| 4 SQLite databases | 1 SQLite database, module-owned tables |
| Auth validated via gRPC in every service | `core.security` calls `auth.services` in-process with one DB session |
| User → Follow via gRPC | `user.routers` calls `follow.services` directly |
| Duplicated gRPC clients/channels | Deleted (only optional external gateways remain) |
| Port 8001/8002/8003/8004 | Single HTTP port (default 8000) |

## HTTP API

Paths are unchanged:

- `/api/v1/register`, `/login`, `/refresh`, `/logout`, `/verify` — auth
- `/api/v1/me`, `/api/v1/users/{username}` — profiles
- `/api/v1/follow/...` — follow actions/lists
- `/api/v1/social/...` — likes/ratings/reviews/shelves

Per-service `/health` routes were replaced by one `/health` endpoint.

## External services

Book metadata stays behind the `BookService` gRPC boundary in
`core/integrations.py`. Social interactions are published to Kafka by
`core/events.py`; `core` does **not** call
`RecommendationService.UpdateUserProfile`. The included `core/.env` enables
both integrations:

```dotenv
EXTERNAL_SERVICES_ENABLED=true
BOOK_GRPC_HOST=127.0.0.1
BOOK_GRPC_PORT=50057
KAFKA_ENABLED=true
KAFKA_BOOTSTRAP_SERVERS=127.0.0.1:9092
KAFKA_CLIENT_ID=bookiev2-core
USER_INTERACTION_TOPIC=core.user.interaction
```

Run the monolith from the workspace root so the shared `proto` package is
importable:

```powershell
uvicorn core.main:app --reload --port 8000
```

With these settings, shelf ISBN validation calls `BookService.GetBook`, book
metadata comes from the same RPC, and social actions publish
`core.user.interaction` events without waiting for discovery. `/health` reports
`kafka_events`, `interaction_topic` and `interactions_published`. If the broker
is unavailable, publishing is skipped and the HTTP API keeps working. Set both
`EXTERNAL_SERVICES_ENABLED=false` and `KAFKA_ENABLED=false` to run `core`
completely standalone.
