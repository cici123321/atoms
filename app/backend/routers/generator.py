"""HTTP surface for Alex's single-file app generation."""

import asyncio
import json
import logging
import re

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from services.generator import GenerationError, GeneratorService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/generator", tags=["generator"])


class BuildRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=4000)
    plan: str = Field(..., min_length=1)
    current_code: str | None = None
    patch: bool = False


class BuildResponse(BaseModel):
    code: str


@router.post("/build", response_model=BuildResponse)
async def build_app(data: BuildRequest) -> BuildResponse | StreamingResponse:
    task = asyncio.create_task(asyncio.wait_for(_generate(data), timeout=600))
    try:
        done, _ = await asyncio.wait({task}, timeout=20)
    except asyncio.CancelledError:
        task.cancel()
        raise
    if done:
        return task.result()

    async def keep_alive():
        try:
            while not task.done():
                # JSON 允许前置空白，客户端仍只解析一个对象。
                yield b' \n'
                await asyncio.wait({task}, timeout=20)
            yield json.dumps({'code': task.result().code}, ensure_ascii=False)
        except HTTPException as exc:
            yield json.dumps({'detail': exc.detail}, ensure_ascii=False)
        except asyncio.TimeoutError:
            yield json.dumps({'detail': '生成超过 600 秒，请重试。'})
        finally:
            task.cancel()

    return StreamingResponse(keep_alive(), media_type='application/json', headers={
        'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no',
        'Content-Encoding': 'identity',
    })


async def _generate(data: BuildRequest) -> BuildResponse:
    """生成或修订完整的 JSON 文件清单。"""
    try:
        code = await GeneratorService().build_code(
            data.prompt.strip(),
            data.plan.strip(),
            data.current_code,
            patch=data.patch,
        )
        return BuildResponse(code=code)
    except GenerationError as exc:
        logger.warning("App generation produced unusable output: %s", exc)
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001 - surface a retryable error to the UI
        message = str(exc)
        if re.search(r'AI[ _-]*balance[ _-]*(?:is[ _-]*)?insufficient|insufficient[ _-]*AI[ _-]*balance|AI\s*余额不足', message, re.I):
            request = re.search(r'request[ _-]*id\s*[:：=]\s*([\w-]{1,128})', message, re.I)
            detail = 'AI 余额不足' + (f' (request id: {request[1]})' if request else '')
            raise HTTPException(status_code=402, detail=detail) from exc
        logger.error("App generation failed: %s", exc)
        raise HTTPException(status_code=500, detail="生成失败，请稍后重试。") from exc
