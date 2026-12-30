"""Reading lifecycle models: progress, quotes, editions."""

from uuid import UUID, uuid4

from datetime import datetime, timezone
from typing import Optional

from sqlmodel import Field, SQLModel, UniqueConstraint


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class BookProgress(SQLModel, table=True):
    """A user's reading progress for a single book (supports re-reads)."""

    __tablename__ = "book_progress"
    __table_args__ = (
        UniqueConstraint("user_id", "isbn", name="uq_progress_user_isbn"),
    )

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    user_id: UUID = Field(index=True)
    isbn: str = Field(index=True, max_length=120)
    current_page: int = Field(default=0, ge=0)
    total_pages: int | None = Field(default=None, ge=1)
    percent: float = Field(default=0.0, ge=0.0, le=100.0)
    status: str = Field(default="reading", max_length=20)  # reading | read | paused | dropped
    started_at: Optional[datetime] = Field(default=None)
    finished_at: Optional[datetime] = Field(default=None)
    read_count: int = Field(default=1, ge=1)  # 1 = first read, >1 = re-read
    last_updated: datetime = Field(default_factory=utc_now)


class BookQuote(SQLModel, table=True):
    """A saved quote / highlight from a book (commonplace book)."""

    __tablename__ = "book_quotes"

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    user_id: UUID = Field(index=True)
    isbn: str = Field(index=True, max_length=120)
    content: str = Field(max_length=4000)
    page: Optional[int] = Field(default=None, ge=1)
    location: Optional[str] = Field(default=None, max_length=100)  # chapter / section
    note: Optional[str] = Field(default=None, max_length=1000)
    is_public: bool = Field(default=False)
    shared_at: datetime = Field(default_factory=utc_now)


class BookEdition(SQLModel, table=True):
    """A specific format/edition of a book (hardcover, paperback, ebook, audiobook)."""

    __tablename__ = "book_editions"
    __table_args__ = (
        UniqueConstraint("isbn", "format", name="uq_edition_isbn_format"),
    )

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    isbn: str = Field(index=True, max_length=120)
    format: str = Field(max_length=40)  # hardcover | paperback | ebook | audiobook | other
    publisher: Optional[str] = Field(default=None, max_length=200)
    narrator: Optional[str] = Field(default=None, max_length=200)  # for audiobooks
    publication_date: Optional[str] = Field(default=None, max_length=40)
    cover_url: Optional[str] = Field(default=None, max_length=500)
    is_primary: bool = Field(default=False)  # the edition the user owns / read


class BookView(SQLModel, table=True):
    """A user viewing / opening a book detail page. Powers recommendations."""

    __tablename__ = "book_views"
    __table_args__ = (
        UniqueConstraint("user_id", "isbn", name="uq_view_user_isbn"),
    )

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    user_id: UUID = Field(index=True)
    isbn: str = Field(index=True, max_length=120)
    viewed_at: datetime = Field(default_factory=utc_now)
