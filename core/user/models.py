from uuid import UUID, uuid4

from sqlmodel import SQLModel, Field
from datetime import datetime, timezone
from typing import Optional


class UserProfile(SQLModel, table=True):
    """
    User service owns profile data.
    user_id is a foreign key to the Auth service's users table
    (enforced only logically – different DBs).
    """
    __tablename__ = "user_profiles"

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    user_id: UUID = Field(unique=True, index=True)   # matches auth service user.id

    profile_picture: Optional[str] = Field(default=None, max_length=255)
    bio: Optional[str] = Field(default=None, max_length=500)
    location: Optional[str] = Field(default=None, max_length=255)
    website: Optional[str] = Field(default=None, max_length=255)

    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

