from uuid import UUID

from pydantic import BaseModel, ConfigDict
from typing import Optional, List
from datetime import datetime


class UserPayload(BaseModel):
    """User data received from Auth service via gRPC"""
    id: UUID
    username: str
    email: str
    full_name: str
    is_active: bool
    is_superuser: bool


class ProfileResponse(BaseModel):
    """Combined response: auth data + local profile data"""
    id: UUID
    username: str
    email: str
    full_name: str
    is_active: bool
    is_superuser: bool
    bio: Optional[str] = None
    avatar_url: Optional[str] = None
    location: Optional[str] = None
    website: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    followers_count: int = 0
    following_count: int = 0
    is_following: bool = False
    is_followed_by: bool = False

    model_config = ConfigDict(from_attributes=True)


class UserSummary(BaseModel):
    """Compact public identity used in follow lists and review bylines."""
    id: UUID
    username: str
    full_name: str = ""
    bio: Optional[str] = None
    avatar_url: Optional[str] = None
    is_following: bool = False

    model_config = ConfigDict(from_attributes=True)


class ProfileUpdate(BaseModel):
    bio: Optional[str] = None
    avatar_url: Optional[str] = None
    location: Optional[str] = None
    website: Optional[str] = None


class TokenRefreshRequest(BaseModel):
    refresh_token: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class FollowStatsResponse(BaseModel):
    """Follower / following counts plus the viewer's relationship state."""
    user_id: UUID
    followers_count: int
    following_count: int
    is_following: bool = False
    is_followed_by: bool = False


class UserSummaryListResponse(BaseModel):
    """Paginated list of public user summaries."""
    items: List[UserSummary]
    total: int

