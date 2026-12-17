"""Async clients for Google Books, OpenLibrary, Internet Archive and Wikipedia.

Kept as ``external.py`` to preserve the original module name. Every fetcher
returns raw API items tagged with ``_source`` and ``_external_id`` so the
services layer can merge them into one catalogue record.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any
from urllib.parse import quote

import httpx

from .circuit_breaker import (
    google_books_breaker,
    openlibrary_breaker,
    internet_archive_breaker,
    wikipedia_breaker,
    CircuitBreakerOpenError,
)
from .config import settings
from .helpers import as_list, clean_html, detect_language

logger = logging.getLogger(__name__)

_session: httpx.AsyncClient | None = None
_session_lock = asyncio.Lock()


async def _get_session() -> httpx.AsyncClient:
    global _session
    if _session is None or _session.is_closed:
        async with _session_lock:
            if _session is None or _session.is_closed:
                _session = httpx.AsyncClient(
                    timeout=httpx.Timeout(settings.EXTERNAL_REQUEST_TIMEOUT),
                    verify=settings.HTTP_VERIFY_SSL,
                    headers={"User-Agent": settings.WIKIPEDIA_USER_AGENT},
                )
    return _session


async def close_http_client() -> None:
    """Close the shared HTTP client on application shutdown."""
    global _session
    if _session is not None and not _session.is_closed:
        await _session.aclose()
    _session = None


def _breaker_for(source: str):
    """Return the circuit breaker for a given source name."""
    mapping = {
        "google_books": google_books_breaker,
        "google_books (keyless)": google_books_breaker,
        "openlibrary": openlibrary_breaker,
        "openlibrary_author": openlibrary_breaker,
        "openlibrary author books": openlibrary_breaker,
        "internet_archive": internet_archive_breaker,
        "wikipedia": wikipedia_breaker,
    }
    for key, breaker in mapping.items():
        if source.startswith(key):
            return breaker
    return None


async def _fetch_json(
    url: str,
    params: dict[str, Any] | None,
    *,
    source: str,
) -> tuple[dict[str, Any] | None, int]:
    """Return ``(payload, status_code)`` so callers can retry on 400."""
    breaker = _breaker_for(source)
    if breaker is not None:
        try:
            return await breaker.call_async(_fetch_json_unprotected, url, params, source)
        except CircuitBreakerOpenError:
            logger.warning("%s circuit breaker is open, skipping request", source)
            return None, 0
    return await _fetch_json_unprotected(url, params, source)


async def _fetch_json_unprotected(
    url: str,
    params: dict[str, Any] | None,
    source: str,
) -> tuple[dict[str, Any] | None, int]:
    """Return ``(payload, status_code)`` so callers can retry on 400."""
    try:
        client = await _get_session()
        response = await client.get(url, params=params)
        if response.status_code != 200:
            body = response.text
            logger.warning(
                "%s returned HTTP %s: %s", source, response.status_code, body[:200]
            )
            return None, response.status_code
        return response.json(), response.status_code
    except Exception as exc:  # network errors should never kill a search
        logger.warning("%s error: %s", source, exc)
        return None, 0


async def _get_json(
    url: str,
    params: dict[str, Any] | None,
    *,
    source: str,
) -> dict[str, Any] | None:
    data, _ = await _fetch_json(url, params, source=source)
    return data


def _tag(items: list[dict[str, Any]], source: str, id_key: str | None = None) -> list[dict[str, Any]]:
    for item in items:
        item["_source"] = source
        item["_external_id"] = str(item.get(id_key) or "") if id_key else ""
    return items


async def fetch_openlibrary(query: str, limit: int = 15) -> list[dict[str, Any]]:
    params = {
        "q": query,
        "limit": limit,
        "fields": (
            "key,title,author_name,first_publish_year,isbn,cover_i,"
            "language,subject,description"
        ),
    }
    data = await _get_json(
        "https://openlibrary.org/search.json", params, source="OpenLibrary"
    )
    docs = data.get("docs", []) if data else []
    return _tag([doc for doc in docs if isinstance(doc, dict)], "openlibrary", "key")


async def fetch_google_books(query: str, max_results: int = 15) -> list[dict[str, Any]]:
    params: dict[str, Any] = {
        "q": query,
        "maxResults": max_results,
        "printType": "books",
    }
    if settings.GOOGLE_BOOKS_API_KEY:
        params["key"] = settings.GOOGLE_BOOKS_API_KEY

    url = "https://www.googleapis.com/books/v1/volumes"
    data, status = await _fetch_json(url, params, source="Google Books")

    # The Google Books API still allows anonymous requests. If a configured
    # key is rejected, retry once without it instead of losing the source.
    if status == 400 and settings.GOOGLE_BOOKS_API_KEY:
        params.pop("key", None)
        logger.warning("Google Books API key was rejected; retrying without a key")
        data, _ = await _fetch_json(url, params, source="Google Books (keyless)")

    items = data.get("items", []) if data else []
    return _tag(
        [item for item in items if isinstance(item, dict)],
        "google_books",
        "id",
    )


async def fetch_internet_archive(query: str, limit: int = 8) -> list[dict[str, Any]]:
    search_query = f"({query}) AND mediatype:texts" if query else "mediatype:texts"
    params = {
        "q": search_query,
        "fl[]": "identifier,title,creator,description,year,date,language,subject",
        "rows": max(1, limit),
        "output": "json",
        "page": 1,
    }
    data = await _get_json(
        "https://archive.org/advancedsearch.php",
        params,
        source="Internet Archive",
    )
    docs = (data or {}).get("response", {}).get("docs", [])
    return _tag(
        [doc for doc in docs if isinstance(doc, dict)],
        "internet_archive",
        "identifier",
    )


async def search_wikipedia(
    query: str,
    lang: str | None = None,
    limit: int = 5,
) -> list[dict[str, Any]]:
    """Search Wikipedia and return lightweight page records.

    Arabic queries automatically use ``ar.wikipedia.org``.
    """
    lang = lang or detect_language(query)
    params = {
        "action": "query",
        "list": "search",
        "srsearch": query,
        "format": "json",
        "srlimit": max(1, min(limit, 10)),
    }
    data = await _get_json(
        f"https://{lang}.wikipedia.org/w/api.php",
        params,
        source=f"Wikipedia:{lang}",
    )
    results: list[dict[str, Any]] = []
    for page in (data or {}).get("query", {}).get("search", []):
        title = page.get("title", "")
        if not title:
            continue
        page_url = f"https://{lang}.wikipedia.org/wiki/{quote(title.replace(' ', '_'))}"
        results.append(
            {
                "_source": "wikipedia",
                "_external_id": str(page.get("pageid") or ""),
                "title": title,
                "description": clean_html(page.get("snippet")),
                "url": page_url,
                "language": lang,
            }
        )
    return results


async def fetch_wikipedia_summary(
    title: str,
    lang: str | None = None,
) -> dict[str, Any] | None:
    """Fetch one Wikipedia summary (used for authors and series)."""
    if not title:
        return None
    lang = lang or detect_language(title)
    encoded = quote(str(title).replace(" ", "_"), safe="")
    data = await _get_json(
        f"https://{lang}.wikipedia.org/api/rest_v1/page/summary/{encoded}",
        None,
        source=f"Wikipedia summary:{lang}",
    )
    if not data or data.get("type") == "disambiguation":
        return None
    page_title = data.get("title") or str(title)
    page_url = (
        (data.get("content_urls") or {})
        .get("desktop", {})
        .get("page")
        or f"https://{lang}.wikipedia.org/wiki/{encoded}"
    )
    return {
        "_source": "wikipedia",
        "_external_id": str(data.get("pageid") or data.get("wikibase_item") or ""),
        "title": page_title,
        "description": clean_html(data.get("extract")),
        "url": page_url,
        "thumbnail_url": (data.get("thumbnail") or {}).get("source"),
        "language": lang,
    }


async def fetch_all_sources(
    query: str,
    max_results: int = 15,
    lang: str | None = None,
) -> list[dict[str, Any]]:
    """Fetch books/authors/series data from all sources in parallel."""
    lang = lang or detect_language(query)
    wiki_limit = max(1, min(5, max_results // 3))
    tasks = (
        fetch_openlibrary(query, max_results),
        fetch_google_books(query, max_results),
        fetch_internet_archive(query, max(1, max_results // 2)),
        search_wikipedia(query, lang, wiki_limit),
    )
    results = await asyncio.gather(*tasks, return_exceptions=True)

    all_items: list[dict[str, Any]] = []
    for source_result in results:
        if isinstance(source_result, list):
            all_items.extend(source_result)
        elif isinstance(source_result, Exception):
            logger.warning("Source task failed: %s", source_result)

    logger.info("Fetched %d raw items for %r", len(all_items), query)
    return all_items


async def fetch_openlibrary_author(
    author_name: str,
    limit: int = 5,
) -> list[dict[str, Any]]:
    data = await _get_json(
        "https://openlibrary.org/search/authors.json",
        {"q": author_name, "limit": max(1, limit)},
        source="OpenLibrary authors",
    )
    docs = data.get("docs", []) if data else []
    return _tag(
        [doc for doc in docs if isinstance(doc, dict)],
        "openlibrary_author",
        "key",
    )


async def fetch_author_books(
    author_name: str,
    limit: int = 50,
) -> list[dict[str, Any]]:
    """Fetch an author's books from OpenLibrary and Google Books."""
    clean_name = str(author_name).replace('"', " ").strip()
    google_query = f'inauthor:"{clean_name}"' if clean_name else ""
    tasks = (
        _fetch_openlibrary_by_author(clean_name, limit),
        fetch_google_books(google_query, min(limit, 40)) if google_query else _empty_list(),
    )
    results = await asyncio.gather(*tasks, return_exceptions=True)
    items: list[dict[str, Any]] = []
    for result in results:
        if isinstance(result, list):
            items.extend(result)
        elif isinstance(result, Exception):
            logger.warning("Author books task failed: %s", result)
    return items


