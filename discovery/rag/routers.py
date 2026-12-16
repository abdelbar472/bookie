"""RAG question answering over embedded catalogue books."""

from fastapi import APIRouter, Depends, HTTPException, Query, status, Request

from ..rate_limit import rag_limiter
from ..schemas import RagRequest, RagResponse
from ..vector import answer_rag, require_qdrant

router = APIRouter(prefix="/rag", tags=["discovery-rag"])


@router.post("/ask", response_model=RagResponse)
async def ask(
    request: Request,
    payload: RagRequest,
    _: object = Depends(require_qdrant),
):
    """Retrieve book context, then answer with OpenAI or extractive mode."""
    client_ip = request.client.host if request.client else "unknown"
    key = f"rag:{client_ip}"
    if not rag_limiter.allow(key):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Try again later.",
        )
    return await answer_rag(payload.question, payload.limit)


__all__ = ["router"]
