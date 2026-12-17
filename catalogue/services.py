"""Business logic: normalise external results and store/read them in MongoDB."""

from __future__ import annotations

import asyncio
import re
from datetime import datetime, timezone
from typing import Any

from bson import ObjectId

from .external import (
    fetch_all_sources,
    fetch_author_books,
    fetch_openlibrary_author,
    fetch_wikipedia_summary,
    resolve_author as resolve_author_external,
    search_wikipedia,
)
from .helpers import (
    as_list,
    clean_html,
    detect_language,
    extract_series,
    is_arabic,
    is_actor,
    make_record_id,
    make_slug,
    normalize_text,
    safe_year,
)
from .config import settings
from .events import publish_authors, publish_books, publish_series


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _https(url: Any) -> str | None:
    text = str(url or "").strip()
    if not text:
        return None
    if text.startswith("http://"):
        return "https://" + text[len("http://") :]
    return text


def _source_ref(source: Any, external_id: Any = None, url: Any = None) -> dict[str, Any]:
    return {
        "source": str(source or "unknown"),
        "external_id": str(external_id or "") or None,
        "url": _https(url),
    }


def _slug_for(data: dict[str, Any]) -> str:
    raw_id = str(data.get("id") or "")
    tail = raw_id.rsplit("_", 1)[-1][-8:] if raw_id else ""
    base = data.get("title") or data.get("name") or "item"
    slug = make_slug(base, max_length=80)
    return f"{slug}-{tail}" if tail else slug


def _serialize(doc: dict[str, Any]) -> dict[str, Any]:
    data = dict(doc)
    raw_id = data.pop("_id", None)
    if raw_id is not None:
        data["id"] = str(raw_id)
    data.setdefault("slug", _slug_for(data))
    return data


async def _find_by_id(collection: Any, record_id: str) -> dict[str, Any] | None:
    doc = await collection.find_one({"_id": record_id})
    if doc is None and ObjectId.is_valid(record_id):
        doc = await collection.find_one({"_id": ObjectId(record_id)})
    return doc


def _isbn_from_google(info: dict[str, Any]) -> tuple[str | None, str | None]:
    isbn13 = isbn10 = None
    for identifier in info.get("industryIdentifiers") or []:
        if not isinstance(identifier, dict):
            continue
        kind = str(identifier.get("type", "")).upper()
        value = re.sub(r"\D", "", str(identifier.get("identifier", "")))
        if kind == "ISBN_13" and len(value) == 13 and not isbn13:
            isbn13 = value
        elif kind == "ISBN_10" and len(value) == 10 and not isbn10:
            isbn10 = value
    return isbn13, isbn10


def _isbn_from_list(values: Any) -> tuple[str | None, str | None]:
    cleaned = [re.sub(r"\D", "", value) for value in as_list(values)]
    isbn13 = next((value for value in cleaned if len(value) == 13), None)
    isbn10 = next((value for value in cleaned if len(value) == 10), None)
    return isbn13, isbn10


