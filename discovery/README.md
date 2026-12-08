# Bookiev2 Discovery API

Standalone FastAPI service for Qdrant embeddings, semantic book search,
recommendations and RAG. It reads books from the catalogue MongoDB collection
and never imports `core` or `catalogue`.

See the [root communication map](../README.md#communication-diagram) for how
this service consumes Kafka events from `core` and `catalogue`, and uses
gRPC/MongoDB for catalogue lookups and Qdrant for vectors.

## Start it

With the full stack in Docker (recommended):

```powershell
docker compose up -d --build
```

To run only this service locally:

```powershell
pip install -r discovery/requirements.txt
docker compose up -d --wait mongo qdrant kafka
python -m uvicorn discovery.main:app --reload --port 8002
```

If your current directory is already `discovery\`, use either:

```powershell
python -m uvicorn main:app --reload --port 8002
python run.py --reload --port 8002
```

Swagger UI: <http://127.0.0.1:8002/docs>

Catalogue runs separately on port **8001**; discovery uses port **8002**.

## Endpoints

All API routes are prefixed with `/api/v1/discovery`.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | MongoDB + Qdrant + Kafka + gRPC status, embedding model info |
| `POST` | `/api/v1/discovery/vectors/books/reindex` | Embed MongoDB books and upsert into Qdrant |
| `GET` | `/api/v1/discovery/vectors/books/search?q=...` | Semantic search (Arabic or English) |
| `POST` | `/api/v1/discovery/vectors/users` | Create a user vector from liked books and/or profile text |
| `GET` | `/api/v1/discovery/vectors/recommendations?user_id=...` | Recommend books near a user vector |
| `POST` | `/api/v1/discovery/rag/ask` | Retrieve context and answer a question |
| `GET` | `/api/v1/discovery/events/status` | Kafka topics, consumer state and counts (including `interactions`) |

### Examples

```powershell
# 1. Index books (run after catalogue ingest)
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8002/api/v1/discovery/vectors/books/reindex `
  -ContentType application/json -Body '{"limit": 5000}'

# 2. Arabic semantic search
Invoke-RestMethod -Uri 'http://127.0.0.1:8002/api/v1/discovery/vectors/books/search?q=%D8%A7%D9%84%D8%AE%D9%8A%D9%85%D9%8A%D8%A7%D8%A1&limit=5'

# 3. User vector (use a real book id from catalogue)
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8002/api/v1/discovery/vectors/users `
  -ContentType application/json -Body '{"user_id":"user-1","liked_book_ids":["BOOK_ID"],"profile_text":"Arabic fantasy"}'

# 4. Recommendations
Invoke-RestMethod -Uri 'http://127.0.0.1:8002/api/v1/discovery/vectors/recommendations?user_id=user-1&limit=5'

# 5. RAG
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8002/api/v1/discovery/rag/ask `
  -ContentType application/json -Body '{"question":"What books are about a wizard school?","limit":5}'

# 6. Kafka consumer status
Invoke-RestMethod -Uri http://127.0.0.1:8002/api/v1/discovery/events/status
```

## Kafka events from catalogue and core

The consumer subscribes to four topics; catalogue events re-embed books, while
core events update user vectors:

| Topic | Producer | Action |
| --- | --- | --- |
| `catalogue.book.ingested` | `catalogue` | Re-embed that book id |
| `catalogue.author.upserted` | `catalogue` | Find that author's books and re-embed them |
| `catalogue.series.ingested` | `catalogue` | Re-embed the series' `book_ids` |
| `core.user.interaction` | `core` | Rebuild the affected user's Qdrant profile vector |

Interaction handling is shared with the gRPC `UpdateUserProfile` RPC through
`discovery/interactions.py`. ISBNs are resolved to catalogue ids over
**gRPC** (`BookService`) before vectors are written; direct MongoDB reads are
only a fallback. A negative interaction (`dislike`, `unlike`, `hide`,
`remove`, `ignore`) removes the book from the user's liked list.

Consumer group: `discovery-indexer`. Events are consumed with `auto_offset_reset=latest`.
`GET /events/status` shows `processed`, `books`, `authors`, `series`,
`interactions`, `errors`, `grpc_fetches`, `grpc_books`, `mongo_fallbacks` and
the last event. If Kafka is down, discovery still serves all other routes;
`/health` then reports `"kafka": false`.

## gRPC RecommendationService

Discovery serves `proto/recommendation.proto` on port **50056**:

| RPC | Purpose |
| --- | --- |
| `UpdateUserProfile` | Add an interaction/book to a user vector (available for direct clients; `core` now publishes Kafka) |
| `Recommend` | Recommend books near a stored user vector |
| `AskRag` | Retrieve context and answer a question |
| `Health` | Server/Qdrant/Kafka status |

It also acts as a gRPC client of catalogue's `BookService` on port **50057** for
Kafka event indexing and interaction book-id resolution. `GET /health` reports
`"grpc": true` when the RecommendationService server is listening;
`GET /events/status` reports the BookService client connection under
`catalogue_grpc`. If either gRPC endpoint is unavailable, HTTP routes keep
working and indexing falls back to MongoDB.

## Configuration

Settings are read from the root `.env` and `discovery/.env` (environment
variables win; the service-local file overrides shared values):

| Variable | Default | Notes |
| --- | --- | --- |
| `MONGODB_URL` | `mongodb://127.0.0.1:27017` | Same database as catalogue |
| `MONGODB_DB` | `bookiev2_catalogue` | Books are read from `books` |
| `KAFKA_ENABLED` | `true` | Set `false` to disable the event consumer |
| `KAFKA_BOOTSTRAP_SERVERS` | `127.0.0.1:9092` | Docker Kafka broker |
| `KAFKA_TOPIC_PREFIX` | `catalogue` | Topic prefix shared with catalogue |
| `KAFKA_CONSUMER_GROUP` | `discovery-indexer` | Consumer group id |
| `USER_INTERACTION_TOPIC` | `core.user.interaction` | Interaction events produced by `core` |
| `GRPC_ENABLED` | `true` | Start the server and BookService client |
| `GRPC_PORT` | `50056` | RecommendationService port |
| `CATALOGUE_GRPC_HOST` | `127.0.0.1` | Catalogue BookService host |
| `CATALOGUE_GRPC_PORT` | `50057` | Catalogue BookService port |
| `QDRANT_URL` | `http://127.0.0.1:6333` | Docker Qdrant |
| `QDRANT_API_KEY` | empty | Only needed for remote Qdrant |
| `QDRANT_BOOKS_COLLECTION` | `catalogue_books` | Book vectors |
| `QDRANT_USERS_COLLECTION` | `catalogue_users` | User vectors |
| `EMBEDDING_MODEL` | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` | Local multilingual FastEmbed model, 384 dims |
| `EMBEDDING_DIM` | `384` | Must match the model |
| `RAG_ANSWER_MODE` | `auto` | `auto` uses OpenAI if `OPENAI_API_KEY` is set, otherwise extractive context |
| `OPENAI_API_KEY` | empty | Optional; only for generated RAG answers |
| `OPENAI_MODEL` | `gpt-4o-mini` | Used when OpenAI is enabled |

No external embedding API key is required: FastEmbed runs locally and caches
the model on disk. In Docker the cache is the persistent `fastembed_cache`
volume at `/app/.cache/fastembed` (`FASTEMBED_CACHE_PATH`); outside Docker
FastEmbed uses its own default cache directory. Qdrant point IDs are
deterministic UUIDs derived from book and user IDs, so reindexing does not
create duplicates.

## Postman

Import `Bookiev2-Discovery.postman_collection.json` from the workspace root.
It contains flat, ready-to-run requests (no folders or scripts) pointed at
`http://127.0.0.1:8002`.
