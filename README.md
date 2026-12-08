# Bookiev2 — service communication map

Bookiev2 is split into three independently runnable services plus shared
infrastructure. This README shows **who talks to whom, using which protocol**.

- [`core`](core/README.md) — modular monolith (auth, user, follow, social), HTTP `:8000`
- [`catalogue`](catalogue/README.md) — books/authors/series, HTTP `:8001`, gRPC `:50057`
- [`discovery`](discovery/README.md) — vectors/search/RAG, HTTP `:8002`, gRPC `:50056`
- Monitoring: Prometheus `:9090`, Grafana `:3000`, metrics exporter `:9115`
- Shared contracts: [`proto/`](proto/)

Editable diagrams are also available as `Diagram.drawio`,
`Services-and-Functions.drawio`, and `Services-and-Functions.svg`.

## Communication diagram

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

## Who communicates with whom

| From | To | Protocol | Port | Purpose |
| --- | --- | --- | --- | --- |
| Client / Postman | `core` | HTTP | `8000` | Auth, users, follows, social features |
| Client / Postman | `catalogue` | HTTP | `8001` | Book/author/series search and ingest |
| Client / Postman | `discovery` | HTTP | `8002` | Embeddings, semantic search, recommendations, RAG |
| `catalogue` | External APIs | HTTP | — | Fetch Google Books, OpenLibrary, Internet Archive, Wikipedia records |
| `catalogue` | MongoDB | TCP | `27017` | Store normalised books, authors, series |
| `catalogue` | Kafka | TCP | `9092` | Publish catalogue change events |
| `core` | Kafka | TCP | `9092` | Publish `core.user.interaction` without blocking |
| `discovery` | Kafka | TCP | `9092` | Consume catalogue and core interaction events |
| `discovery` | `catalogue` | **gRPC** | `50057` | Fetch fresh book records for indexing |
| `discovery` | MongoDB | TCP | `27017` | Fallback only, when gRPC is unavailable |
| `discovery` | Qdrant | HTTP | `6333` | Upsert/query book and user vectors |
| `discovery` | OpenAI | HTTPS | — | Optional generated RAG answers |
| `core` | `catalogue` | **gRPC** | `50057` | Validate ISBN and fetch book metadata |
| `metrics-exporter` | `core` / `catalogue` / `discovery` | HTTP | `8000`/`8001`/`8002` | Scrape health and event stats |
| Prometheus | `metrics-exporter` | HTTP | `9115` | Store scraped metrics |
| Grafana | Prometheus | HTTP | `9090` | Query and visualise metrics |

## Key flows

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

User profiles are updated eventually: `core` publishes and returns immediately,
while `discovery` rebuilds the Qdrant vector when it consumes the event.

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

## Kafka topics

| Topic | Producer | Consumer | Effect |
| --- | --- | --- | --- |
| `catalogue.book.ingested` | `catalogue` | `discovery` | Re-embed that book |
| `catalogue.author.upserted` | `catalogue` | `discovery` | Re-embed books by that author |
| `catalogue.series.ingested` | `catalogue` | `discovery` | Re-embed the series' `book_ids` |
| `core.user.interaction` | `core` | `discovery` | Rebuild the affected user's Qdrant vector |

Kafka is optional. If the broker is down, all three services keep serving
HTTP/gRPC; publishing becomes a no-op in `core` and discovery ignores events.

## gRPC contracts

| Service | Port | RPCs |
| --- | --- | --- |
| `BookService` (`proto/book_v4.proto`) | `50057` | `GetBook`, `GetBooksByIds`, `GetBooksByAuthor`, `Health` |
| `RecommendationService` (`proto/recommendation.proto`) | `50056` | `UpdateUserProfile`, `Recommend`, `AskRag`, `Health` |

`RecommendationService` is still served for direct/external clients. `core` no
longer calls `UpdateUserProfile`; social actions travel over Kafka instead.

Regenerate the stubs after changing a contract:

```powershell
python -m grpc_tools.protoc -I. --python_out=. --grpc_python_out=. `
  proto/book_v4.proto proto/recommendation.proto
```

## Run everything with Docker Compose

One command builds and starts all nine containers: MongoDB, Qdrant, Kafka,
`core`, `catalogue`, `discovery`, the metrics exporter, Prometheus and Grafana:

```powershell
docker compose up -d --build
docker compose ps
docker compose logs -f discovery
```

| Service | Host HTTP | Host gRPC | In-container dependency addresses |
| --- | --- | --- | --- |
| `core` | `http://127.0.0.1:8000` | — | `catalogue:50057`, `kafka:9093` |
| `catalogue` | `http://127.0.0.1:8001` | `127.0.0.1:50057` | `mongo:27017`, `kafka:9093` |
| `discovery` | `http://127.0.0.1:8002` | `127.0.0.1:50056` | `mongo:27017`, `qdrant:6333`, `kafka:9093`, `catalogue:50057` |
| `metrics-exporter` | `http://127.0.0.1:9115/metrics` | — | `core:8000`, `catalogue:8001`, `discovery:8002` |
| Prometheus | `http://127.0.0.1:9090` | — | `metrics-exporter:9115` |
| Grafana | `http://127.0.0.1:3000` | — | `prometheus:9090` |

All services are covered by Compose health checks. To verify the stack:

```powershell
docker compose ps
docker compose up -d --wait
```

If every URL is unreachable, Docker Desktop itself is probably stopped. Start
Docker Desktop first, wait until `docker info` succeeds, then run
`docker compose up -d --wait` again. Stopping Docker Desktop stops all nine
containers.

### Monitoring with Grafana

Open <http://127.0.0.1:3000> and sign in as `admin` with the password from
`GRAFANA_ADMIN_PASSWORD` in the root `.env` (default: `admin`). The
**Bookiev2 Overview** dashboard is provisioned automatically from
`monitoring/grafana/dashboards/`; it shows service health, dependency status,
Kafka flags, interaction publishing, consumer state and event throughput.

Change `GRAFANA_ADMIN_PASSWORD` before starting a fresh Compose stack to set a
different password. For an existing stack, Grafana's persisted admin password
must also be changed through the UI or API. The stdlib-only exporter at
`http://127.0.0.1:9115/metrics` reads
the existing `/health` and `/api/v1/discovery/events/status` endpoints, so no
application code changes are needed. Prometheus stores its data in the
`prometheus_data` volume and Grafana in `grafana_data`.

Kafka exposes two listeners: host clients keep using `127.0.0.1:9092`, while
containers use `kafka:9093`. API docs are at `/docs` and health checks at
`/health` on each HTTP port.

### Run without Docker

```powershell
docker compose up -d mongo qdrant kafka

python -m uvicorn core.main:app --reload --port 8000
python -m uvicorn catalogue.main:app --reload --port 8001
python -m uvicorn discovery.main:app --reload --port 8002
```

From inside a service directory, use `python run.py --reload --port <port>`
instead.

`core` gateway flags live in `core/.env`. `EXTERNAL_SERVICES_ENABLED` controls
the catalogue gRPC gateway; `KAFKA_ENABLED` controls interaction publishing.
Set both to `false` to run the monolith completely standalone.
