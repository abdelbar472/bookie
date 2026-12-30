# Discovery — Search, Recommendations & RAG

Standalone FastAPI service for embeddings, semantic search, personalized recommendations, and RAG.

It never imports Core or Catalogue code. It reads books from the shared MongoDB catalogue (or via gRPC), stores vectors in Qdrant, and consumes Kafka events to stay up to date.

See the [root architecture map](../README.md#communication-map) for the full picture.

---

## What it does

- Embed books with a local multilingual model (FastEmbed)
- Semantic search (Arabic + English)
- Build **per-user** preference vectors from likes / interactions
- **Weighted user embeddings** — when `book_weights` (ratings) are supplied, the user vector is a weighted average of individual book vectors, so books a user rates higher pull their profile toward that content. Each user thus has their own distinct embedding.
- Recommend books near a user vector, excluding already-liked books
- Answer questions over the catalogue (extractive or optional OpenAI-generated)

---

## Quick start

**Full stack (recommended)**

```bash
docker compose up -d --build
```

**This service only**

```bash
pip install -r discovery/requirements.txt
docker compose up -d --wait mongo qdrant kafka
python -m uvicorn discovery.main:app --reload --port 8002
```

- Swagger UI → http://127.0.0.1:8002/docs  
- Health → `GET /health`

> Run from the **repo root**. Inside the `discovery/` directory use `python -m uvicorn main:app --reload --port 8002`.

---

## Main endpoints

All routes are under `/api/v1/discovery`.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/health` | MongoDB, Qdrant, Kafka, gRPC + embedding model info |
| `POST` | `/vectors/books/reindex` | Embed MongoDB books and upsert into Qdrant |
| `GET` | `/vectors/books/search?q=...` | Semantic search |
| `POST` | `/vectors/users` | Create / update a user vector |
| `GET` | `/vectors/recommendations?user_id=...` | Recommend books for a user |
| `POST` | `/rag/ask` | Retrieve context and answer a question |
| `GET` | `/events/status` | Kafka consumer state and counters |

### Example requests

```bash
# Reindex books (after catalogue ingest)
curl -X POST http://127.0.0.1:8002/api/v1/discovery/vectors/books/reindex \
  -H "Content-Type: application/json" \
  -d '{"limit": 5000}'

# Semantic search (Arabic)
curl "http://127.0.0.1:8002/api/v1/discovery/vectors/books/search?q=%D8%A7%D9%84%D8%AE%D9%8A%D9%85%D9%8A%D8%A1&limit=5"

# Create user vector (equal weights)
curl -X POST http://127.0.0.1:8002/api/v1/discovery/vectors/users \
  -H "Content-Type: application/json" \
  -d '{"user_id":"user-1","liked_book_ids":["BOOK_ID"],"profile_text":"Arabic fantasy"}'

# Create user vector with per-book weights (ratings). Books with higher weights
# pull the user embedding toward their content, so each user gets a distinct
# embedding and personalized recommendations.
curl -X POST http://127.0.0.1:8002/api/v1/discovery/vectors/users \
  -H "Content-Type: application/json" \
  -d '{"user_id":"user-1","liked_book_ids":["BOOK_A","BOOK_B"],"book_weights":{"BOOK_A":5.0,"BOOK_B":2.0},"profile_text":"Arabic fantasy"}'

# Recommendations (different per user because each user has their own vector)
curl "http://127.0.0.1:8002/api/v1/discovery/vectors/recommendations?user_id=user-1&limit=5"

# RAG
curl -X POST http://127.0.0.1:8002/api/v1/discovery/rag/ask \
  -H "Content-Type: application/json" \
  -d '{"question":"What books are about a wizard school?","limit":5}'
```

---

## Kafka events

Discovery consumes four topics:

| Topic | Producer | Action |
|-------|----------|--------|
| `catalogue.book.ingested` | Catalogue | Re-embed that book |
| `catalogue.author.upserted` | Catalogue | Re-embed books by that author |
| `catalogue.series.ingested` | Catalogue | Re-embed the series book_ids |
| `core.user.interaction` | Core | Rebuild the user’s preference vector |

Consumer group: `discovery-indexer` (`auto_offset_reset=latest`).

Negative interactions (`dislike`, `unlike`, `hide`, `remove`, `ignore`) remove the book from the user’s liked list.

Interaction values are used as per-book weights: a 5-star rating contributes more to a user’s embedding than a 1-star rating or a plain like, so each user’s vector reflects the strength of their preferences.

If Kafka is unavailable, Discovery still serves all HTTP/gRPC routes; `/health` simply reports `"kafka": false`.

---

## gRPC RecommendationService (port 50056)

| RPC | Purpose |
|-----|---------|
| `UpdateUserProfile` | Add an interaction (still available for direct clients) |
| `Recommend` | Recommend books near a stored user vector |
| `AskRag` | Retrieve context and answer a question |
| `Health` | Server / Qdrant / Kafka status |

Discovery is also a **gRPC client** of Catalogue’s `BookService` (port 50057) for resolving ISBNs and fetching books during indexing. If gRPC is down it falls back to MongoDB.

---

## Configuration

| Variable | Default | Notes |
|----------|---------|-------|
| `MONGODB_URL` | `mongodb://127.0.0.1:27017` | Same DB as Catalogue |
| `MONGODB_DB` | `bookiev2_catalogue` | |
| `KAFKA_ENABLED` | `true` | Set `false` to disable the consumer |
| `KAFKA_BOOTSTRAP_SERVERS` | `127.0.0.1:9092` | |
| `USER_INTERACTION_TOPIC` | `core.user.interaction` | |
| `GRPC_ENABLED` | `true` | |
| `GRPC_PORT` | `50056` | RecommendationService |
| `CATALOGUE_GRPC_HOST` / `PORT` | `127.0.0.1` / `50057` | BookService client |
| `QDRANT_URL` | `http://127.0.0.1:6333` | |
| `QDRANT_BOOKS_COLLECTION` | `catalogue_books` | |
| `QDRANT_USERS_COLLECTION` | `catalogue_users` | |
| `EMBEDDING_MODEL` | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` | 384-dim, local |
| `RAG_ANSWER_MODE` | `auto` | Uses OpenAI only if `OPENAI_API_KEY` is set |
| `OPENAI_API_KEY` | (empty) | Optional generative answers |
| `OPENAI_MODEL` | `gpt-4o-mini` | |

No external embedding API key is required — FastEmbed runs locally and caches the model. In Docker the cache lives in the `fastembed_cache` volume.

Qdrant point IDs are deterministic UUIDs derived from book/user IDs, so re-indexing does not create duplicates.

---

## Postman

Import `postman/discovery/Bookiev2-Discovery.postman_collection.json`.
It contains flat, ready-to-run requests (no folders or scripts) pointed at
`http://127.0.0.1:8002`.

---

## Notes for production / hosting

- Prefer environment variables over committed `.env` files.
- Qdrant and MongoDB should be persistent and backed up.
- The first startup downloads the embedding model (can take a minute).
- Set `OPENAI_API_KEY` only if you want generative RAG answers; otherwise the service stays fully local.
- Make sure the gRPC port (`50056`) and Catalogue’s gRPC port are reachable inside your network.