def _normalize_book(raw: dict[str, Any], query_hint: str = "") -> dict[str, Any] | None:
    """Turn one raw API item into the common Mongo book document."""
    source = str(raw.get("_source") or "unknown")
    external_id = (
        raw.get("_external_id")
        or raw.get("identifier")
        or raw.get("key")
        or raw.get("id")
        or ""
    )
    external_id = str(external_id).strip()

    title = ""
    authors: list[str] = []
    description = ""
    published_year: int | None = None
    language = ""
    cover_url: str | None = None
    url: str | None = None
    isbn13: str | None = None
    isbn10: str | None = None
    subjects: list[str] = []

    if source == "google_books":
        info = raw.get("volumeInfo") or {}
        title = str(info.get("title") or "")
        authors = as_list(info.get("authors"))
        description = clean_html(info.get("description"))
        published_year = safe_year(info.get("publishedDate"))
        language = str(info.get("language") or "")
        isbn13, isbn10 = _isbn_from_google(info)
        image_links = info.get("imageLinks") or {}
        cover_url = _https(image_links.get("thumbnail") or image_links.get("small"))
        url = _https(info.get("infoLink") or (raw.get("accessInfo") or {}).get("webReaderLink"))
        subjects = as_list(info.get("categories"))[:12]
    elif source == "openlibrary":
        title = str(raw.get("title") or "")
        authors = as_list(raw.get("author_name"))
        description = clean_html(raw.get("description"))
        published_year = safe_year(raw.get("first_publish_year"))
        languages = as_list(raw.get("language"))
        language = languages[0] if languages else ""
        isbn13, isbn10 = _isbn_from_list(raw.get("isbn"))
        cover_id = raw.get("cover_i")
        if cover_id:
            cover_url = f"https://covers.openlibrary.org/b/id/{cover_id}-L.jpg"
        key = external_id
        url = f"https://openlibrary.org{key}" if key else None
        subjects = as_list(raw.get("subject"))[:12]
    elif source == "internet_archive":
        title = str(raw.get("title") or "")
        authors = as_list(raw.get("creator"))
        description = clean_html(raw.get("description"))
        published_year = safe_year(raw.get("year") or raw.get("date"))
        languages = as_list(raw.get("language"))
        language = languages[0] if languages else ""
        if external_id:
            cover_url = f"https://archive.org/services/img/{external_id}"
            url = f"https://archive.org/details/{external_id}"
        subjects = as_list(raw.get("subject"))[:12]
    elif source == "wikipedia":
        title = str(raw.get("title") or "")
        description = clean_html(raw.get("description"))
        language = str(raw.get("language") or detect_language(title))
        cover_url = _https(raw.get("thumbnail_url"))
        url = _https(raw.get("url"))
    else:
        title = str(raw.get("title") or raw.get("name") or "")
        authors = as_list(raw.get("author") or raw.get("authors"))
        description = clean_html(raw.get("description"))
        published_year = safe_year(raw.get("year") or raw.get("published_year"))
        language = str(raw.get("language") or "")
        cover_url = _https(raw.get("cover_url"))
        url = _https(raw.get("url"))

    title = clean_html(title).strip()
    if not title:
        return None

    if is_arabic(title) or is_arabic(" ".join(authors)):
        language = "ar"
    elif not language:
        language = "en"

    normalized_authors = [value for value in (normalize_text(a) for a in authors) if value]
    series = extract_series(title)
    search_parts = [
        title,
        *authors,
        description[:500],
        series["name"] if series else "",
        " ".join(subjects[:10]),
        query_hint if is_arabic(query_hint) else "",
    ]
    now = _utcnow()

    slug = make_slug(title, max_length=80)
    return {
        "_id": make_record_id("book", title, authors[0] if authors else ""),
        "title": title,
        "slug": slug,
        "normalized_title": normalize_text(title),
        "authors": authors,
        "normalized_authors": normalized_authors,
        "description": description or None,
        "isbn13": isbn13,
        "isbn10": isbn10,
        "published_year": published_year,
        "language": language,
        "cover_url": cover_url,
        "url": url,
        "series": series,
        "subjects": subjects,
        "sources": [_source_ref(source, external_id, url)],
        "search_text": normalize_text(" ".join(search_parts))[:2000],
        "created_at": now,
        "updated_at": now,
    }


def _merge_sources(current: list[dict[str, Any]], incoming: list[dict[str, Any]]) -> None:
    seen = {(item.get("source"), item.get("external_id")) for item in current}
    for item in incoming:
        key = (item.get("source"), item.get("external_id"))
        if key not in seen:
            current.append(item)
            seen.add(key)


def _merge_book_docs(current: dict[str, Any], incoming: dict[str, Any]) -> None:
    for field in (
        "description",
        "isbn13",
        "isbn10",
        "published_year",
        "cover_url",
        "url",
        "language",
    ):
        if not current.get(field) and incoming.get(field):
            current[field] = incoming[field]
    if not current.get("series") and incoming.get("series"):
        current["series"] = incoming["series"]
    for field in ("authors", "normalized_authors", "subjects"):
        merged = list(current.get(field) or [])
        seen = set(merged)
        for value in incoming.get(field) or []:
            if value not in seen:
                merged.append(value)
                seen.add(value)
        current[field] = merged
    _merge_sources(current.get("sources") or [], incoming.get("sources") or [])


def merge_books(
    raw_items: list[dict[str, Any]],
    limit: int,
    query_hint: str = "",
) -> list[dict[str, Any]]:
    """Normalise and de-duplicate raw records from all sources."""
    ordered: list[dict[str, Any]] = []
    by_id: dict[str, dict[str, Any]] = {}
    for raw in raw_items:
        if not isinstance(raw, dict):
            continue
        doc = _normalize_book(raw, query_hint)
        if not doc:
            continue
        existing = by_id.get(doc["_id"])

        # Wikipedia-style records often have no author. Attach them to the
        # same-title book that does, instead of creating a near-duplicate.
        if not existing:
            if not doc["authors"]:
                existing = next(
                    (
                        item
                        for item in ordered
                        if item["normalized_title"] == doc["normalized_title"]
                    ),
                    None,
                )
            else:
                existing = next(
                    (
                        item
                        for item in ordered
                        if item["normalized_title"] == doc["normalized_title"]
                        and not item["authors"]
                    ),
                    None,
                )
                if existing:
                    old_id = existing["_id"]
                    existing["_id"] = doc["_id"]
                    by_id.pop(old_id, None)
                    by_id[doc["_id"]] = existing

        if existing:
            _merge_book_docs(existing, doc)
        else:
            by_id[doc["_id"]] = doc
            ordered.append(doc)
        if len(ordered) >= limit:
            break
    return ordered


