# Bookie

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Python](https://img.shields.io/badge/Python-3.11%2B-blue.svg)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.100%2B-009688.svg)](https://fastapi.tiangolo.com/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED.svg)](https://www.docker.com/)

**A social platform for book lovers** — review books, build shelves, follow readers, and get personalized recommendations powered by embeddings and RAG.

Bookie (Bookiev2) is a production-style backend built with FastAPI (modular monolith + services), event-driven updates via Kafka, vector search with Qdrant, and full observability (Prometheus + Grafana).

---

## Features

- **Auth & Profiles** — Register, login (JWT access + refresh), user profiles
- **Social graph** — Follow / unfollow users, follower & following lists
- **Social book activity** — Likes, ratings, reviews (with threaded replies), and personal shelves
- **Rich catalogue** — Books, authors, and series ingested from Google Books, Open Library, Internet Archive, and Wikipedia (Arabic + English support)
- **Semantic search & recommendations** — Multilingual embeddings (FastEmbed), user preference vectors, and nearest-neighbour recommendations
- **RAG** — Ask questions over the book corpus (extractive or optional OpenAI-generated answers)
- **Event-driven updates** — Catalogue changes and user interactions flow through Kafka so discovery stays eventually consistent without blocking the API
- **Observability** — Health endpoints, metrics exporter, Prometheus, and a ready Grafana dashboard

---

## Architecture at a Glance

Three independently runnable services + shared infrastructure:

| Service | Role | HTTP | gRPC |
|---------|------|------|------|
| **[core](core/README.md)** | Auth, users, follow, social (likes / ratings / reviews / shelves) — modular monolith | `:8000` | — |
| **[catalogue](catalogue/README.md)** | Books, authors, series — ingest from external APIs, MongoDB storage | `:8001` | `:50057` |
| **[discovery](discovery/README.md)** | Embeddings, semantic search, recommendations, RAG | `:8002` | `:50056` |

**Supporting infrastructure**

- MongoDB — catalogue data
- Qdrant — book & user vectors
- Kafka (KRaft) — catalogue events + user interaction events
- Prometheus + Grafana + metrics exporter — monitoring

Shared contracts live in [`proto/`](proto/).

Editable diagrams: `Diagram.drawio`, `Services-and-Functions.drawio`, `Services-and-Functions.svg`.

---

## Quick Start (Docker Compose)

One command starts the full stack (9 containers):

```bash
docker compose up -d --build
docker compose ps
docker compose up -d --wait   # wait until healthy
```

| Service | URL |
|---------|-----|
| Core (auth / social) | http://127.0.0.1:8000/docs |
| Catalogue | http://127.0.0.1:8001/docs |
| Discovery | http://127.0.0.1:8002/docs |
| Grafana | http://127.0.0.1:3000 (default `admin` / password from `.env`) |
| Prometheus | http://127.0.0.1:9090 |
| Metrics exporter | http://127.0.0.1:9115/metrics |

Health checks are available at `/health` on every service.

> **Tip:** If nothing responds, make sure Docker is running (`docker info`).

### Share Bookie publicly with ngrok

ngrok exposes your local Bookie web service to the internet so friends can test it without deployment:

1. Get a free ngrok authtoken at [https://ngrok.com](https://ngrok.com)
2. Add it to a `.env` file at the repo root (copy `.env.example`):
   ```bash
   cp .env.example .env
   # Edit .env and set NGROK_AUTHTOKEN=your_actual_token
   ```
3. Start the full stack including ngrok:
   ```bash
   docker compose up -d --build
   ```
4. Check the ngrok dashboard at `http://127.0.0.1:4040` to see your public URL
5. Share the `https://*.ngrok-free.app` URL with friends — they can browse books, search, and get recommendations without logging in

> **Note:** ngrok free tier URLs change on every restart. The web service's `NEXT_PUBLIC_SITE_URL` is set to `http://localhost:3001` by default, so some features (like shareable reading card links) will still point to localhost. For full public sharing, set `NEXT_PUBLIC_SITE_URL` in `web/.env` to your ngrok URL before starting.

### Run services locally (without full Docker)

```bash
# Start only the data stores
docker compose up -d mongo qdrant kafka

# Then in separate terminals (from repo root)
python -m uvicorn core.main:app --reload --port 8000
python -m uvicorn catalogue.main:app --reload --port 8001
python -m uvicorn discovery.main:app --reload --port 8002
```

Set `EXTERNAL_SERVICES_ENABLED=false` and `KAFKA_ENABLED=false` in `core/.env` to run the core monolith fully standalone.

---

## Tech Stack

- **API** — FastAPI, Pydantic, Uvicorn
- **Auth** — JWT (access + refresh)
- **Databases** — SQLite (core), MongoDB (catalogue)
- **Search / ML** — Qdrant + FastEmbed (`paraphrase-multilingual-MiniLM-L12-v2`, 384-dim)
- **Messaging** — Kafka (optional, graceful degradation)
- **Inter-service** — gRPC (BookService, RecommendationService)
- **Observability** — Prometheus, Grafana, custom metrics exporter
- **External data** — Google Books, Open Library, Internet Archive, Wikipedia

---

## Communication Map

```mermaid
flowchart LR
    Client["Client / Postman"]

    subgraph Services["Bookiev2 services"]
        Core["core :8000<br/>auth · user · follow · social"]
        Cat["catalogue :8001<br/>books · authors · series<br/>gRPC :50057"]
        Disc["discovery :8002<br/>vectors · search · RAG<br/>gRPC :50056"]
    end

    Ext["External APIs<br/>Google Books · OpenLibrary<br/>Internet Archive · Wikipedia"]
    Mongo[("MongoDB :27017<br/>db: bookiev2_catalogue<br/>books · authors · series")]
    Kafka[("Kafka :9092<br/>KRaft<br/>catalogue.* · core.user.interaction")]
    Qdrant[("Qdrant :6333<br/>catalogue_books<br/>catalogue_users")]
    AI["OpenAI<br/>optional RAG answers"]
    Exporter["metrics-exporter :9115<br/>health + Kafka stats"]
    Prom[("Prometheus :9090")]
    Grafana["Grafana :3000<br/>Bookiev2 Overview"]

    Client -->|"HTTP"| Core
    Client -->|"HTTP"| Cat
    Client -->|"HTTP"| Disc

    Cat -->|"HTTP fetch"| Ext
    Cat -->|"write / upsert"| Mongo
    Disc -->|"read fallback only"| Mongo

    Cat -->|"produce: book / author / series events"| Kafka
    Core -->|"produce: core.user.interaction (fire-and-forget)"| Kafka
    Kafka -->|"consume: reindex books / update user vectors"| Disc

    Core -->|"gRPC GetBook :50057"| Cat
    Disc -->|"gRPC GetBooksByIds / GetBooksByAuthor :50057"| Cat

    Disc -->|"upsert / query vectors"| Qdrant
    Disc -.->|"HTTPS, only if OPENAI_API_KEY is set"| AI

    Exporter -->|"GET /health"| Core
    Exporter -->|"GET /health"| Cat
    Exporter -->|"GET /health + events/status"| Disc
    Prom -->|"scrape /metrics"| Exporter
    Grafana -->|"query"| Prom
```

### Who talks to whom

| From | To | Protocol | Port | Purpose |
|------|----|----------|------|---------|
| Client | `core` | HTTP | 8000 | Auth, users, follows, social |
| Client | `catalogue` | HTTP | 8001 | Book / author / series search & ingest |
| Client | `discovery` | HTTP | 8002 | Embeddings, semantic search, recommendations, RAG |
| `catalogue` | External APIs | HTTP | — | Fetch source records |
| `catalogue` | MongoDB | TCP | 27017 | Persist books, authors, series |
| `catalogue` / `core` | Kafka | TCP | 9092 | Publish events |
| `discovery` | Kafka | TCP | 9092 | Consume & reindex |
| `discovery` / `core` | `catalogue` | gRPC | 50057 | Fetch book records |
| `discovery` | Qdrant | HTTP | 6333 | Vector upsert / query |
| `discovery` | OpenAI | HTTPS | — | Optional generative RAG |
| metrics-exporter | services | HTTP | 8000/8001/8002 | Health & stats |
| Prometheus | metrics-exporter | HTTP | 9115 | Scrape |
| Grafana | Prometheus | HTTP | 9090 | Dashboards |

---

## Key Flows

### 1. New book enters the catalogue

```mermaid
sequenceDiagram
    participant Client
    participant Cat as catalogue
    participant Ext as External APIs
    participant Mongo as MongoDB
    participant Kafka
    participant Disc as discovery
    participant Qdrant

    Client->>Cat: POST /api/v1/catalogue/books/ingest
    Cat->>Ext: search Google Books / OpenLibrary / Internet Archive / Wikipedia
    Ext-->>Cat: raw records
    Cat->>Mongo: upsert books / authors / series
    Cat->>Kafka: catalogue.book.ingested
    Kafka->>Disc: consume event (group: discovery-indexer)
    Disc->>Cat: gRPC BookService.GetBooksByIds
    Cat-->>Disc: fresh book records
    Disc->>Qdrant: upsert 384-dim multilingual vectors
    Client->>Disc: GET /vectors/books/search?q=...
    Disc->>Qdrant: query vectors
    Qdrant-->>Client: semantic matches
```

### 2. Core validates a shelf ISBN

```mermaid
sequenceDiagram
    participant Client
    participant Core as core
    participant Cat as catalogue

    Client->>Core: add book to shelf (ISBN)
    Core->>Cat: gRPC BookService.GetBook(isbn)
    Cat-->>Core: Book + found=true
    Core-->>Client: accepted with title/year/author metadata
```

### 3. Social interaction updates recommendations

User profiles are updated **eventually**: `core` publishes and returns immediately; `discovery` rebuilds the user vector when it consumes the event.

```mermaid
sequenceDiagram
    participant Client
    participant Core as core
    participant Kafka
    participant Disc as discovery
    participant Cat as catalogue
    participant Qdrant

    Client->>Core: like / rate / review a book
    Core->>Kafka: core.user.interaction (fire-and-forget)
    Kafka->>Disc: consume event (group: discovery-indexer)
    Disc->>Cat: gRPC BookService.GetBook (resolve ISBN)
    Cat-->>Disc: catalogue book id
    Disc->>Qdrant: rebuild user vector
    Client->>Disc: HTTP or gRPC Recommend(user_id)
    Disc->>Qdrant: query nearest books
    Qdrant-->>Client: recommendations
```

---

## Kafka Topics

| Topic | Producer | Consumer | Effect |
|-------|----------|----------|--------|
| `catalogue.book.ingested` | catalogue | discovery | Re-embed that book |
| `catalogue.author.upserted` | catalogue | discovery | Re-embed books by that author |
| `catalogue.series.ingested` | catalogue | discovery | Re-embed the series' book_ids |
| `core.user.interaction` | core | discovery | Rebuild the affected user's Qdrant vector |

Kafka is **optional**. If the broker is down, all three services continue serving HTTP/gRPC; publishing becomes a no-op and discovery simply ignores events.

---

## gRPC Contracts

| Service | Port | RPCs |
|---------|------|------|
| `BookService` (`proto/book_v4.proto`) | 50057 | `GetBook`, `GetBooksByIds`, `GetBooksByAuthor`, `Health` |
| `RecommendationService` (`proto/recommendation.proto`) | 50056 | `UpdateUserProfile`, `Recommend`, `AskRag`, `Health` |

`core` no longer calls `UpdateUserProfile` directly — social actions travel over Kafka instead.

Regenerate stubs after changing a contract:

```bash
python -m grpc_tools.protoc -I. --python_out=. --grpc_python_out=. \
  proto/book_v4.proto proto/recommendation.proto
```

---

## Postman Collections

Ready-to-import collections are in the repo root:

- `Bookiev2-Monolith.postman_collection.json` — core (auth → user → follow → social)
- `Bookiev2-Catalogue.postman_collection.json`
- `Bookiev2-Discovery.postman_collection.json`
- `Bookiev2-External-APIs.postman_collection.json` (+ SIMPLE variant)

---

## Monitoring

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) (Grafana). Default login is `admin` with the password from `GRAFANA_ADMIN_PASSWORD` in the root `.env` (defaults to `admin`).

The **Bookiev2 Overview** dashboard is provisioned automatically and shows:

- Service health & dependency status
- Kafka producer / consumer state
- Interaction publishing & event throughput

---

## Project Structure

```
bookie/
├── core/                 # Modular monolith (auth, user, follow, social)
├── catalogue/            # Books / authors / series + external ingest
├── discovery/            # Vectors, search, recommendations, RAG
├── monitoring/           # Prometheus + Grafana config
├── proto/                # Shared gRPC contracts
├── docker-compose.yml
├── LICENSE
└── README.md
```

Each service has its own `README.md` with detailed run instructions, environment variables, and endpoint lists.

---

## License

This project is licensed under the [MIT License](LICENSE).
