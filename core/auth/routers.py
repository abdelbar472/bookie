"""Auth module HTTP adapter."""

import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_session
from ..security import get_current_user
from .schemas import UserCreate, UserResponse, LoginRequest, Token, RefreshTokenRequest
from .services import (
    create_user,
    authenticate_user,
    get_user_by_username,
    get_user_by_email,
    create_access_token,
    create_refresh_token,
    store_refresh_token,
    revoke_refresh_token,
    rotate_tokens,
)

router = APIRouter()
logger = logging.getLogger(__name__)


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def register(user_data: UserCreate, session: AsyncSession = Depends(get_session)):
    if await get_user_by_username(session, user_data.username):
        raise HTTPException(status_code=400, detail="Username already registered")
    if await get_user_by_email(session, user_data.email):
        raise HTTPException(status_code=400, detail="Email already registered")
    return await create_user(session, user_data)


@router.post("/login", response_model=Token)
async def login(data: LoginRequest, session: AsyncSession = Depends(get_session)):
    user = await authenticate_user(session, data.username, data.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(status_code=400, detail="Inactive user")

    access_token = create_access_token({"sub": str(user.id), "username": user.username})
    refresh_token = create_refresh_token()
    await store_refresh_token(session, user.id, refresh_token)
    return Token(access_token=access_token, refresh_token=refresh_token)


@router.post("/refresh", response_model=Token)
async def refresh(data: RefreshTokenRequest, session: AsyncSession = Depends(get_session)):
    tokens = await rotate_tokens(session, data.refresh_token)
    if tokens is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
        )
    return Token(access_token=tokens[0], refresh_token=tokens[1])


@router.post("/logout")
async def logout(
    data: RefreshTokenRequest,
    session: AsyncSession = Depends(get_session),
    current_user=Depends(get_current_user),
):
    await revoke_refresh_token(session, data.refresh_token)
    logger.info("User %s logged out", current_user.username)
    return {"message": "Successfully logged out"}


@router.get("/verify", response_model=UserResponse)
async def verify(current_user=Depends(get_current_user)):
    """Validate a Bearer token and return the user payload.

    Other modules call :func:`core.security.get_current_user` directly; this
    endpoint is kept for external clients.
    """
    return current_user
