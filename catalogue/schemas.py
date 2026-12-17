"""Pydantic request/response models for the catalogue API."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class SourceRef(BaseModel):
    source: str
    external_id: str | None = None
    url: str | None = None


class SeriesRef(BaseModel):
    name: str
    volume: str | None = None
    normalized_name: str


class BookBase(BaseModel):
    title: str
    normalized_title: str
    authors: list[str] = Field(default_factory=list)
    normalized_authors: list[str] = Field(default_factory=list)
    description: str | None = None
    isbn13: str | None = None
    isbn10: str | None = None
    published_year: int | None = None
    language: str = "en"
    cover_url: str | None = None
    url: str | None = None
    series: SeriesRef | None = None
    series_id: str | None = None
    author_ids: list[str] = Field(default_factory=list)
    subjects: list[str] = Field(default_factory=list)
    sources: list[SourceRef] = Field(default_factory=list)
    search_text: str = ""


class BookOut(BookBase):
    id: str
    slug: str = ""
    created_at: datetime
    updated_at: datetime


class AuthorBase(BaseModel):
    name: str
    normalized_name: str
    language: str = "en"
    bio: str | None = None
    wikipedia_url: str | None = None
    wikipedia_title: str | None = None
    openlibrary_key: str | None = None
    openlibrary_url: str | None = None
    alternate_names: list[str] = Field(default_factory=list)
    birth_date: str | None = None
    death_date: str | None = None
    sources: list[SourceRef] = Field(default_factory=list)
    search_text: str = ""


class AuthorOut(AuthorBase):
    id: str
    slug: str = ""
    book_ids: list[str] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class SeriesBase(BaseModel):
    name: str
    normalized_name: str
    language: str = "en"
    description: str | None = None
    wikipedia_url: str | None = None
    cover_url: str | None = None
    sources: list[SourceRef] = Field(default_factory=list)
    search_text: str = ""


class SeriesOut(SeriesBase):
    id: str
    slug: str = ""
    book_ids: list[str] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class IngestRequest(BaseModel):
    query: str = Field(min_length=1)
    limit: int = Field(default=20, ge=1, le=50)


class ResolveAuthorRequest(BaseModel):
    name: str = Field(min_length=1)


class SeriesIngestRequest(BaseModel):
    name: str = Field(min_length=1)
    limit: int = Field(default=20, ge=1, le=50)


class BookListResponse(BaseModel):
    total: int
    skip: int
    limit: int
    items: list[BookOut]


class BookSearchResponse(BaseModel):
    query: str
    total: int
    fetched: int
    stored: int
    items: list[BookOut]


class IngestResponse(BaseModel):
    query: str
    fetched: int
    stored: int
    items: list[BookOut]


class AuthorListResponse(BaseModel):
    total: int
    skip: int
    limit: int
    items: list[AuthorOut]


class AuthorSearchResponse(BaseModel):
    query: str
    total: int
    fetched: int
    stored: int
    fetched_books: int
    stored_books: int
    items: list[AuthorOut]


class ResolveAuthorResponse(BaseModel):
    name: str
    fetched: int
    author: AuthorOut
    books: list[BookOut]


class SeriesListResponse(BaseModel):
    total: int
    skip: int
    limit: int
    items: list[SeriesOut]


class SeriesSearchResponse(BaseModel):
    query: str
    total: int
    items: list[SeriesOut]


class SeriesIngestResponse(BaseModel):
    name: str
    fetched: int
    stored: int
    series: SeriesOut
    books: list[BookOut]


class CrossSearchResponse(BaseModel):
    query: str
    books: BookSearchResponse
    authors: AuthorSearchResponse
    series: SeriesSearchResponse


class SourceTestResponse(BaseModel):
    source: str
    query: str
    language: str | None = None
    count: int
    items: list[dict[str, Any]]


class SitemapBookItem(BaseModel):
    id: str
    slug: str = ""
    title: str
    language: str = "en"
    isbn13: str | None = None
    isbn10: str | None = None
    cover_url: str | None = None
    updated_at: datetime


class SitemapAuthorItem(BaseModel):
    id: str
    slug: str = ""
    name: str
    language: str = "en"
    updated_at: datetime


class SitemapSeriesItem(BaseModel):
    id: str
    slug: str = ""
    name: str
    language: str = "en"
    updated_at: datetime


class SitemapBooksResponse(BaseModel):
    total: int
    skip: int
    limit: int
    items: list[SitemapBookItem]


class SitemapAuthorsResponse(BaseModel):
    total: int
    skip: int
    limit: int
    items: list[SitemapAuthorItem]


class SitemapSeriesResponse(BaseModel):
    total: int
    skip: int
    limit: int
    items: list[SitemapSeriesItem]


class HealthResponse(BaseModel):
    status: str
    service: str
    mongodb: bool
    kafka: bool
    grpc: bool
    sources: list[str]
    google_books_configured: bool


__all__ = [
    "AuthorListResponse",
    "AuthorOut",
    "AuthorSearchResponse",
    "BookListResponse",
    "BookOut",
    "BookSearchResponse",
    "CrossSearchResponse",
    "HealthResponse",
    "IngestRequest",
    "IngestResponse",
    "ResolveAuthorRequest",
    "ResolveAuthorResponse",
    "SeriesIngestRequest",
    "SeriesIngestResponse",
    "SeriesListResponse",
    "SeriesOut",
    "SeriesSearchResponse",
    "SitemapAuthorItem",
    "SitemapAuthorsResponse",
    "SitemapBookItem",
    "SitemapBooksResponse",
    "SitemapSeriesItem",
    "SitemapSeriesResponse",
    "SourceRef",
    "SourceTestResponse",
    "SeriesRef",
]
