"""生码上游流式传输、截断续写和超时保活的回归测试，不调用付费 AI。"""

import asyncio
import json
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi import HTTPException
from fastapi.responses import StreamingResponse
from routers import generator as generator_router
from services import generator as generator_module
from services.aihub import AIHubService
from services.generator import GenerationError, GeneratorService


FILES = [
    {'path': 'src/App.jsx', 'content': "import React from 'react'; export default function App() { return null; }"},
    {'path': 'src/components/MainView.jsx', 'content': "import React from 'react'; export default function MainView() { return null; }"},
    {'path': 'src/styles.css', 'content': 'body { color: black; }'},
]
MANIFEST = json.dumps({'files': FILES})


class FakeStream:
    def __init__(self, text='', finish_reason='stop', *, error=None, blocked=None):
        self.text = text
        self.finish_reason = finish_reason
        self.error = error
        self.blocked = blocked
        self.closed = False
        self.started = asyncio.Event()

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        self.closed = True

    async def __aiter__(self):
        self.started.set()
        if self.blocked is not None:
            await self.blocked.wait()
        if self.error is not None:
            raise self.error
        for start in range(0, len(self.text), 13):
            yield SimpleNamespace(choices=[SimpleNamespace(
                delta=SimpleNamespace(content=self.text[start:start + 13]), finish_reason=None,
            )])
        yield SimpleNamespace(choices=[])
        yield SimpleNamespace(choices=[SimpleNamespace(
            delta=SimpleNamespace(content=None), finish_reason=self.finish_reason,
        )])


def make_service(monkeypatch, *streams):
    ai = AIHubService.__new__(AIHubService)
    ai.stream_finish_reason = None
    create = AsyncMock(side_effect=streams)
    ai.client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    monkeypatch.setattr(generator_module, 'AIHubService', lambda: ai)
    return GeneratorService(), ai, create


@pytest.mark.asyncio
async def test_new_build_uses_upstream_stream_and_preserves_json(monkeypatch):
    stream = FakeStream(MANIFEST)
    service, _, create = make_service(monkeypatch, stream)
    assert json.loads(await service.build_code('创建应用', '计划')) == {'files': FILES}
    assert create.await_count == 1
    assert create.call_args.kwargs['stream'] is True
    assert create.call_args.kwargs['max_tokens'] == 16000
    assert stream.closed


@pytest.mark.asyncio
async def test_existing_build_uses_stream_without_extra_request(monkeypatch):
    stream = FakeStream(MANIFEST)
    service, _, create = make_service(monkeypatch, stream)
    assert json.loads(await service.build_code('改色', '计划', MANIFEST)) == {'files': FILES}
    assert create.await_count == 1
    assert create.call_args.kwargs['stream'] is True
    assert stream.closed


@pytest.mark.asyncio
async def test_patch_keeps_existing_response_contract(monkeypatch):
    patch = json.dumps({'edits': [{'path': 'src/styles.css', 'search': 'black', 'replace': 'red'}]})
    service, _, create = make_service(monkeypatch, FakeStream(patch))
    assert await service.build_code('改色', '计划', MANIFEST, patch=True) == patch
    assert create.await_count == 1
    assert create.call_args.kwargs['stream'] is True


@pytest.mark.asyncio
async def test_partial_build_preserves_completed_file(monkeypatch):
    partial = '{"files":[' + json.dumps(FILES[0]) + ', {"path":"src/components/'
    rest = json.dumps({'files': FILES[1:]})
    service, _, create = make_service(monkeypatch, FakeStream(rest))
    assert json.loads(await service.build_code('创建应用', '计划', partial_output=partial)) == {'files': FILES}
    assert create.await_count == 1
    assert any('前 1 个条目' in message['content'] for message in create.call_args.kwargs['messages'])


@pytest.mark.asyncio
async def test_length_continuation_resets_finish_reason(monkeypatch):
    partial = '{"files":[' + json.dumps(FILES[0]) + ', {"path":"src/components/'
    first = FakeStream(partial, 'length')
    second = FakeStream(json.dumps({'files': FILES[1:]}), None)
    service, ai, create = make_service(monkeypatch, first, second)
    assert json.loads(await service.build_code('修改应用', '计划', MANIFEST)) == {'files': FILES}
    assert create.await_count == 2
    assert ai.stream_finish_reason is None
    assert first.closed and second.closed


@pytest.mark.asyncio
async def test_repeated_length_stops_after_one_continuation(monkeypatch):
    streams = [FakeStream('{"files":[', 'length'), FakeStream('{"files":[', 'length')]
    service, _, create = make_service(monkeypatch, *streams)
    with pytest.raises(GenerationError, match='仍超过输出上限'):
        await service.build_code('修改应用', '计划', MANIFEST)
    assert create.await_count == 2
    assert all(stream.closed for stream in streams)


