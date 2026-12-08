"""User module HTTP adapter.

Profile data is local to this module. Identity data comes directly from the
auth module, and follow data directly from the follow module – all in-process.
"""

import logging

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth.schemas import UserResponse
from ..auth.services import get_user_by_username as get_auth_user_by_username
from ..auth.services import rotate_tokens
from ..database import get_session
from ..follow.services import (
    get_follow_stats,
    get_followers,
    get_following,
    is_following,
)
from ..security import get_current_user
from .schemas import (
    FollowListResponse,
    FollowStatsResponse,
    ProfileResponse,
    ProfileUpdate,
    TokenRefreshRequest,
    TokenResponse,
)
from .services import get_or_create_profile, update_profile

router = APIRouter()
logger = logging.getLogger(__name__)


@router.get("/me", response_model=ProfileResponse)
async def get_me(
    current_user: UserResponse = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    """Get the current user's full profile (auth data + local profile data)."""
    profile = await get_or_create_profile(session, current_user.id)
    return ProfileResponse(
        id=current_user.id,
        username=current_user.username,
        email=current_user.email,
        full_name=current_user.full_name or "",
        is_active=current_user.is_active,
        is_superuser=current_user.is_superuser,
        bio=profile.bio,
        avatar_url=profile.profile_picture,
        location=profile.location,
        website=profile.website,
        created_at=profile.created_at,
        updated_at=profile.updated_at,
    )


@router.patch("/me", response_model=ProfileResponse)
async def update_me(
    data: ProfileUpdate,
    current_user: UserResponse = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    """Update the current user's local profile (bio, avatar, ...)."""
    profile = await update_profile(
        session,
        current_user.id,
        data.bio,
        data.avatar_url,
        data.location,
        data.website,
    )
    return ProfileResponse(
        id=current_user.id,
        username=current_user.username,
        email=current_user.email,
        full_name=current_user.full_name or "",
        is_active=current_user.is_active,
        is_superuser=current_user.is_superuser,
        bio=profile.bio,
        avatar_url=profile.profile_picture,
        location=profile.location,
        website=profile.website,
        created_at=profile.created_at,
        updated_at=profile.updated_at,
    )


@router.post("/refresh", response_model=TokenResponse)
async def refresh(data: TokenRefreshRequest, session: AsyncSession = Depends(get_session)):
    """Rotate tokens by calling the auth module directly."""
    tokens = await rotate_tokens(session, data.refresh_token)
    if tokens is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
        )
    return TokenResponse(access_token=tokens[0], refresh_token=tokens[1])


@router.get("/users/{username}", response_model=ProfileResponse)
async def get_user_by_username_route(
    username: str,
    _: UserResponse = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    """Fetch any user's profile by username (auth data + local profile data)."""
    auth_user = await get_auth_user_by_username(session, username)
    if auth_user is None:
        raise HTTPException(status_code=404, detail="User not found")

    profile = await get_or_create_profile(session, auth_user.id)
    return ProfileResponse(
        id=auth_user.id,
        username=auth_user.username,
        email=auth_user.email,
        full_name=auth_user.full_name or "",
        is_active=auth_user.is_active,
        is_superuser=auth_user.is_superuser,
        bio=profile.bio,
        avatar_url=profile.profile_picture,
        location=profile.location,
        website=profile.website,
        created_at=profile.created_at,
        updated_at=profile.updated_at,
    )


# ── Follow endpoints (served by the follow module in-process) ──────────────────

@router.get("/users/{user_id}/follow-stats", response_model=FollowStatsResponse)
async def follow_stats(
    user_id: int,
    _: UserResponse = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    stats = await get_follow_stats(session, user_id)
    return FollowStatsResponse(**stats)


@router.get("/users/{user_id}/followers", response_model=FollowListResponse)
async def list_followers(
    user_id: int,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    _: UserResponse = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    entries, total = await get_followers(session, user_id, skip=skip, limit=limit)
    return FollowListResponse(user_ids=[entry.user_id for entry in entries], total=total)


@router.get("/users/{user_id}/following", response_model=FollowListResponse)
async def list_following(
    user_id: int,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    _: UserResponse = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    entries, total = await get_following(session, user_id, skip=skip, limit=limit)
    return FollowListResponse(user_ids=[entry.user_id for entry in entries], total=total)


@router.get("/users/{user_id}/is-following/{followee_id}")
async def check_is_following(
    user_id: int,
    followee_id: int,
    _: UserResponse = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    result = await is_following(session, user_id, followee_id)
    return {"follower_id": user_id, "followee_id": followee_id, "following": result}
