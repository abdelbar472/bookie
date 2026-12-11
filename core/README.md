# Core — Auth, Users, Follow & Social

Modular monolith that powers identity and social features for Bookie.

The former microservices (`auth`, `user`, `follow`, `social`) now live in a single FastAPI process with shared configuration, database, and security.

See the [root architecture map](../README.md#communication-map) for how Core talks to Catalogue (gRPC) and Discovery (via Kafka).

---

## What it does

| Module | Responsibility |
|--------|----------------|
| **auth** | Register, login, JWT access + refresh tokens, logout, token verify |
| **user** | Profile (`/me`), public user lookup by username |
| **follow** | Follow / unfollow, follower & following lists, stats |
| **social** | Likes, ratings, reviews (with replies), personal shelves |

---

## Quick start

**Full stack (recommended)**

```bash
docker compose up -d --build
```

**This service only**

```bash
pip install -r core/requirements.txt
python -m uvicorn core.main:app --reload --port 8000
```

- Swagger UI → http://localhost:8000/docs  
- Health → `GET /health` (also `/api/v1/health`)

Settings are loaded from environment variables or `core/.env` (see `core/config.py`).

---

## Postman

Import `postman/core/Bookiev2-Monolith.postman_collection.json`. Run the folders
in order: `00 Setup` → `01 Auth` → `02 User` → `03 Follow` → `04 Social`.
Setup registers two fresh users on every run and logs in; the token/user ids
are stored as collection variables, so all later requests inherit the Bearer
token. Re-running the collection does not produce duplicate-user (400) or
already-following (400) errors.

## Layout

```dotenv
EXTERNAL_SERVICES_ENABLED=true   # call Catalogue gRPC for book metadata / ISBN validation
BOOK_GRPC_HOST=127.0.0.1
BOOK_GRPC_PORT=50057

KAFKA_ENABLED=true               # publish user interaction events
KAFKA_BOOTSTRAP_SERVERS=127.0.0.1:9092
KAFKA_CLIENT_ID=bookiev2-core
USER_INTERACTION_TOPIC=core.user.interaction
```

Set both `EXTERNAL_SERVICES_ENABLED=false` and `KAFKA_ENABLED=false` to run Core completely standalone (no Catalogue, no Kafka).

---

## HTTP API overview

| Area | Endpoints |
|------|-----------|
| Auth | `/api/v1/register`, `/login`, `/refresh`, `/logout`, `/verify` |
| User | `/api/v1/me`, `/api/v1/users/{username}` |
| Follow | `/api/v1/follow/...` |
| Social | `/api/v1/social/...` (likes, ratings, reviews, shelves) |

All protected routes use Bearer JWT.

---

## Project layout

```
core/
  main.py           FastAPI app, middleware, router mounting, lifespan
  config.py         single Settings object
  database.py       async engine + session, create_all for all modules
  security.py       shared Bearer-token dependencies
  integrations.py   optional BookService gRPC client
  events.py         Kafka producer for core.user.interaction
  auth/             models, schemas, services, routers
  user/
  follow/
  social/           likes, ratings, reviews, shelves
```

Each module owns its own `models.py`, `schemas.py`, `services.py` and `routers.py`.  
`services.py` is the public interface — other modules call it in-process instead of over the network.

---

## Evolution (microservices → modular monolith)

| Before | Now |
|--------|-----|
| 4 FastAPI apps + 4 gRPC servers | 1 FastAPI app, no internal gRPC |
| 4 separate SQLite databases | 1 SQLite database, module-owned tables |
| Auth validated via gRPC in every service | In-process call with shared DB session |
| Ports 8001–8004 | Single HTTP port (`8000`) |

---

## Postman

Import `Bookiev2-Monolith.postman_collection.json` from the repo root.

Run folders in order: **00 Setup → 01 Auth → 02 User → 03 Follow → 04 Social**.  
Setup creates two fresh users and stores tokens/IDs as collection variables so later requests just work.

---

## Notes for production / hosting

- Prefer environment variables over committed `.env` files.
- The Kafka producer is fire-and-forget; if the broker is unavailable the HTTP API continues to work.
- Shelf ISBN validation and book metadata enrichment require Catalogue to be reachable when `EXTERNAL_SERVICES_ENABLED=true`.