@pytest.mark.asyncio
@pytest.mark.parametrize('text', ['not json', ''])
async def test_invalid_or_empty_output_is_not_returned(monkeypatch, text):
    service, _, create = make_service(monkeypatch, FakeStream(text))
    with pytest.raises(GenerationError):
        await service.build_code('创建应用', '计划')
    assert create.await_count == 1


@pytest.mark.asyncio
async def test_stream_failure_is_not_retried_or_returned_as_code(monkeypatch):
    stream = FakeStream(error=RuntimeError('120-second Proxy Read Timeout'))
    service, _, create = make_service(monkeypatch, stream)
    with pytest.raises(RuntimeError, match='Proxy Read Timeout'):
        await service.build_code('创建应用', '计划')
    assert create.await_count == 1
    assert stream.closed


@pytest.mark.asyncio
async def test_cancellation_closes_upstream_stream(monkeypatch):
    stream = FakeStream(blocked=asyncio.Event())
    service, _, _ = make_service(monkeypatch, stream)
    task = asyncio.create_task(service.build_code('创建应用', '计划'))
    await stream.started.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert stream.closed


@pytest.mark.asyncio
@pytest.mark.parametrize('error', [RuntimeError('120-second Proxy Read Timeout'), TimeoutError()])
async def test_upstream_timeout_has_actionable_error(monkeypatch, error):
    monkeypatch.setattr(generator_router, 'GeneratorService', lambda: SimpleNamespace(build_code=AsyncMock(side_effect=error)))
    with pytest.raises(HTTPException) as failure:
        await generator_router._generate(generator_router.BuildRequest(prompt='创建应用', plan='计划'))
    assert failure.value.status_code == 504
    assert 'AI 服务响应超时' in failure.value.detail


@pytest.mark.asyncio
async def test_balance_error_stays_402(monkeypatch):
    error = RuntimeError('AI balance is insufficient (request id: test-123)')
    monkeypatch.setattr(generator_router, 'GeneratorService', lambda: SimpleNamespace(build_code=AsyncMock(side_effect=error)))
    with pytest.raises(HTTPException) as failure:
        await generator_router._generate(generator_router.BuildRequest(prompt='创建应用', plan='计划'))
    assert failure.value.status_code == 402
    assert 'request id: test-123' in failure.value.detail


@pytest.mark.asyncio
@pytest.mark.parametrize('fail', [False, True])
async def test_build_keepalive_returns_one_json_object(monkeypatch, fail):
    release = asyncio.Event()

    async def generate(_):
        await release.wait()
        if fail:
            raise HTTPException(status_code=504, detail='AI 服务响应超时')
        return generator_router.BuildResponse(code=MANIFEST)

    original_wait = asyncio.wait

    async def quick_wait(tasks, *, timeout):
        return await original_wait(tasks, timeout=0.001)

    monkeypatch.setattr(generator_router, '_generate', generate)
    monkeypatch.setattr(generator_router.asyncio, 'wait', quick_wait)
    response = await generator_router.build_app(generator_router.BuildRequest(prompt='创建应用', plan='计划'))
    assert isinstance(response, StreamingResponse)
    assert response.headers['x-accel-buffering'] == 'no'
    assert response.headers['content-encoding'] == 'identity'
    assert await anext(response.body_iterator) == b' \n'
    release.set()
    parts = [part async for part in response.body_iterator]
    result = json.loads(''.join(part.decode() if isinstance(part, bytes) else part for part in parts))
    assert result == ({'detail': 'AI 服务响应超时'} if fail else {'code': MANIFEST})


@pytest.mark.asyncio
async def test_real_openai_sdk_sends_stream_flag(monkeypatch):
    import httpx
    from openai import AsyncOpenAI

    requests = []

    def handle(request):
        requests.append(json.loads(request.content))
        chunks = []
        for text, reason in [(MANIFEST[:30], None), (MANIFEST[30:], None), ('', 'stop')]:
            chunk = {'id': 'test', 'object': 'chat.completion.chunk', 'created': 0, 'model': 'test',
                     'choices': [{'index': 0, 'delta': {'content': text}, 'finish_reason': reason}]}
            chunks.append('data: ' + json.dumps(chunk) + '\n\n')
        return httpx.Response(200, headers={'content-type': 'text/event-stream'},
                              content=''.join(chunks) + 'data: [DONE]\n\n')

    async with AsyncOpenAI(api_key='test-only', base_url='https://ai.test/v1', max_retries=0,
                           http_client=httpx.AsyncClient(transport=httpx.MockTransport(handle))) as client:
        ai = AIHubService.__new__(AIHubService)
        ai.client = client
        ai.stream_finish_reason = None
        monkeypatch.setattr(generator_module, 'AIHubService', lambda: ai)
        assert json.loads(await GeneratorService().build_code('创建应用', '计划')) == {'files': FILES}
    assert len(requests) == 1
    assert requests[0]['stream'] is True
    assert requests[0]['max_tokens'] == 16000
