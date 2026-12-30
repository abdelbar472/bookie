from datetime import datetime, timezone
from typing import Iterable, Optional
from uuid import UUID
import logging

from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from ..auth.models import User
from ..follow.models import Follow
from .models import UserProfile
from .schemas import UserSummary

logger = logging.getLogger(__name__)


async def get_or_create_profile(session: AsyncSession, user_id: UUID) -> UserProfile:
    """Get existing profile or create an empty one for the user."""
    result = await session.execute(
        select(UserProfile).where(UserProfile.user_id == user_id)
    )
    profile = result.scalar_one_or_none()
    if profile is None:
        profile = UserProfile(user_id=user_id)
        session.add(profile)
        await session.commit()
        await session.refresh(profile)
        logger.info("Created new profile for user_id=%s", user_id)
    return profile


async def update_profile(
    session: AsyncSession,
    user_id: UUID,
    bio: Optional[str],
    avatar_url: Optional[str],
    location: Optional[str],
    website: Optional[str],
) -> UserProfile:
    profile = await get_or_create_profile(session, user_id)
    if bio is not None:
        profile.bio = bio
    if avatar_url is not None:
        # Keep API contract as avatar_url while storing as profile_picture.
        profile.profile_picture = avatar_url
    if location is not None:
        profile.location = location
    if website is not None:
        profile.website = website
    profile.updated_at = datetime.now(timezone.utc)
    session.add(profile)
    await session.commit()
    await session.refresh(profile)
    return profile


async def get_profile_summaries(
    session: AsyncSession,
    user_ids: Iterable[UUID],
    viewer_id: Optional[UUID] = None,
) -> dict[UUID, UserSummary]:
    """Return public identity cards for *user_ids*, keyed by user id.

    Missing users are simply omitted, which keeps follow lists and review
    bylines robust even if an account was removed out-of-band.
    """
    ids = sorted(
        {uid if isinstance(uid, UUID) else UUID(uid) for uid in user_ids}
    )
    if not ids:
        return {}

    users = (
        await session.execute(select(User).where(User.id.in_(ids)))
    ).scalars().all()
    profiles = (
        await session.execute(select(UserProfile).where(UserProfile.user_id.in_(ids)))
    ).scalars().all()
    profile_map = {profile.user_id: profile for profile in profiles}

    followed_ids: set[UUID] = set()
    if viewer_id is not None:
        followed_ids = {
            int(followee_id)
            for followee_id in (
                await session.execute(
                    select(Follow.followee_id).where(
                        Follow.follower_id == viewer_id,
                        Follow.followee_id.in_(ids),
                    )
                )
            ).scalars().all()
        }

    summaries: dict[UUID, UserSummary] = {}
    for user in users:
        if user.id is None:
            continue
        profile = profile_map.get(user.id)
        summaries[user.id] = UserSummary(
            id=user.id,
            username=user.username,
            full_name=user.full_name or "",
            bio=profile.bio if profile else None,
            avatar_url=profile.profile_picture if profile else None,
            is_following=user.id in followed_ids,
        )
    return summaries