async def _upsert(collection: Any, doc: dict[str, Any]) -> None:
    from pymongo.errors import DuplicateKeyError

    now = _utcnow()
    set_doc = {
        key: value
        for key, value in doc.items()
        if key not in ("_id", "created_at", "updated_at", "slug")
    }
    set_doc["updated_at"] = now

    # A doc may already be serialized (_id -> id); recover the Mongo _id.
    doc_id = doc.get("_id") or doc.get("id")

    # Upsert by slug so that different external sources assigning different
    # _ids to the same book don't collide on the unique slug index.
    filter_doc = {"slug": doc.get("slug")} if doc.get("slug") else ({"_id": doc_id} if doc_id else {})
    try:
        await collection.update_one(
            filter_doc,
            {
                "$set": set_doc,
                "$setOnInsert": {
                    "created_at": doc.get("created_at") or now,
                    "_id": doc.get("_id") or doc_id,
                },
            },
            upsert=True,
        )
        return
    except DuplicateKeyError:
        pass

    # Fallback: update existing record matched by unique natural keys.
    filters = []
    if doc.get("slug"):
        filters.append({"slug": doc["slug"]})
    if doc.get("normalized_name"):
        filters.append({"normalized_name": doc["normalized_name"]})
    if doc_id:
        filters.append({"_id": doc_id})
    for f in filters:
        res = await collection.update_one(f, {"$set": set_doc})
        if res.matched_count:
            return

    insert_doc = dict(set_doc)
    if doc_id:
        insert_doc["_id"] = doc_id
    insert_doc["created_at"] = doc.get("created_at") or now
    if doc.get("slug"):
        insert_doc["slug"] = doc["slug"]
    try:
        await collection.insert_one(insert_doc)
    except DuplicateKeyError:
        return


def _mongo_text_query(query: str, language: str | None = None) -> dict[str, Any]:
    """Build an Arabic-aware regex query over normalised Mongo fields."""
    normalized = normalize_text(query)
    if not normalized:
        return {}
    terms = normalized.split()
    whole = " ".join(terms)
    clauses: list[dict[str, Any]] = [
        {"normalized_title": {"$regex": re.escape(whole), "$options": "i"}},
        {"normalized_authors": {"$regex": re.escape(whole), "$options": "i"}},
        {"isbn13": {"$regex": re.escape(whole), "$options": "i"}},
        {"isbn10": {"$regex": re.escape(whole), "$options": "i"}},
        {
            "$and": [
                {"search_text": {"$regex": re.escape(term), "$options": "i"}}
                for term in terms
            ]
        },
    ]
    mongo_query: dict[str, Any] = {"$or": clauses}
    if language:
        mongo_query["language"] = language
    return mongo_query


async def search_books(db: Any, query: str, limit: int) -> dict[str, Any]:
    """Return local matches fast; fetch external sources when needed.

    External ingestion is bounded by timeouts so search stays responsive.
    Any discovered books are still stored in MongoDB for direct access later.
    """
    mongo_query = _mongo_text_query(query)
    total = await db.books.count_documents(mongo_query)
    cursor = (
        db.books.find(mongo_query)
        .sort("updated_at", -1)
        .limit(limit)
    )
    items = [_serialize(doc) async for doc in cursor]

    # Fast path: serve local matches immediately.
    if items:
        return {
            "query": query,
            "total": total,
            "fetched": 0,
            "stored": 0,
            "items": items[:limit],
        }

    # No local matches: try external sources with a hard timeout.
    try:
        raw_items = await asyncio.wait_for(fetch_all_sources(query, limit), timeout=12)
    except Exception:
        raw_items = []
    fresh_docs = merge_books(raw_items, limit, query) if raw_items else []
    for doc in fresh_docs:
        await _upsert(db.books, doc)
    if fresh_docs:
        await upsert_authors_from_books(db, fresh_docs)
        await upsert_series_from_books(db, fresh_docs)
        try:
            await asyncio.wait_for(resolve_and_ingest_authors(db, fresh_docs), timeout=8)
        except Exception:
            pass
        await publish_books(fresh_docs)

    total = await db.books.count_documents(mongo_query)
    cursor = (
        db.books.find(mongo_query)
        .sort("updated_at", -1)
        .limit(limit)
    )
    items = [_serialize(doc) async for doc in cursor]

    seen_ids = {item.get("id") for item in items}
    for doc in fresh_docs:
        if doc["_id"] not in seen_ids:
            items.append(_serialize(doc))
            seen_ids.add(doc["_id"])

    return {
        "query": query,
        "total": total,
        "fetched": len(raw_items),
        "stored": len(fresh_docs),
        "items": items[:limit],
    }


async def ingest_books(db: Any, query: str, limit: int) -> dict[str, Any]:
    raw_items = await fetch_all_sources(query, settings.MAX_SEARCH_LIMIT)
    # Store ALL merged docs so every discovered book is persisted to MongoDB.
    docs = merge_books(raw_items, settings.MAX_SEARCH_LIMIT, query)
    for doc in docs:
        await _upsert(db.books, doc)
    await upsert_authors_from_books(db, docs)
    await upsert_series_from_books(db, docs)
    # Resolve newly discovered authors externally and ingest their books too,
    # so every book strictly connects to a fully-resolved author.
    await resolve_and_ingest_authors(db, docs)
    await publish_books(docs)
    return {
        "query": query,
        "fetched": len(raw_items),
        "stored": len(docs),
        "items": [_serialize(doc) for doc in docs],
    }


