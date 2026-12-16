"""Unit tests for discovery.vector pure functions - no database required."""

import pytest

from discovery.vector import point_id, text_for_book


class TestPointId:
    def test_is_deterministic(self):
        id1 = point_id("book", "abc123")
        id2 = point_id("book", "abc123")
        assert id1 == id2

    def test_is_uuid_format(self):
        import uuid

        id_str = point_id("book", "abc123")
        assert uuid.UUID(id_str)  # raises if not valid UUID

    def test_different_prefixes_different_ids(self):
        id1 = point_id("book", "abc123")
        id2 = point_id("user", "abc123")
        assert id1 != id2


class TestTextForBook:
    def test_basic_book(self):
        doc = {
            "title": "Harry Potter",
            "authors": ["J.K. Rowling"],
            "series": {"name": "Harry Potter Series"},
            "description": "A wizard boy.",
            "subjects": ["Fantasy", "Fiction"],
        }
        text = text_for_book(doc)
        assert "Harry Potter" in text
        assert "J.K. Rowling" in text
        assert "Harry Potter Series" in text
        assert "A wizard boy." in text
        assert "Fantasy" in text
        assert "Fiction" in text

    def test_empty_book(self):
        doc = {}
        text = text_for_book(doc)
        assert text == ""

    def test_missing_series(self):
        doc = {"title": "Test Book", "authors": ["Author"]}
        text = text_for_book(doc)
        assert "Test Book" in text
        assert "Author" in text

    def test_missing_subjects(self):
        doc = {"title": "Test Book"}
        text = text_for_book(doc)
        assert text == "Test Book"
