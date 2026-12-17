"""Text helpers for Arabic-aware catalogue search and stable MongoDB ids."""

from __future__ import annotations

import hashlib
import html
import re
import unicodedata
from typing import Any

_ARABIC_RANGES = (
    "\u0600-\u06ff",
    "\u0750-\u077f",
    "\u08a0-\u08ff",
    "\ufb50-\ufdff",
    "\ufe70-\ufeff",
)
_ARABIC_RE = re.compile("[" + "".join(_ARABIC_RANGES) + "]")

_ARABIC_DIACRITICS_RE = re.compile(
    "[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06dc"
    "\u06df-\u06e4\u06e7-\u06ed\ufe70-\ufefc]"
)
_TATWEEL_RE = re.compile("\u0640")
_ALEF_RE = re.compile("[آأإا]")
_TAG_RE = re.compile(r"<[^>]+>")
_SPACE_RE = re.compile(r"\s+")

_SERIES_PATTERNS = (
    # "Dune (Dune, Book 1)" / "Harry Potter ... (Harry Potter, #1)"
    r"^.+?\((?P<series>[^()]+?)\s*,\s*(?:#|book|part|vol(?:ume)?)\s*"
    r"(?P<volume>\d+(?:\.\d+)?[a-z]?)\s*\)\s*$",
    r"^(?P<series>.+?)\s*(?:#|book|part|vol(?:ume)?)\s*"
    r"(?P<volume>\d+(?:\.\d+)?[a-z]?)\s*$",
    r"^(?P<series>.+?)\s*\(\s*(?:book|vol(?:ume)?|part)\s*"
    r"(?P<volume>\d+(?:\.\d+)?[a-z]?)\s*\)\s*$",
    r"^(?P<series>.+?)\s*,\s*(?:book|vol(?:ume)?|part)\s*"
    r"(?P<volume>\d+(?:\.\d+)?[a-z]?)\s*$",
    r"^(?P<series>.+?)\s*[:\-\u2013]\s*"
    r"(?P<volume>\d+(?:\.\d+)?[a-z]?)\s*$",
)


def is_arabic(value: Any) -> bool:
    """Return True when the text contains at least one Arabic character."""
    if not value:
        return False
    return bool(_ARABIC_RE.search(str(value)))


def detect_language(value: Any) -> str:
    """Tiny language detector: Arabic when Arabic letters appear, else English."""
    return "ar" if is_arabic(value) else "en"


def normalize_arabic(value: str) -> str:
    """Canonicalise Arabic letters so search matches spelling variants."""
    value = _ARABIC_DIACRITICS_RE.sub("", value)
    value = _TATWEEL_RE.sub("", value)
    value = _ALEF_RE.sub("ا", value)
    return (
        value.replace("ى", "ي")
        .replace("ة", "ه")
        .replace("ؤ", "و")
        .replace("ئ", "ي")
    )


def normalize_text(value: Any) -> str:
    """Lowercase, unify unicode, strip punctuation and normalise Arabic."""
    if value is None:
        return ""
    text = unicodedata.normalize("NFKC", str(value)).strip().casefold()
    if is_arabic(text):
        text = normalize_arabic(text)
    text = re.sub(r"[^\w]+", " ", text, flags=re.UNICODE)
    return _SPACE_RE.sub(" ", text).strip()


def clean_html(value: Any) -> str:
    """Strip HTML markup/entities returned by Google Books and Wikipedia."""
    if not value:
        return ""
    if isinstance(value, dict):
        value = value.get("value", "")
    if isinstance(value, (list, tuple)):
        value = " ".join(str(item) for item in value)
    text = _TAG_RE.sub(" ", str(value))
    return _SPACE_RE.sub(" ", html.unescape(text)).strip()


def as_list(value: Any) -> list[str]:
    """Normalise a scalar or iterable API field into a clean string list."""
    if value is None:
        return []
    if isinstance(value, (list, tuple, set)):
        items = [str(item).strip() for item in value if item is not None]
    else:
        items = [str(value).strip()]
    return [item for item in items if item]


def safe_year(value: Any) -> int | None:
    """Extract a four-digit year from open-ended API date strings."""
    if value is None:
        return None
    match = re.search(r"(\d{4})", str(value))
    return int(match.group(1)) if match else None


def make_slug(value: Any, max_length: int = 80) -> str:
    """Create a URL-safe-ish slug; Arabic letters are preserved."""
    normalized = normalize_text(value)
    slug = re.sub(r"[^\w]+", "-", normalized, flags=re.UNICODE).strip("-")
    slug = re.sub(r"-{2,}", "-", slug)
    return slug[:max_length].strip("-") or "item"


def make_record_id(prefix: str, *parts: Any) -> str:
    """Stable, idempotent MongoDB ``_id`` derived from natural keys."""
    raw = "|".join(normalize_text(part) for part in parts if part)
    digest = hashlib.sha1(raw.encode("utf-8")).hexdigest()[:16]
    return f"{prefix}_{digest}"


def extract_series(title: Any) -> dict[str, str] | None:
    """Detect a series name and volume from a book title.

    Handles patterns such as ``"Harry Potter #1"``,
    ``"Dune (Dune, Book 1)"`` and ``"Series: 3"``.
    """
    if not title:
        return None
    clean = _SPACE_RE.sub(" ", str(title)).strip()

    for pattern in _SERIES_PATTERNS:
        match = re.search(pattern, clean, flags=re.IGNORECASE)
        if not match:
            continue
        series = match.group("series").strip(" -\u2013:,()")
        volume = match.group("volume").strip()
        if len(series) >= 2:
            return {
                "name": series,
                "volume": volume,
                "normalized_name": normalize_text(series),
            }
_ACTOR_TERMS_AR = (
    "ممثل", "ممثلة", "كوميدي", "كوميدية", "ممثل كوميدي", "ممثلة كوميدية",
    "ممثل سينمائي", "ممثلة سينمائية", "ممثل تلفزيوني", "ممثلة تلفزيونية",
    "ممثل مسرحي", "ممثلة مسرحية", "فنان", "فنانة", "فنان كوميدي", "فنانة كوميدية",
    "ممثل ومخرج", "ممثلة ومخرجة", "ممثل ومؤلف", "ممثل وكاتب",
)
_ACTOR_TERMS_EN = (
    "actor", "actress", "comedian", "comedienne", "film actor", "television actor",
    "stage actor", "movie actor", "movie actress", "film actress", "television actress",
    "stage actress", "movie star", "film star", "tv star", "television personality",
    "stand-up comedian", "standup comedian",
)


def is_actor(bio: str | None, language: str = "en") -> bool:
    """Return True when the Wikipedia bio indicates the person is primarily
    an actor/actress/comedian rather than a book author/writer.

    Used to filter out actors and celebrities who appear in author search
    results but don't actually write books.
    """
    if not bio:
        return False
    text = bio.lower()
    if language == "ar" or is_arabic(bio):
        for term in _ACTOR_TERMS_AR:
            if term in text:
                return True
    for term in _ACTOR_TERMS_EN:
        if term in text:
            return True
    return False


__all__ = [
    "as_list",
    "clean_html",
    "detect_language",
    "extract_series",
    "is_arabic",
    "is_actor",
    "make_record_id",
    "make_slug",
    "normalize_arabic",
    "normalize_text",
    "safe_year",
]