async def list_books(
    db: Any,
    limit: int,
    skip: int = 0,
    language: str | None = None,
    search: str | None = None,
) -> dict[str, Any]:
    mongo_query: dict[str, Any] = _mongo_text_query(search, language) if search else {}
    if language and not search:
        mongo_query["language"] = language
    total = await db.books.count_documents(mongo_query)
    cursor = (
        db.books.find(mongo_query)
        .sort("updated_at", -1)
        .skip(skip)
        .limit(limit)
    )
    return {
        "total": total,
        "skip": skip,
        "limit": limit,
        "items": [_serialize(doc) async for doc in cursor],
    }


async def get_book(db: Any, book_id: str) -> dict[str, Any] | None:
    value = str(book_id or "").strip()
    if not value:
        return None
    # Try by MongoDB _id first
    doc = await _find_by_id(db.books, value)
    if not doc:
        # SEO-friendly fallback: allow ISBN lookups on the detail route.
        isbn = re.sub(r"\D", "", value)
        if len(isbn) in (10, 13):
            doc = await db.books.find_one({"$or": [{"isbn13": isbn}, {"isbn10": isbn}]})
    if not doc:
        # Slug-based lookup: match stored slug field directly.
        doc = await db.books.find_one({"slug": value})
    if not doc:
        # SEO slugs are serialized with an id tail (<slug>-<tail>) while the
        # stored slug has no tail. Recover by matching the trailing id fragment.
        tail = value.rsplit("-", 1)[-1]
        if tail:
            doc = await db.books.find_one({"_id": {"$regex": f"{re.escape(tail)}$"}})
            if doc and _slug_for(_serialize(dict(doc))) != value:
                doc = None
    return _serialize(doc) if doc else None


def _normalize_author(
    resolved: dict[str, Any] | None,
    fallback_name: str,
) -> dict[str, Any]:
    resolved = resolved or {}
    name = clean_html(resolved.get("name") or fallback_name).strip()
    normalized_name = normalize_text(name)
    lang = str(resolved.get("language") or detect_language(name))
    alternate_names = as_list(resolved.get("alternate_names"))[:10]
    bio = clean_html(resolved.get("bio"))
    now = _utcnow()

    sources: list[dict[str, Any]] = []
    for source in resolved.get("sources") or []:
        if isinstance(source, dict):
            sources.append(
                _source_ref(
                    source.get("source"),
                    source.get("external_id"),
                    source.get("url"),
                )
            )

    search_parts = [name, *alternate_names, bio[:500]]
    return {
        "_id": make_record_id("author", normalized_name),
        "name": name,
        "normalized_name": normalized_name,
        "language": lang,
        "bio": bio or None,
        "wikipedia_url": _https(resolved.get("wikipedia_url")),
        "wikipedia_title": resolved.get("wikipedia_title"),
        "openlibrary_key": resolved.get("openlibrary_key"),
        "openlibrary_url": _https(resolved.get("openlibrary_url")),
        "alternate_names": alternate_names,
        "birth_date": str(resolved["birth_date"]) if resolved.get("birth_date") else None,
        "death_date": str(resolved["death_date"]) if resolved.get("death_date") else None,
        "sources": sources,
        "book_ids": [],
        "search_text": normalize_text(" ".join(search_parts))[:2000],
        "created_at": now,
        "updated_at": now,
    }


def _normalize_author_minimal(name: str) -> dict[str, Any]:
    """Create a minimal author record from a name only (no external resolution)."""
    clean_name = clean_html(name).strip()
    normalized_name = normalize_text(clean_name)
    lang = detect_language(clean_name)
    now = _utcnow()
    return {
        "_id": make_record_id("author", normalized_name),
        "name": clean_name,
        "normalized_name": normalized_name,
        "language": lang,
        "bio": None,
        "wikipedia_url": None,
        "wikipedia_title": None,
        "openlibrary_key": None,
        "openlibrary_url": None,
        "alternate_names": [],
        "birth_date": None,
        "death_date": None,
        "sources": [],
        "book_ids": [],
        "search_text": normalize_text(clean_name)[:2000],
        "created_at": now,
        "updated_at": now,
    }


