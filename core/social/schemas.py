from uuid import UUID

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class LikeResponse(BaseModel):
    isbn: str
    user_id: UUID
    created_at: datetime

    model_config = {"from_attributes": True}


class RatingUpsertRequest(BaseModel):
    rating: float = Field(ge=0.5, le=5.0, multiple_of=0.5)


class RatingResponse(BaseModel):
    isbn: str
    user_id: UUID
    rating: float
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ReviewCreateRequest(BaseModel):
    # ``isbn`` is the interaction key: an ISBN, stable book id, or slug.
    isbn: str = Field(min_length=3, max_length=120)
    title: str = Field(default="", max_length=200)
    content: str = Field(min_length=10, max_length=4000)


class ReviewReplyCreateRequest(BaseModel):
    title: str = Field(default="Reply", min_length=3, max_length=200)
    content: str = Field(min_length=2, max_length=4000)


class ReviewUpdateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    content: str | None = Field(default=None, min_length=2, max_length=4000)


class ReviewAuthor(BaseModel):
    """Public byline for a review or comment."""
    id: UUID
    username: str
    full_name: str = ""
    avatar_url: str | None = None


class ReviewResponse(BaseModel):
    id: UUID
    user_id: UUID
    isbn: str
    parent_review_id: UUID | None = None
    title: str
    content: str
    likes_count: int = 0
    replies_count: int = 0
    author: ReviewAuthor | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ReviewListResponse(BaseModel):
    items: list[ReviewResponse]
    total: int


class ReviewLikeResponse(BaseModel):
    review_id: UUID
    user_id: UUID
    created_at: datetime

    model_config = {"from_attributes": True}


class ShelfCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    visibility: Literal["private", "public"] = "private"


class ShelfUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    visibility: Literal["private", "public"] | None = None


class ShelfResponse(BaseModel):
    id: UUID
    user_id: UUID
    name: str
    description: str | None = None
    visibility: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ShelfItemCreateRequest(BaseModel):
    # See ``ReviewCreateRequest``: ISBN, stable book id, or slug.
    isbn: str = Field(min_length=3, max_length=120)
    position: int = Field(default=1, ge=1)


class ShelfItemResponse(BaseModel):
    id: UUID
    shelf_id: UUID
    isbn: str
    position: int
    created_at: datetime

    model_config = {"from_attributes": True}


class ShelfItemListResponse(BaseModel):
    items: list[ShelfItemResponse]
    total: int


class ShelfBookItemResponse(BaseModel):
    id: UUID
    shelf_id: UUID
    isbn: str
    position: int
    created_at: datetime
    title: str | None = None
    year: int | None = None
    author_id: int | None = None
    author_name: str | None = None
    publisher: str | None = None


class ShelfBookListResponse(BaseModel):
    items: list[ShelfBookItemResponse]
    total: int


class BookSocialStatsResponse(BaseModel):
    isbn: str
    likes_count: int
    ratings_count: int
    avg_rating: float | None
    liked_by_me: bool = False
    my_rating: float | None = None

