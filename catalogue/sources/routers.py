"""Endpoints that call one external API at a time.

These do not require MongoDB, so they are useful for diagnosing a source
independently of storage/search.
"""

from fastapi import APIRouter, Query

from ..config import settings
from ..external import (
    fetch_all_sources,
    fetch_google_books,
    fetch_internet_archive,
    fetch_openlibrary,
    resolve_author,
    search_wikipedia,
)
from ..helpers import detect_language
from ..schemas import SourceTestResponse

router = APIRouter(prefix="/sources", tags=["catalogue-sources"])


def _result(source: str, query: str, items: list[dict], language: str | None = None) -> dict:
    return {
        "source": source,
        "query": query,
        "language": language,
        "count": len(items),
        "items": items,
    }


@router.get("/google-books", response_model=SourceTestResponse)
async def test_google_books(
    q: str = Query(..., min_length=1),
    limit: int = Query(5, ge=1, le=settings.MAX_SEARCH_LIMIT),
):
    items = await fetch_google_books(q, limit)
    return _result("google_books", q, items)


@router.get("/openlibrary", response_model=SourceTestResponse)
async def test_openlibrary(
    q: str = Query(..., min_length=1),
    limit: int = Query(5, ge=1, le=settings.MAX_SEARCH_LIMIT),
):
    items = await fetch_openlibrary(q, limit)
    return _result("openlibrary", q, items)


@router.get("/internet-archive", response_model=SourceTestResponse)
async def test_internet_archive(
    q: str = Query(..., min_length=1),
    limit: int = Query(5, ge=1, le=settings.MAX_SEARCH_LIMIT),
):
    items = await fetch_internet_archive(q, limit)
    return _result("internet_archive", q, items)


@router.get("/wikipedia", response_model=SourceTestResponse)
async def test_wikipedia(
    q: str = Query(..., min_length=1),
    limit: int = Query(5, ge=1, le=settings.MAX_SEARCH_LIMIT),
    lang: str | None = Query(None, description="ar/en; auto-detected when omitted"),
):
    language = (lang or detect_language(q)).lower()
    items = await search_wikipedia(q, language, limit)
    return _result("wikipedia", q, items, language)


@router.get("/resolve-author", response_model=SourceTestResponse)
async def test_resolve_author(
    name: str = Query(..., min_length=1),
    lang: str | None = Query(None, description="ar/en; auto-detected when omitted"),
):
    resolved = await resolve_author(name, lang)
    items = [resolved] if resolved else []
    return _result("wikipedia+openlibrary", name, items, resolved.get("language"))


@router.get("/all", response_model=SourceTestResponse)
async def test_all_sources(
    q: str = Query(..., min_length=1),
    limit: int = Query(5, ge=1, le=settings.MAX_SEARCH_LIMIT),
):
    items = await fetch_all_sources(q, limit)
    return _result("all", q, items, detect_language(q))