async def upsert_authors_from_books(db: Any, books: list[dict[str, Any]]) -> None:
    """Ensure every author name appearing on ingested books has an author record.

    Creates minimal records when external resolution is unavailable, links
    the book to each author's `book_ids`, and writes `author_ids` back to
    books so the relationship is strict in both directions.
    """
    author_by_id: dict[str, dict[str, Any]] = {}
    book_author_ids: dict[str, list[str]] = {}
    for book in books:
        book_id = book.get("_id")
        authors = book.get("authors") or []
        for name in authors:
            if not name:
                continue
            norm = normalize_text(name)
            aid = make_record_id("author", norm)
            if book_id:
                book_author_ids.setdefault(book_id, [])
                if aid not in book_author_ids[book_id]:
                    book_author_ids[book_id].append(aid)
            doc = author_by_id.get(aid)
            if doc is None:
                existing = await db.authors.find_one({"_id": aid})
                doc = _serialize(existing) if existing else _normalize_author_minimal(name)
                if book_id and book_id not in (doc.get("book_ids") or []):
                    doc.setdefault("book_ids", []).append(book_id)
                author_by_id[aid] = doc
            elif book_id and book_id not in (doc.get("book_ids") or []):
                doc.setdefault("book_ids", []).append(book_id)

    for aid, doc in author_by_id.items():
        await _upsert(db.authors, doc)

    now = _utcnow()
    for book_id, aids in book_author_ids.items():
        await db.books.update_one(
            {"_id": book_id},
            {"$set": {"author_ids": aids, "updated_at": now}},
        )

    if author_by_id:
        await publish_authors(list(author_by_id.values()))

async def upsert_series_from_books(db: Any, books: list[dict[str, Any]]) -> None:
    """Create minimal series records for any series named on ingested books."""
    series_by_id: dict[str, dict[str, Any]] = {}
    book_series_updates: list[tuple[str, str]] = []
    for book in books:
        series_info = book.get("series") or {}
        sname = series_info.get("name") if isinstance(series_info, dict) else None
        if not sname:
            continue
        norm = normalize_text(sname)
        sid = make_record_id("series", norm)
        bid = book.get("_id")
        if bid:
            book_series_updates.append((bid, sid))
        doc = series_by_id.get(sid)
        if doc is None:
            existing = await db.series.find_one({"_id": sid})
            doc = _serialize(existing) if existing else None
            if doc is None:
                lang = detect_language(sname)
                now = _utcnow()
                doc = {
                    "_id": sid,
                    "name": clean_html(sname).strip(),
                    "normalized_name": norm,
                    "language": lang,
                    "description": None,
                    "wikipedia_url": None,
                    "cover_url": book.get("cover_url"),
                    "sources": list(book.get("sources") or [])[:5],
                    "book_ids": [],
                    "search_text": normalize_text(sname)[:2000],
                    "created_at": now,
                    "updated_at": now,
                }
            if bid and bid not in (doc.get("book_ids") or []):
                doc.setdefault("book_ids", []).append(bid)
            series_by_id[sid] = doc
        else:
            if bid and bid not in (doc.get("book_ids") or []):
                doc.setdefault("book_ids", []).append(bid)

    for sid, doc in series_by_id.items():
        await _upsert(db.series, doc)

    now = _utcnow()
    for book_id, sid in book_series_updates:
        await db.books.update_one(
            {"_id": book_id},
            {"$set": {"series_id": sid, "updated_at": now}},
        )

    if series_by_id:
        await publish_series(list(series_by_id.values()))


async def resolve_and_ingest_authors(
    db: Any,
    books: list[dict[str, Any]],
    lang: str | None = None,
) -> None:
    """Resolve newly discovered authors externally and ingest their books.

    For every author on the ingested books that lacks external resolution
    (no bio / Wikipedia / OpenLibrary key), resolve via Wikipedia + OpenLibrary,
    fetch the author's other books from external sources, upsert everything,
    and write strict two-way links (book.author_ids <-> author.book_ids).
    Publishes events so the discovery service embeds both books and authors.
    """
    author_names: set[str] = set()
    for book in books:
        for name in (book.get("authors") or []):
            if name:
                author_names.add(name)

    if not author_names:
        return

    lang = lang or detect_language(" ".join(author_names))

    all_new_books: list[dict[str, Any]] = []

    for name in author_names:
        norm = normalize_text(name)
        aid = make_record_id("author", norm)
        existing = await db.authors.find_one({"_id": aid})
        if existing and (
            existing.get("wikipedia_url")
            or existing.get("openlibrary_key")
        ) and len(existing.get("bio") or "") >= 80:
            continue  # Already fully resolved with a substantial bio

        resolved = await resolve_author_external(name, lang)
        author_doc = _normalize_author(resolved, name)

        # Skip actors/celebrities — only keep actual book authors/writers.
        if is_actor(author_doc.get("bio"), author_doc.get("language", "en")):
            continue

        raw_books = await fetch_author_books(name, 20)
        author_book_docs = merge_books(raw_books, 20, name)
        author_book_ids: list[str] = []
        for book in author_book_docs:
            await _upsert(db.books, book)
            if book["_id"] not in author_book_ids:
                author_book_ids.append(book["_id"])
        all_new_books.extend(author_book_docs)

        # Skip people with no books (actors, celebrities, subjects) —
        # only keep actual book authors with a strict book connection.
        if not author_book_ids:
            continue

        # Strict two-way links for the author's newly fetched books
        await upsert_authors_from_books(db, author_book_docs)
        await upsert_series_from_books(db, author_book_docs)

        author_doc["book_ids"] = author_book_ids
        await _upsert(db.authors, author_doc)

        await publish_authors([author_doc])
        if author_book_docs:
            await publish_books(author_book_docs)

    if all_new_books:
        # Ensure original books link to any newly resolved authors
        await upsert_authors_from_books(db, books)
        await upsert_series_from_books(db, books)


