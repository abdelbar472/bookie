"""Unit tests for catalogue.helpers - no database required."""

import pytest

from catalogue.helpers import (
    is_arabic,
    detect_language,
    normalize_text,
    normalize_arabic,
    clean_html,
    make_slug,
    make_record_id,
    extract_series,
    as_list,
    safe_year,
)


class TestIsArabic:
    def test_english_text_returns_false(self):
        assert is_arabic("Hello World") is False

    def test_arabic_text_returns_true(self):
        assert is_arabic("السلام عليكم") is True

    def test_empty_string_returns_false(self):
        assert is_arabic("") is False

    def test_none_returns_false(self):
        assert is_arabic(None) is False


class TestDetectLanguage:
    def test_english_returns_en(self):
        assert detect_language("Hello World") == "en"

    def test_arabic_returns_ar(self):
        assert detect_language("السلام عليكم") == "ar"


class TestNormalizeText:
    def test_lowercases(self):
        assert normalize_text("HELLO") == "hello"

    def test_strips_punctuation(self):
        assert normalize_text("Hello, World!") == "hello world"

    def test_arabic_normalization(self):
        result = normalize_text("السلام عليكم")
        assert "السلام" in result or "عليكم" in result


class TestMakeSlug:
    def test_creates_slug_from_title(self):
        assert make_slug("Harry Potter") == "harry-potter"

    def test_handles_empty(self):
        assert make_slug("") == "item"

    def test_limits_length(self):
        slug = make_slug("A" * 100)
        assert len(slug) <= 80


class TestMakeRecordId:
    def test_is_deterministic(self):
        id1 = make_record_id("book", "Title", "Author")
        id2 = make_record_id("book", "Title", "Author")
        assert id1 == id2

    def test_is_stable_across_calls(self):
        id1 = make_record_id("book", "Harry Potter", "J.K. Rowling")
        id2 = make_record_id("book", "harry potter", "j.k. rowling")
        assert id1 == id2  # normalized


class TestCleanHtml:
    def test_strips_tags(self):
        assert clean_html("<p>Hello</p>") == "Hello"

    def test_unescapes_entities(self):
        assert clean_html("&amp;") == "&"


class TestExtractSeries:
    def test_detects_series_pattern(self):
        result = extract_series("Harry Potter #1")
        assert result is not None
        assert result["name"] == "Harry Potter"
        assert result["volume"] == "1"

    def test_returns_none_for_non_series(self):
        assert extract_series("Just a Title") is None


class TestAsList:
    def test_converts_scalar(self):
        assert as_list("hello") == ["hello"]

    def test_converts_none(self):
        assert as_list(None) == []

    def test_converts_list(self):
        assert as_list(["a", "b"]) == ["a", "b"]


class TestSafeYear:
    def test_extracts_year(self):
        assert safe_year("2024-01-01") == 2024

    def test_returns_none_for_no_year(self):
        assert safe_year("no year here") is None

    def test_returns_none_for_none(self):
        assert safe_year(None) is None
