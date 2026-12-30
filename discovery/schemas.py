"""Pydantic request/response models for the discovery API."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class VectorReindexRequest(BaseModel):
    limit: int = Field(default=5000, ge=1, le=20000)


class VectorReindexResponse(BaseModel):
    books_indexed: int
    collections: list[str]
    model: str
    dimensions: int


class UserVectorRequest(BaseModel):
    user_id: str = Field(min_length=1)
    liked_book_ids: list[str] = Field(default_factory=list)
    profile_text: str = ""
    # Optional per-book weights (e.g. ratings). Books with higher weights pull
    # the user embedding toward their content, making each user's embedding
    # distinct.
    book_weights: dict[str, float] = Field(default_factory=dict)


class UserVectorResponse(BaseModel):
    user_id: str
    books_used: int
    indexed: bool
    book_weights: dict[str, float] = Field(default_factory=dict)


class SemanticSearchResponse(BaseModel):
    query: str
    count: int
    items: list[dict[str, Any]]


class RecommendationResponse(BaseModel):
    user_id: str
    count: int
    items: list[dict[str, Any]]


class RagRequest(BaseModel):
    question: str = Field(min_length=1)
    limit: int = Field(default=5, ge=1, le=20)


class RagResponse(BaseModel):
    question: str
    answer: str
    mode: str
    contexts: list[dict[str, Any]]


class HealthResponse(BaseModel):
    status: str
    service: str
    mongodb: bool
    qdrant: bool
    kafka: bool
    grpc: bool
    model: str
    dimensions: int


__all__ = [
    "HealthResponse",
    "RagRequest",
    "RagResponse",
    "RecommendationResponse",
    "SemanticSearchResponse",
    "UserVectorRequest",
    "UserVectorResponse",
    "VectorReindexRequest",
    "VectorReindexResponse",
]