async def search_authors(
    db: Any,
    query: str,
    limit: int,
    language: str | None = None,
) -> dict[str, Any]:
    cursor = (
        db.authors.find(_mongo_text_query(query, language))
        .sort("updated_at", -1)
        .limit(limit)
    )
    items = [_serialize(doc) async for doc in cursor]
    lang = language or detect_language(query)

    raw_docs = await fetch_openlibrary_author(query, limit)
    fetched = len(raw_docs)
    fetched_books = 0
    checked = 0
    stored = 0
    stored_docs: list[dict[str, Any]] = []
    book_docs_by_id: dict[str, dict[str, Any]] = {}

    candidates: list[str] = [
        str(doc.get("name") or "").strip()
        for doc in raw_docs
        if isinstance(doc, dict) and doc.get("name")
    ]
    if not candidates:
        wiki_pages = await search_wikipedia(query, lang, min(limit, 5))
        fetched += len(wiki_pages)
        candidates = [str(page.get("title") or "").strip() for page in wiki_pages]

    by_id = {item.get("id"): item for item in items}
    for name in candidates:
        if checked >= min(limit, 5) or not name:
            continue
        checked += 1
        resolved = await resolve_author_external(name, lang)
        author_doc = _normalize_author(resolved, name)

        # Skip actors/celebrities — only keep actual book authors/writers.
        if is_actor(author_doc.get("bio"), author_doc.get("language", "en")):
            continue

        # Author search also ingests the author's books, like /authors/resolve.
        raw_books = await fetch_author_books(name, 20)
        fetched_books += len(raw_books)
        author_book_ids: list[str] = []
        for book in merge_books(raw_books, 20, name):
            book_id = book["_id"]
            book_docs_by_id[book_id] = book
            if book_id not in author_book_ids:
                author_book_ids.append(book_id)

        # Skip people with no books (actors, celebrities, subjects) —
        # only keep actual book authors with a strict book connection.
        if not author_book_ids:
            continue

        author_doc["book_ids"] = author_book_ids

        await _upsert(db.authors, author_doc)
        stored_docs.append(author_doc)
        serialized = _serialize(author_doc)
        if author_doc["_id"] not in by_id:
            stored += 1
            items.append(serialized)
            by_id[author_doc["_id"]] = serialized
        else:
            by_id[author_doc["_id"]] = serialized

    book_docs = list(book_docs_by_id.values())
    for book in book_docs:
        await _upsert(db.books, book)
    # Write strict two-way links: author_ids on books and series_id on books.
    await upsert_authors_from_books(db, book_docs)
    await upsert_series_from_books(db, book_docs)
    if book_docs:
        await publish_books(book_docs)
    await publish_authors(stored_docs)

    items = [by_id.get(item.get("id"), item) for item in items]
    return {
        "query": query,
        "total": len(items),
        "fetched": fetched,
        "stored": stored,
        "fetched_books": fetched_books,
        "stored_books": len(book_docs),
        "items": items[:limit],
    }


async def resolve_author(db: Any, name: str) -> dict[str, Any]:
    resolved = await resolve_author_external(name)
    author_doc = _normalize_author(resolved, name)

    # Skip actors/celebrities — only keep actual book authors/writers.
    if is_actor(author_doc.get("bio"), author_doc.get("language", "en")):
        return {
            "name": name,
            "fetched": 0,
            "author": author_doc,
            "books": [],
            "skipped": "actor_or_celebrity",
        }

    raw_books = await fetch_author_books(name, 20)
    book_docs = merge_books(raw_books, 20, name)
    book_ids: list[str] = []
    for book in book_docs:
        await _upsert(db.books, book)
        if book["_id"] not in book_ids:
            book_ids.append(book["_id"])

    # Write strict two-way links: author_ids on books and series_id on books.
    await upsert_authors_from_books(db, book_docs)
    await upsert_series_from_books(db, book_docs)

    # Only create an author record if the person actually has books.
    # Actors, celebrities, and subjects (people who are written about but
    # don't write books) are not stored as authors.
    if book_ids:
        author_doc["book_ids"] = book_ids
        await _upsert(db.authors, author_doc)
        await publish_authors([author_doc])
    if book_docs:
        await publish_books(book_docs)
    stored = await db.authors.find_one({"_id": author_doc["_id"]})
    return {
        "name": name,
        "fetched": len(raw_books),
        "author": _serialize(stored or author_doc),
        "books": [_serialize(book) for book in book_docs],
    }


