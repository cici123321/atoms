"""HTTP surface for Alex's single-file app generation."""

import logging

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from services.generator import GenerationError, GeneratorService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/generator", tags=["generator"])


class BuildRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=4000)
    plan: str = Field(..., min_length=1)
    current_code: str | None = None


class BuildResponse(BaseModel):
    code: str


@router.post("/build", response_model=BuildResponse)
async def build_app(data: BuildRequest) -> BuildResponse:
    """Generate a complete self-contained HTML app, or revise the current one."""
    try:
        code = await GeneratorService().build_code(
            data.prompt.strip(),
            data.plan.strip(),
            data.current_code,
        )
        return BuildResponse(code=code)
    except GenerationError as exc:
        logger.warning("App generation produced unusable output: %s", exc)
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001 - surface a retryable error to the UI
        logger.error("App generation failed: %s", exc)
        raise HTTPException(status_code=500, detail="生成失败，请稍后重试。") from exc
