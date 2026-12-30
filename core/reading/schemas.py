"""Pydantic schemas for the reading module."""

from uuid import UUID

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Progress
# ---------------------------------------------------------------------------

ProgressStatus = Literal["reading", "read", "paused", "dropped"]


class ProgressUpsertRequest(BaseModel):
    current_page: int = Field(ge=0)
    total_pages: int | None = Field(default=None, ge=1)
    percent: float = Field(ge=0.0, le=100.0)
    status: ProgressStatus = "reading"
    started_at: Optional[datetime] = None
    finished_at: Optional[datetime] = None
    read_count: int = Field(default=1, ge=1)


class ProgressResponse(BaseModel):
    id: UUID
    user_id: UUID
    isbn: str
    current_page: int
    total_pages: int | None
    percent: float
    status: ProgressStatus
    started_at: Optional[datetime]
    finished_at: Optional[datetime]
    read_count: int
    last_updated: datetime

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Quotes
# ---------------------------------------------------------------------------

class QuoteCreateRequest(BaseModel):
    isbn: str = Field(min_length=3, max_length=120)
    content: str = Field(min_length=1, max_length=4000)
    page: Optional[int] = Field(default=None, ge=1)
    location: Optional[str] = Field(default=None, max_length=100)
    note: Optional[str] = Field(default=None, max_length=1000)
    is_public: bool = False


class QuoteResponse(BaseModel):
    id: UUID
    user_id: UUID
    isbn: str
    content: str
    page: Optional[int]
    location: Optional[str]
    note: Optional[str]
    is_public: bool
    shared_at: datetime

    model_config = {"from_attributes": True}


class QuoteListResponse(BaseModel):
    items: list[QuoteResponse]
    total: int


# ---------------------------------------------------------------------------
# Editions
# ---------------------------------------------------------------------------

EditionFormat = Literal["hardcover", "paperback", "ebook", "audiobook", "other"]


class EditionCreateRequest(BaseModel):
    isbn: str = Field(min_length=3, max_length=120)
    format: EditionFormat
    publisher: Optional[str] = Field(default=None, max_length=200)
    narrator: Optional[str] = Field(default=None, max_length=200)
    publication_date: Optional[str] = Field(default=None, max_length=40)
    cover_url: Optional[str] = Field(default=None, max_length=500)
    is_primary: bool = False


class EditionResponse(BaseModel):
    id: UUID
    isbn: str
    format: EditionFormat
    publisher: Optional[str]
    narrator: Optional[str]
    publication_date: Optional[str]
    cover_url: Optional[str]
    is_primary: bool

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Recommendations
# ---------------------------------------------------------------------------

class RecommendationResponse(BaseModel):
    isbn: str
    score: int
    reason: str

    model_config = {"from_attributes": True}
