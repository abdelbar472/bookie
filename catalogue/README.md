# Bookiev2 Catalogue (standalone)

A standalone FastAPI service for books, authors and series. It has **no
dependency on `core/`**, supports Arabic search, fetches from external APIs and
stores everything in MongoDB.

See the [root communication map](../README.md#communication-diagram) for how
this service talks to `core`, `discovery`, Kafka and MongoDB.

## Sources

- Google Books (`GOOGLE_BOOKS_API_KEY`)
- OpenLibrary
- Internet Archive
- Wikipedia (automatically `ar.wikipedia.org` for Arabic queries, otherwise `en`)

## Run

With the full stack in Docker (recommended):

```powershell
docker compose up -d --build
```

To run only this service locally, from the workspace root
(`E:\codes\bookiev2`):

```powershell
pip install -r catalogue/requirements.txt
docker compose up -d --wait mongo kafka
python -m uvicorn catalogue.main:app --reload --port 8001
```

If your current directory is already `catalogue\`, use one of these instead:

```powershell
python -m uvicorn main:app --reload --port 8001
python run.py --reload --port 8001
```

Do **not** use `catalogue.main:app` from inside `catalogue\` — Python looks for
a nested `catalogue` package there. Open <http://127.0.0.1:8001/docs> for
Swagger UI.

The `mongo` service is defined in the root `docker-compose.yml`. It listens on
`127.0.0.1:27017` and keeps data in the named volume `mongo_data`.
Stop it with `docker compose stop mongo`; delete its data with
`docker compose down -v`.

A ready-to-import Postman collection is at
`Bookiev2-Catalogue.postman_collection.json` in the workspace root.

## Environment

The service reads the root `.env` and `catalogue/.env` automatically. You can
also export real environment variables (they win over the files).

```dotenv
GOOGLE_BOOKS_API_KEY=your_key
MONGODB_URL=mongodb://127.0.0.1:27017
MONGODB_DB=bookiev2_catalogue
HTTP_PORT=8001
KAFKA_ENABLED=true
KAFKA_BOOTSTRAP_SERVERS=127.0.0.1:9092
KAFKA_TOPIC_PREFIX=catalogue
GRPC_ENABLED=true
GRPC_PORT=50057
# Optional, only for machines with broken CA bundles / corporate proxies:
HTTP_VERIFY_SSL=false
```

If MongoDB is not reachable, the app still starts. `GET /health` reports
`"mongodb": false` (status `degraded`) and catalogue routes return HTTP 503.

If Google rejects `GOOGLE_BOOKS_API_KEY`, the client retries without a key;
anonymous Google Books requests may still hit their daily quota. Other sources
continue to work.

## Kafka events → discovery

Every successful upsert of a book, author or series publishes an event:

| Topic | Published by |
| --- | --- |
| `catalogue.book.ingested` | book search, book ingest, series ingest, author search, author resolve |
| `catalogue.author.upserted` | author search, author resolve |
| `catalogue.series.ingested` | series ingest |

The discovery service consumes these topics and re-embeds only the affected
books into Qdrant. Start the broker with `docker compose up -d kafka`.
Kafka is optional: if the broker is unreachable, events are skipped and
catalogue keeps working. `GET /health` reports `"kafka": true` when the
producer is connected.

## gRPC BookService

The catalogue also serves the `BookService` contract defined in
`proto/book_v4.proto` on port **50057**:

| RPC | Purpose |
| --- | --- |
| `GetBook` | Find one book by ISBN-13 or ISBN-10 (used by `core` shelf validation) |
| `GetBooksByIds` | Fetch books by stable catalogue id (used by discovery event indexing) |
| `GetBooksByAuthor` | Fetch all books credited to an author (used by author events) |
| `Health` | Server/MongoDB status |

`GET /health` reports `"grpc": true` when the server is listening. If the port
is already in use, only the gRPC boundary is skipped — the HTTP API keeps
working. Regenerate the stubs after changing a `.proto` file:

```powershell
python -m grpc_tools.protoc -I. --python_out=. --grpc_python_out=. `
  proto/book_v4.proto proto/recommendation.proto
```

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Service, MongoDB, Kafka and gRPC status |
| `GET` | `/api/v1/catalogue/sources/google-books?q=...` | Test Google Books alone |
| `GET` | `/api/v1/catalogue/sources/openlibrary?q=...` | Test OpenLibrary alone |
| `GET` | `/api/v1/catalogue/sources/internet-archive?q=...` | Test Internet Archive alone |
| `GET` | `/api/v1/catalogue/sources/wikipedia?q=...` | Test Wikipedia (auto Arabic/English) |
| `GET` | `/api/v1/catalogue/sources/resolve-author?name=...` | Test Wikipedia + OpenLibrary author resolution |
| `GET` | `/api/v1/catalogue/sources/all?q=...` | Test all sources in parallel |
| `GET` | `/api/v1/catalogue/search?q=...` | Search books + authors + series |
| `GET` | `/api/v1/catalogue/books/search?q=...` | Search books, fetch + store |
| `POST` | `/api/v1/catalogue/books/ingest` | Ingest books for a query |
| `GET` | `/api/v1/catalogue/books` | List stored books |
| `GET` | `/api/v1/catalogue/books/{id}` | Get one book |
| `GET` | `/api/v1/catalogue/authors/search?q=...` | Search/resolve authors and store their books |
| `POST` | `/api/v1/catalogue/authors/resolve` | Resolve author + ingest their books |
| `GET` | `/api/v1/catalogue/authors` | List stored authors |
| `GET` | `/api/v1/catalogue/authors/{id}` | Get one author |
| `GET` | `/api/v1/catalogue/series/search?q=...` | Search series |
| `POST` | `/api/v1/catalogue/series/ingest` | Ingest one series |
| `GET` | `/api/v1/catalogue/series` | List stored series |
| `GET` | `/api/v1/catalogue/series/{id}` | Get one series |

The `/sources/*` endpoints call external APIs directly and do not require
MongoDB. They are the ones used by the **External APIs** Postman folder.

Arabic examples:

```powershell
curl "http://127.0.0.1:8001/api/v1/catalogue/books/search?q=%D8%A7%D9%84%D8%AE%D9%8A%D9%85%D9%8A%D8%A7%D8%A1"
curl -X POST http://127.0.0.1:8001/api/v1/catalogue/authors/resolve `
  -H "Content-Type: application/json" `
  -d '{"name":"نجيب محفوظ"}'
```

## Storage

MongoDB collections: `books`, `authors`, `series`. Record ids are stable hashes
derived from natural keys, so repeated ingests update instead of duplicating.
Arabic variants (`أإآا`, `ى/ي`, `ة/ه`, diacritics, tatweel) are normalised before
both storage and search.