async def _empty_list() -> list[dict[str, Any]]:
    return []


async def _fetch_openlibrary_by_author(
    author_name: str,
    limit: int,
) -> list[dict[str, Any]]:
    data = await _get_json(
        "https://openlibrary.org/search.json",
        {"author": author_name, "limit": max(1, limit)},
        source="OpenLibrary author books",
    )
    docs = data.get("docs", []) if data else []
    return _tag(
        [doc for doc in docs if isinstance(doc, dict)],
        "openlibrary",
        "key",
    )


async def resolve_author(
    author_name: str,
    lang: str | None = None,
) -> dict[str, Any]:
    """Resolve an author through Wikipedia and OpenLibrary.

    Tries the detected language first (e.g. Arabic). If the Wikipedia bio is
    missing or too short, falls back to English Wikipedia so the author
    biography is never empty when an English page exists.
    """
    if not author_name:
        return {}
    lang = lang or detect_language(author_name)

    def _bio_len(wiki: dict[str, Any] | None) -> int:
        if not wiki:
            return 0
        return len(clean_html(wiki.get("description") or ""))

    # Try the detected language first.
    summary, author_docs = await asyncio.gather(
        fetch_wikipedia_summary(author_name, lang),
        fetch_openlibrary_author(author_name, 5),
        return_exceptions=True,
    )

    wikipedia = summary if isinstance(summary, dict) else None

    # Fall back to English Wikipedia when the local-language bio is thin.
    if _bio_len(wikipedia) < 80 and lang != "en":
        wiki_en, author_docs_en = await asyncio.gather(
            fetch_wikipedia_summary(author_name, "en"),
            fetch_openlibrary_author(author_name, 5),
            return_exceptions=True,
        )
        wiki_en = wiki_en if isinstance(wiki_en, dict) else None
        if _bio_len(wiki_en) > _bio_len(wikipedia):
            wikipedia = wiki_en
            lang = "en"  # record the language whose bio we actually used

    docs = [doc for doc in author_docs if isinstance(doc, dict)] if isinstance(author_docs, list) else []
    best = docs[0] if docs else {}

    ol_key = str(best.get("key") or "")
    ol_bio = best.get("bio")
    if isinstance(ol_bio, dict):
        ol_bio = ol_bio.get("value", "")

    sources: list[dict[str, Any]] = []
    if wikipedia:
        sources.append(
            {
                "source": "wikipedia",
                "external_id": wikipedia.get("_external_id", ""),
                "url": wikipedia.get("url"),
            }
        )
    if ol_key:
        sources.append(
            {
                "source": "openlibrary",
                "external_id": ol_key,
                "url": f"https://openlibrary.org{ol_key}",
            }
        )

    return {
        "name": str(author_name).strip(),
        "language": lang,
        "bio": clean_html(wikipedia.get("description") if wikipedia else ol_bio),
        "wikipedia_url": wikipedia.get("url") if wikipedia else None,
        "wikipedia_title": wikipedia.get("title") if wikipedia else None,
        "openlibrary_key": ol_key or None,
        "openlibrary_url": f"https://openlibrary.org{ol_key}" if ol_key else None,
        "alternate_names": as_list(best.get("alternate_names"))[:10],
        "birth_date": best.get("birth_date"),
        "death_date": best.get("death_date"),
        "sources": sources,
    }


__all__ = [
    "close_http_client",
    "fetch_all_sources",
    "fetch_author_books",
    "fetch_google_books",
    "fetch_internet_archive",
    "fetch_openlibrary",
    "fetch_openlibrary_author",
    "fetch_wikipedia_summary",
    "resolve_author",
    "search_wikipedia",
]