async def list_authors(
    db: Any,
    limit: int,
    skip: int = 0,
    language: str | None = None,
    book_id: str | None = None,
) -> dict[str, Any]:
    mongo_query: dict[str, Any] = {}
    if language:
        mongo_query["language"] = language
    if book_id:
        mongo_query["book_ids"] = str(book_id)
    total = await db.authors.count_documents(mongo_query)
    cursor = (
        db.authors.find(mongo_query)
        .sort("updated_at", -1)
        .skip(skip)
        .limit(limit)
    )
    return {
        "total": total,
        "skip": skip,
        "limit": limit,
        "items": [_serialize(doc) async for doc in cursor],
    }


async def get_author(db: Any, author_id: str) -> dict[str, Any] | None:
    value = str(author_id or "").strip()
    if not value:
        return None
    doc = await _find_by_id(db.authors, value)
    if not doc:
        tail = value.rsplit("-", 1)[-1]
        if tail:
            doc = await db.authors.find_one({"_id": {"$regex": f"{re.escape(tail)}$"}})
            if doc and _slug_for(_serialize(dict(doc))) != value:
                doc = None
    return _serialize(doc) if doc else None


def _normalize_series(
    name: str,
    language: str,
    books: list[dict[str, Any]],
    wikipedia: dict[str, Any] | None = None,
) -> dict[str, Any]:
    clean_name = clean_html(name).strip()
    normalized_name = normalize_text(clean_name)
    wiki_url = _https((wikipedia or {}).get("url"))
    description = clean_html((wikipedia or {}).get("description"))

    sources: list[dict[str, Any]] = []
    seen_sources: set[tuple[str | None, str | None]] = set()
    if wikipedia:
        ref = _source_ref(
            "wikipedia",
            wikipedia.get("_external_id"),
            wikipedia.get("url"),
        )
        sources.append(ref)
        seen_sources.add((ref["source"], ref["external_id"]))
    for book in books[:10]:
        for ref in book.get("sources") or []:
            key = (ref.get("source"), ref.get("external_id"))
            if key not in seen_sources:
                sources.append(ref)
                seen_sources.add(key)

    cover_url = next(
        (book.get("cover_url") for book in books if book.get("cover_url")),
        None,
    )
    book_ids = list(dict.fromkeys(book["_id"] for book in books))
    search_parts = [clean_name, description, *(book.get("title", "") for book in books[:10])]
    now = _utcnow()

    return {
        "_id": make_record_id("series", normalized_name),
        "name": clean_name,
        "normalized_name": normalized_name,
        "language": language,
        "description": description or None,
        "wikipedia_url": wiki_url,
        "cover_url": cover_url,
        "sources": sources,
        "book_ids": book_ids,
        "search_text": normalize_text(" ".join(search_parts))[:2000],
        "created_at": now,
        "updated_at": now,
    }


async def ingest_series(db: Any, name: str, limit: int) -> dict[str, Any]:
    lang = detect_language(name)
    raw_items = await fetch_all_sources(name, limit, lang)
    books = merge_books(raw_items, limit, name)

    needle = normalize_text(name)
    matched: list[dict[str, Any]] = []
    for book in books:
        series_name = normalize_text((book.get("series") or {}).get("name", ""))
        title_norm = book.get("normalized_title", "")
        if (
            (needle and needle in title_norm)
            or (series_name and needle in series_name)
            or (series_name and series_name in needle)
        ):
            matched.append(book)
    if not matched:
        matched = books

    wikipedia = await fetch_wikipedia_summary(name, lang)
    series_doc = _normalize_series(name, lang, matched, wikipedia)

    for book in matched:
        await _upsert(db.books, book)
    # Strict two-way links: author_ids and series_id on books
    await upsert_authors_from_books(db, matched)
    await upsert_series_from_books(db, matched)
    await _upsert(db.series, series_doc)
    await publish_books(matched)
    await publish_series([series_doc])

    return {
        "name": name,
        "fetched": len(raw_items),
        "stored": len(matched),
        "series": _serialize(series_doc),
        "books": [_serialize(book) for book in matched],
    }


async def search_series(
    db: Any,
    query: str,
    limit: int,
    language: str | None = None,
) -> dict[str, Any]:
    cursor = (
        db.series.find(_mongo_text_query(query, language))
        .sort("updated_at", -1)
        .limit(limit)
    )
    items = [_serialize(doc) async for doc in cursor]
    # Note: series ingest is NOT triggered automatically here to avoid
    # unbounded data ingestion on search. Use POST /series/ingest explicitly.
    return {"query": query, "total": len(items), "items": items[:limit]}


async def list_series(
    db: Any,
    limit: int,
    skip: int = 0,
    language: str | None = None,
    book_id: str | None = None,
) -> dict[str, Any]:
    mongo_query: dict[str, Any] = {}
    if language:
        mongo_query["language"] = language
    if book_id:
        mongo_query["book_ids"] = str(book_id)
    total = await db.series.count_documents(mongo_query)
    cursor = (
        db.series.find(mongo_query)
        .sort("updated_at", -1)
        .skip(skip)
        .limit(limit)
    )
    return {
        "total": total,
        "skip": skip,
        "limit": limit,
        "items": [_serialize(doc) async for doc in cursor],
    }


