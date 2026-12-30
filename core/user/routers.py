"""User module HTTP adapter.

Profile data is local to this module. Identity data comes directly from the
auth module, and follow data directly from the follow module – all in-process.
"""

import logging
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth.schemas import UserResponse
from ..auth.services import get_user_by_id as get_auth_user_by_id
from ..auth.services import get_user_by_username as get_auth_user_by_username
from ..auth.services import rotate_tokens
from ..database import get_session
from ..follow.services import (
    get_follow_stats,
    get_followers,
    get_following,
    is_following,
)
from ..security import get_current_user, get_optional_current_user
from .schemas import (
    FollowStatsResponse,
    ProfileResponse,
    ProfileUpdate,
    TokenRefreshRequest,
    TokenResponse,
    UserSummaryListResponse,
)
from .services import get_or_create_profile, get_profile_summaries, update_profile

router = APIRouter()
logger = logging.getLogger(__name__)


async def _profile_response(
    session: AsyncSession,
    auth_user: UserResponse,
    viewer_id: UUID | None = None,
    include_private: bool = False,
) -> ProfileResponse:
    """Compose auth identity, local profile fields and follow counts."""
    profile = await get_or_create_profile(session, auth_user.id)
    stats = await get_follow_stats(session, auth_user.id)

    following = False
    followed_by = False
    if viewer_id is not None and viewer_id != auth_user.id:
        following = await is_following(session, viewer_id, auth_user.id)
        followed_by = await is_following(session, auth_user.id, viewer_id)

    return ProfileResponse(
        id=auth_user.id,
        username=auth_user.username,
        email=auth_user.email if include_private else "",
        full_name=auth_user.full_name or "",
        is_active=auth_user.is_active,
        is_superuser=auth_user.is_superuser,
        bio=profile.bio,
        avatar_url=profile.profile_picture,
        location=profile.location,
        website=profile.website,
        created_at=profile.created_at,
        updated_at=profile.updated_at,
        followers_count=stats["followers_count"],
        following_count=stats["following_count"],
        is_following=following,
        is_followed_by=followed_by,
    )


