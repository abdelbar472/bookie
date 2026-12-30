"""Shared authentication dependencies.

Previously each service called Auth over gRPC to validate a Bearer token.
In the monolith this is a plain function call into the auth module, using the
same DB session as the request. No network hop, no duplicated clients.
"""

import logging
from uuid import UUID

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import schemas as auth_schemas
from .auth import services as auth_services
from .database import get_session

logger = logging.getLogger(__name__)
_security = HTTPBearer(auto_error=False)

_UNAUTHORIZED = status.HTTP_401_UNAUTHORIZED
_BEARER_HEADER = {"WWW-Authenticate": "Bearer"}


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(_security),
    session: AsyncSession = Depends(get_session),
) -> auth_schemas.UserResponse:
    """Validate the Bearer token and return the authenticated auth user."""
    if credentials is None:
        logger.warning("No Authorization header provided")
        raise HTTPException(
            status_code=_UNAUTHORIZED,
            detail="Not authenticated – provide a Bearer token",
            headers=_BEARER_HEADER,
        )

    token_data = auth_services.decode_access_token(credentials.credentials)
    if token_data is None or token_data.user_id is None:
        logger.warning("Invalid or expired access token received")
        raise HTTPException(
            status_code=_UNAUTHORIZED,
            detail="Could not validate credentials – token invalid or expired",
            headers=_BEARER_HEADER,
        )

    user = await auth_services.get_user_by_id(session, token_data.user_id)
    if user is None:
        raise HTTPException(status_code=_UNAUTHORIZED, detail="User not found")
    if not user.is_active:
        raise HTTPException(status_code=_UNAUTHORIZED, detail="Inactive user")

    return auth_schemas.UserResponse.model_validate(user)


async def get_current_user_id(
    current_user: auth_schemas.UserResponse = Depends(get_current_user),
) -> UUID:
    """Convenience dependency for modules that only need the user id."""
    return current_user.id


async def get_optional_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_security),
    session: AsyncSession = Depends(get_session),
) -> auth_schemas.UserResponse | None:
    """Return the authenticated user when a valid token is present, else ``None``.

    Used by public profile/follow-list endpoints so signed-in visitors get
    personalised follow flags while anonymous visitors can still browse.
    """
    if credentials is None:
        return None

    token_data = auth_services.decode_access_token(credentials.credentials)
    if token_data is None or token_data.user_id is None:
        return None

    user = await auth_services.get_user_by_id(session, token_data.user_id)
    if user is None or not user.is_active:
        return None

    return auth_schemas.UserResponse.model_validate(user)
