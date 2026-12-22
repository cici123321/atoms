"""HTTP surface for Alex's single-file app generation."""

import asyncio
import json
import logging
import re

import httpx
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
    partial_output: str | None = Field(default=None, max_length=200000)


class BuildResponse(BaseModel):
    code: str


@router.post("/build", response_model=BuildResponse)
async def build_app(data: BuildRequest) -> BuildResponse | StreamingResponse:
    task = asyncio.create_task(asyncio.wait_for(_generate(data), timeout=600))
    try:
        done, _ = await asyncio.wait({task}, timeout=20)
    except asyncio.CancelledError:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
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
            yield json.dumps({'detail': exc.detail, 'status': exc.status_code}, ensure_ascii=False)
        except asyncio.TimeoutError:
            yield json.dumps({'detail': '生成超过 600 秒，请重试。'})
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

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
            partial_output=data.partial_output,
        )
        return BuildResponse(code=code)
    except GenerationError as exc:
        logger.warning("App generation produced unusable output: %s", exc)
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001 - surface a retryable error to the UI
        message = str(exc)
        status = getattr(exc, 'status_code', None)
        if status == 402 or re.search(r'AI[ _-]*balance[ _-]*(?:is[ _-]*)?insufficient|insufficient[ _-]*AI[ _-]*balance|AI\s*余额不足', message, re.I):
            match = re.search(r'''request[ _-]*id["']?\s*[:：=]\s*["']?([\w-]{1,128})''', message, re.I)
            request_id = getattr(exc, 'request_id', None) or (match[1] if match else None)
            detail = 'AI 余额不足' + (f' (request id: {request_id})' if request_id else '')
            raise HTTPException(status_code=402, detail=detail) from exc
        if (isinstance(exc, (asyncio.TimeoutError, httpx.TimeoutException))
                or type(exc).__name__ == 'APITimeoutError' or status in (408, 504, 524)
                or re.search(r'timeout|timed\s*out|超时|\b(?:504|524)\b', message, re.I)):
            raise HTTPException(status_code=504, detail='上游 AI 服务响应超时，未保存不完整代码，请稍后重试。') from exc
        logger.error("App generation failed: %s", exc)
        raise HTTPException(status_code=500, detail="生成失败，请稍后重试。") from exc
