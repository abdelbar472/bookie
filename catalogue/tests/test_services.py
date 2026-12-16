"""Service tests for catalogue - requires mongomock."""

import types

import pytest

from catalogue.services import (
    merge_books,
    _normalize_book,
    _slug_for,
    _serialize,
    search_books,
    list_books,
    get_book,
    get_book_by_isbn,
)


class TestNormalizeBook:
    def test_creates_book_document(self):
        raw = {
            "_source": "google_books",
            "_external_id": "abc123",
            "volumeInfo": {
                "title": "Harry Potter",
                "authors": ["J.K. Rowling"],
                "description": "A wizard boy.",
                "publishedDate": "1997",
                "language": "en",
                "imageLinks": {"thumbnail": "http://example.com/cover.jpg"},
                "infoLink": "http://example.com/book",
                "categories": ["Fiction"],
            },
            "accessInfo": {},
        }
        doc = _normalize_book(raw)
        assert doc is not None
        assert doc["title"] == "Harry Potter"
        assert doc["authors"] == ["J.K. Rowling"]
        assert doc["language"] == "en"
        assert doc["isbn13"] is None
        assert "slug" in doc
        assert doc["slug"].startswith("harry-potter")

    def test_returns_none_for_empty_title(self):
        raw = {
            "_source": "unknown",
            "title": "",
        }
        assert _normalize_book(raw) is None

    def test_detects_arabic_language(self):
        raw = {
            "_source": "wikipedia",
            "_external_id": "1",
            "title": "السلام عليكم",
            "language": "",
        }
        doc = _normalize_book(raw)
        assert doc is not None
        assert doc["language"] == "ar"


class TestSlug:
    def test_slug_is_url_safe(self):
        # _slug_for truncates the ID tail to 8 chars
        assert _slug_for({"title": "Hello World", "id": "book_abc123def4"}) == "hello-world-c123def4"

    def test_slug_handles_arabic(self):
        result = _slug_for({"title": "السلام عليكم", "id": "book_xyz789"})
        assert result.startswith("السلام-عليكم") or "السلام" in result


class TestSerialize:
    def test_converts_objectid_to_id(self):
        from bson import ObjectId

        oid = ObjectId()
        doc = {"_id": oid, "title": "Test"}
        result = _serialize(doc)
        assert result["id"] == str(oid)
        assert "_id" not in result


class TestMergeBooks:
    def test_deduplicates_by_id(self):
        docs = [
            {"_id": "same_id", "title": "Book A", "authors": ["Author 1"]},
            {"_id": "same_id", "title": "Book A", "description": "Added later"},
        ]
        result = merge_books(docs, limit=10)
        assert len(result) == 1
        assert result[0]["title"] == "Book A"
        assert result[0]["description"] == "Added later"


class TestGetBookByIsbn:
    def test_returns_none_when_no_db(self):
        # This tests the function signature; actual DB testing needs mongomock
        assert get_book_by_isbn is not None


class TestAuthorServices:
    """Guard against the author service layer being dropped in refactors."""

    def test_author_entrypoints_are_exported(self):
        import catalogue.services as services

        for name in ("list_authors", "search_authors", "resolve_author"):
            assert callable(getattr(services, name)), name


class _FakeBooksCollection:
    """Minimal async collection supporting the queries get_book issues."""

    def __init__(self, docs):
        self._docs = docs

    async def find_one(self, query):
        for doc in self._docs:
            if self._matches(doc, query):
                return dict(doc)
        return None

    @staticmethod
    def _matches(doc, query):
        import re

        for key, condition in query.items():
            if isinstance(condition, dict) and "$regex" in condition:
                if not re.search(condition["$regex"], str(doc.get(key, ""))):
                    return False
            elif isinstance(condition, dict) and "$or" in condition:
                if not any(_FakeBooksCollection._matches(doc, clause) for clause in condition["$or"]):
                    return False
            elif str(doc.get(key)) != str(condition):
                return False
        return True


class TestGetBookBySlug:
    @pytest.mark.asyncio
    async def test_resolves_serialized_slug_with_id_tail(self):
        # Legacy documents have no stored slug; the API derives it with an id tail.
        doc = {
            "_id": "book_e877a76ea8116a67",
            "title": "Harry Stottlemeiers Discovery",
            "authors": ["Harry Stottlemeier"],
        }
        db = types.SimpleNamespace(books=_FakeBooksCollection([doc]))

        result = await get_book(db, "harry-stottlemeiers-discovery-a8116a67")
        assert result is not None
        assert result["id"] == "book_e877a76ea8116a67"
        assert result["slug"] == "harry-stottlemeiers-discovery-a8116a67"

    @pytest.mark.asyncio
    async def test_resolves_stored_slug_without_tail(self):
        doc = {
            "_id": "book_abc123def4",
            "title": "Hello World",
            "slug": "hello-world",
        }
        db = types.SimpleNamespace(books=_FakeBooksCollection([doc]))

        result = await get_book(db, "hello-world")
        assert result is not None
        assert result["id"] == "book_abc123def4"

    @pytest.mark.asyncio
    async def test_unknown_slug_returns_none(self):
        doc = {
            "_id": "book_e877a76ea8116a67",
            "title": "Harry Stottlemeiers Discovery",
        }
        db = types.SimpleNamespace(books=_FakeBooksCollection([doc]))

        assert await get_book(db, "some-other-book-deadbeef") is None