async def get_series(db: Any, series_id: str) -> dict[str, Any] | None:
    value = str(series_id or "").strip()
    if not value:
        return None
    doc = await _find_by_id(db.series, value)
    if not doc:
        tail = value.rsplit("-", 1)[-1]
        if tail:
            doc = await db.series.find_one({"_id": {"$regex": f"{re.escape(tail)}$"}})
            if doc and _slug_for(_serialize(dict(doc))) != value:
                doc = None
    return _serialize(doc) if doc else None


async def get_book_by_isbn(db: Any, isbn: str) -> dict[str, Any] | None:
    """Find one book by ISBN13 or ISBN10 (used by the gRPC book boundary)."""
    value = str(isbn or "").strip()
    if not value:
        return None
    doc = await db.books.find_one({"$or": [{"isbn13": value}, {"isbn10": value}]})
    return _serialize(doc) if doc else None


async def get_books_by_ids(
    db: Any,
    book_ids: list[str],
    limit: int = 100,
) -> list[dict[str, Any]]:
    """Return books for a list of stable ids, preserving request order."""
    ids = [str(book_id) for book_id in book_ids if str(book_id).strip()][:limit]
    if not ids:
        return []
    docs = await db.books.find({"_id": {"$in": ids}}).to_list(length=len(ids))
    by_id = {str(doc["_id"]): _serialize(doc) for doc in docs}
    return [by_id[book_id] for book_id in ids if book_id in by_id]


async def get_books_by_author(
    db: Any,
    author_name: str,
    limit: int = 100,
) -> list[dict[str, Any]]:
    """Return all books credited to one author name."""
    name = str(author_name or "").strip()
    if not name:
        return []
    cursor = db.books.find({"authors": name}).limit(limit)
    return [_serialize(doc) async for doc in cursor]


async def sitemap_books(
    db: Any,
    limit: int,
    skip: int = 0,
    language: str | None = None,
) -> dict[str, Any]:
    """Paginated lightweight book list for Next.js sitemap/SSG."""
    mongo_query: dict[str, Any] = {}
    if language:
        mongo_query["language"] = language
    total = await db.books.count_documents(mongo_query)
    cursor = (
        db.books.find(
            mongo_query,
            {
                "_id": 1,
                "title": 1,
                "language": 1,
                "isbn13": 1,
                "isbn10": 1,
                "cover_url": 1,
                "updated_at": 1,
            },
        )
        .sort("updated_at", -1)
        .skip(skip)
        .limit(limit)
    )
    return {
        "total": total,
        "skip": skip,
        "limit": limit,
        "items": [_serialize(doc) async for doc in cursor],
    }


async def sitemap_authors(
    db: Any,
    limit: int,
    skip: int = 0,
    language: str | None = None,
) -> dict[str, Any]:
    """Paginated lightweight author list for Next.js sitemap/SSG."""
    mongo_query: dict[str, Any] = {}
    if language:
        mongo_query["language"] = language
    total = await db.authors.count_documents(mongo_query)
    cursor = (
        db.authors.find(
            mongo_query,
            {"_id": 1, "name": 1, "language": 1, "updated_at": 1},
        )
        .sort("updated_at", -1)
        .skip(skip)
        .limit(limit)
    )
    return {
        "total": total,
        "skip": skip,
        "limit": limit,
        "items": [_serialize(doc) async for doc in cursor],
    }


async def sitemap_series(
    db: Any,
    limit: int,
    skip: int = 0,
    language: str | None = None,
) -> dict[str, Any]:
    """Paginated lightweight series list for Next.js sitemap/SSG."""
    mongo_query: dict[str, Any] = {}
    if language:
        mongo_query["language"] = language
    total = await db.series.count_documents(mongo_query)
    cursor = (
        db.series.find(
            mongo_query,
            {"_id": 1, "name": 1, "language": 1, "updated_at": 1},
        )
        .sort("updated_at", -1)
        .skip(skip)
        .limit(limit)
    )
    return {
        "total": total,
        "skip": skip,
        "limit": limit,
        "items": [_serialize(doc) async for doc in cursor],
    }


async def search_all(db: Any, query: str, limit: int) -> dict[str, Any]:
    """One request that searches books, authors and series together."""
    per_source = max(1, min(limit, 5))
    books, authors, series = await asyncio.gather(
        search_books(db, query, per_source),
        search_authors(db, query, per_source),
        search_series(db, query, per_source),
    )
    return {"query": query, "books": books, "authors": authors, "series": series}


__all__ = [
    "get_author",
    "get_book",
    "get_book_by_isbn",
    "get_books_by_author",
    "get_books_by_ids",
    "get_series",
    "ingest_books",
    "ingest_series",
    "list_authors",
    "list_books",
    "list_series",
    "merge_books",
    "resolve_author",
    "search_all",
    "search_authors",
    "search_books",
    "search_series",
    "sitemap_authors",
    "sitemap_books",
    "sitemap_series",
]
