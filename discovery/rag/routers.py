"""RAG question answering over embedded catalogue books."""

from fastapi import APIRouter, Depends

from ..schemas import RagRequest, RagResponse
from ..vector import answer_rag, require_qdrant

router = APIRouter(prefix="/rag", tags=["discovery-rag"])


@router.post("/ask", response_model=RagResponse)
async def ask(
    payload: RagRequest,
    _: object = Depends(require_qdrant),
):
    """Retrieve book context, then answer with OpenAI or extractive mode."""
    return await answer_rag(payload.question, payload.limit)


__all__ = ["router"]
