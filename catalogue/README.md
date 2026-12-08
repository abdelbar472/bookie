# Catalogue — Books, Authors & Series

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

- Swagger UI → http://127.0.0.1:8001/docs  
- Health → `GET /health`

> Run from the **repo root**. If you are already inside the `catalogue/` directory, use `python -m uvicorn main:app --reload --port 8001` instead.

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
GRPC_PORT=50057

# Optional – only needed behind broken CA / corporate proxies
HTTP_VERIFY_SSL=false
```

The service reads root `.env` and `catalogue/.env`. Real environment variables always win.

If MongoDB is unreachable the process still starts; `/health` reports `