@router.get("/me", response_model=ProfileResponse)
async def get_me(
    current_user: UserResponse = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    """Get the current user's full profile (auth data + local profile data)."""
    return await _profile_response(
        session,
        current_user,
        viewer_id=current_user.id,
        include_private=True,
    )


@router.patch("/me", response_model=ProfileResponse)
async def update_me(
    data: ProfileUpdate,
    current_user: UserResponse = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    """Update the current user's local profile (bio, avatar, ...)."""
    await update_profile(
        session,
        current_user.id,
        data.bio,
        data.avatar_url,
        data.location,
        data.website,
    )
    return await _profile_response(
        session,
        current_user,
        viewer_id=current_user.id,
        include_private=True,
    )


AVATAR_DIR = Path(__file__).resolve().parent.parent / "data" / "uploads" / "avatars"
MAX_AVATAR_BYTES = 2 * 1024 * 1024
ALLOWED_AVATAR_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}


@router.post("/me/avatar", response_model=ProfileResponse)
async def upload_my_avatar(
    file: UploadFile = File(...),
    current_user: UserResponse = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    """Upload a profile photo for the current user."""
    content_type = (file.content_type or "").lower().strip()
    ext = ALLOWED_AVATAR_TYPES.get(content_type)
    if not ext:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Avatar must be a JPEG, PNG, WEBP, or GIF image.",
        )

    data = await file.read(MAX_AVATAR_BYTES + 1)
    if len(data) > MAX_AVATAR_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Avatar image must be 2 MB or smaller.",
        )
    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Avatar file is empty.",
        )

    signatures = {
        ".jpg": (b"\xff\xd8\xff",),
        ".png": (b"\x89PNG\r\n\x1a\n",),
        ".gif": (b"GIF87a", b"GIF89a"),
        ".webp": (b"RIFF",),
    }
    if not any(data.startswith(sig) for sig in signatures.get(ext, ())):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file does not look like a valid image.",
        )

    AVATAR_DIR.mkdir(parents=True, exist_ok=True)
    # Remove previous local avatar files for this user to avoid orphan buildup.
    for old in AVATAR_DIR.glob(f"user-{current_user.id}-*"):
        try:
            old.unlink()
        except OSError:
            pass

    filename = f"user-{current_user.id}-{uuid4().hex}{ext}"
    (AVATAR_DIR / filename).write_bytes(data)

    avatar_url = f"/api/bff/core/uploads/avatars/{filename}"
    await update_profile(
        session,
        current_user.id,
        bio=None,
        avatar_url=avatar_url,
        location=None,
        website=None,
    )
    return await _profile_response(
        session,
        current_user,
        viewer_id=current_user.id,
        include_private=True,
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


@router.get("/users/by-id/{user_id}", response_model=ProfileResponse)
async def get_user_by_id_route(
    user_id: UUID,
    session = Depends(get_session),
):
    """Fetch public profile fields by user id (used for shelf attribution)."""
    auth_user = await get_auth_user_by_id(session, user_id)
    if auth_user is None:
        raise HTTPException(status_code=404, detail="User not found")
    return await _profile_response(session, UserResponse.model_validate(auth_user))


@router.get("/users/{username}", response_model=ProfileResponse)
async def get_user_by_username_route(
    username: str,
    viewer: UserResponse | None = Depends(get_optional_current_user),
    session: AsyncSession = Depends(get_session),
):
    """Fetch a public profile by username.

    Anonymous visitors can browse profiles; when a bearer token is supplied the
    response also carries follow counts and the viewer's relationship flags.
    """
    auth_user = await get_auth_user_by_username(session, username)
    if auth_user is None:
        raise HTTPException(status_code=404, detail="User not found")

    return await _profile_response(
        session,
        UserResponse.model_validate(auth_user),
        viewer_id=viewer.id if viewer else None,
        include_private=bool(viewer and viewer.id == auth_user.id),
    )


# ── Follow endpoints (served by the follow module in-process) ──────────────────

@router.get("/users/{user_id}/follow-stats", response_model=FollowStatsResponse)
async def follow_stats(
    user_id: UUID,
    viewer: UserResponse | None = Depends(get_optional_current_user),
    session: AsyncSession = Depends(get_session),
):
    stats = await get_follow_stats(session, user_id)
    following = False
    followed_by = False
    if viewer is not None and viewer.id != user_id:
        following = await is_following(session, viewer.id, user_id)
        followed_by = await is_following(session, user_id, viewer.id)
    return FollowStatsResponse(
        **stats,
        is_following=following,
        is_followed_by=followed_by,
    )


@router.get("/users/{user_id}/followers", response_model=UserSummaryListResponse)
async def list_followers(
    user_id: UUID,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    viewer: UserResponse | None = Depends(get_optional_current_user),
    session: AsyncSession = Depends(get_session),
):
    entries, total = await get_followers(session, user_id, skip=skip, limit=limit)
    summaries = await get_profile_summaries(
        session,
        [entry.user_id for entry in entries],
        viewer_id=viewer.id if viewer else None,
    )
    return UserSummaryListResponse(
        items=[summaries[entry.user_id] for entry in entries if entry.user_id in summaries],
        total=total,
    )


@router.get("/users/{user_id}/following", response_model=UserSummaryListResponse)
async def list_following(
    user_id: UUID,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    viewer: UserResponse | None = Depends(get_optional_current_user),
    session: AsyncSession = Depends(get_session),
):
    entries, total = await get_following(session, user_id, skip=skip, limit=limit)
    summaries = await get_profile_summaries(
        session,
        [entry.user_id for entry in entries],
        viewer_id=viewer.id if viewer else None,
    )
    return UserSummaryListResponse(
        items=[summaries[entry.user_id] for entry in entries if entry.user_id in summaries],
        total=total,
    )


@router.get("/users/{user_id}/is-following/{followee_id}")
async def check_is_following(
    user_id: UUID,
    followee_id: UUID,
    _: UserResponse = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    result = await is_following(session, user_id, followee_id)
    return {"follower_id": user_id, "followee_id": followee_id, "following": result}
