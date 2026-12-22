"""Alex 的多文件工程生成与增量修订。"""
import json
import re

from schemas.aihub import ChatMessage, GenTxtRequest, GenTxtResponse
from services.aihub import AIHubService

CODE_MODEL = 'claude-opus-5'
CODE_MAX_TOKENS = 16000
CODE_SYSTEM_PROMPT = '''你是 Alex，依据 Iris 的计划生成可直接本地打开的网页工程。
只输出合法 JSON，正确转义换行和引号，不要围栏或解释。默认只生成这三个文件：
{"files":[{"path":"index.html","content":"..."},{"path":"styles.css","content":"..."},{"path":"app.js","content":"..."}]}
最多4个文件，每个文件建议不超过200行。index.html 必须是完整 HTML，head 中放 <link rel="stylesheet" href="styles.css">，body 末尾放 <script src="app.js"></script>。全部样式和逻辑分别写到样式表和普通脚本中。禁止 CDN、外部依赖、模块、网络请求和 localStorage，只用 JS 变量保存状态。浅色中文响应式布局，交互真实可用。
修订时保留原功能和风格，当前版本可能是旧单页 HTML 或文件清单，始终返回修改后的完整 JSON 工程。'''
REACT_PROMPT = '''你是 Alex，生成中文响应式 React 18 + Vite 应用，使用 Hooks 管理交互。只输出合法 JSON，正确转义，不要围栏或解释：
{"files":[{"path":"src/App.jsx","content":"..."},{"path":"src/components/MainView.jsx","content":"..."},{"path":"src/styles.css","content":"..."}]}
平台自动提供 package.json、index.html 和 src/main.jsx，入口会挂载默认导出的 App 并引入样式，不要返回这三个文件。App 必须导入使用至少一个 src/components/ 下独立 JSX 业务组件。可添加 src 下的 .js 工具模块。每个 JSX 文件都 import React from 'react'，只用 React 和相对路径静态 import/export，显式扩展名。样式集中在 src/styles.css。禁止其他依赖、网络请求、CDN、外部资源、动态导入、localStorage。保留原功能和无关样式，每文件建议不超过200行。'''

PATCH_PROMPT = '''你是 Alex，只修改用户指定的部分。只输出合法 JSON，不要解释、围栏或完整文件：
{"edits":[{"path":"styles.css","search":"原文片段","replace":"替换片段"}]}
依据 Iris 的计划，仅编辑当前工程已存在的文件。逐条应用，每条 search 必须精确复制该文件中唯一存在的非空原文片段，保留空格、缩进和换行，必要时加入上下文。replace 是替换后的局部文本，删除时为空字符串。正确转义 JSON，尽量让补丁不超过40行。禁止新增 CDN、网络请求、外部依赖和 localStorage。'''


class GenerationError(RuntimeError):
    """输出无法用于预览。"""


def validate_manifest(raw: str, react: bool = True) -> str:
    start = re.search(r'\{\s*"files"\s*:', raw)
    try:
        data, _ = json.JSONDecoder(strict=False).raw_decode(raw, start.start() if start else 0)
    except json.JSONDecodeError as exc:
        raise GenerationError('生成的工程内容被截断或格式不正确，请简化需求后重试。') from exc
    files = data.get('files') if isinstance(data, dict) else None
    if not isinstance(files, list) or not files:
        raise GenerationError('文件清单为空，请重试。')
    paths = set()
    for file in files:
        if not isinstance(file, dict):
            raise GenerationError('文件格式不正确，请重试。')
        path, content = file.get('path'), file.get('content')
        if isinstance(path, str):
            path = file['path'] = re.sub(r'^(?:\./)+', '', path)
        if not isinstance(path, str) or not path or path in paths or not isinstance(content, str) or not content.strip():
            raise GenerationError('文件名重复或内容为空，请重试。')
        paths.add(path)
    if react:
        has_css = any(path.startswith('src/') and path.endswith('.css') for path in paths)
        if 'src/App.jsx' not in paths or not has_css or not any(
            path.startswith('src/components/') and path.endswith('.jsx') for path in paths
        ):
            raise GenerationError('React 工程缺少 App、独立组件或样式表，请重试。')
    elif not {'index.html', 'styles.css', 'app.js'} <= paths:
        raise GenerationError('缺少必要的工程文件，请重试。')
    return json.dumps({'files': files}, ensure_ascii=False)


def completed_items(raw: str, key: str) -> list[dict]:
    """仅保留数组中完整解码的对象，不补写被截断的字符串。"""
    start = re.search(r'\{\s*"' + key + r'"\s*:\s*\[\s*', raw)
    if not start:
        return []
    decoder = json.JSONDecoder()
    items = []
    pos = start.end()
    while pos < len(raw):
        try:
            item, end = decoder.raw_decode(raw, pos)
        except json.JSONDecodeError:
            break
        fields = ('path', 'content') if key == 'files' else ('path', 'search', 'replace')
        if not isinstance(item, dict) or not all(isinstance(item.get(k), str) for k in fields):
            return []
        if not item['path'] or not item[fields[1]]:
            return []
        items.append(item)
        separator = re.match(r'\s*,\s*', raw[end:])
        if not separator:
            break
        pos = end + separator.end()
    return items


def merge_items(items: list[dict], raw: str, key: str) -> str:
    tail = raw.strip()
    if tail.startswith('```') and tail.endswith('```'):
        tail = re.sub(r'^```(?:json)?\s*', '', tail[:-3], flags=re.I).strip()
    try:
        data = json.loads(tail)
    except json.JSONDecodeError as exc:
        raise GenerationError('续写结果不是完整 JSON，原版本未更改。') from exc
    rest = data.get(key) if isinstance(data, dict) else None
    if not isinstance(rest, list) or not rest:
        raise GenerationError('续写未返回剩余内容，请重试。')
    merged = list(items)
    for entry in rest:
        if not isinstance(entry, dict):
            raise GenerationError('续写条目格式不正确，请重试。')
        if entry in merged:
            continue
        if key == 'files' and any(prev['path'] == entry.get('path') for prev in items):
            raise GenerationError('续写返回了冲突的文件，原版本未更改。')
        merged.append(entry)
    return json.dumps({key: merged}, ensure_ascii=False)


class GeneratorService:
    def __init__(self) -> None:
        self.ai = AIHubService()

    async def _collect(self, request: GenTxtRequest) -> GenTxtResponse:
        chunks = [text async for text in self.ai.gentxt_stream(request)]
        content = ''.join(chunks)
        # 上游错误可能分散在多个片段中，不把错误页或错误消息交给补丁解析器。
        stripped = content.lstrip()
        if re.search(r'(?:^|\n)\s*\[ERROR\]', stripped, re.I) or stripped.startswith(('<', 'Error:')):
            raise RuntimeError(stripped[-2048:])
        if re.search(r'\bProxy Read Timeout\b|\bAI balance (?:is )?insufficient\b', stripped, re.I) and not stripped.startswith(('{', '```')):
            raise RuntimeError(stripped[:2048])
        if stripped.startswith('{'):
            try:
                payload = json.loads(stripped)
            except json.JSONDecodeError:
                payload = None
            if isinstance(payload, dict) and ('error' in payload or 'detail' in payload):
                raise RuntimeError(stripped[:2048])
        if self.ai.stream_finish_reason != 'length' and not re.search(r'\{\s*"(?:files|edits)"\s*:', stripped):
            raise RuntimeError(stripped[:2048] or '上游未返回生成内容')
        return GenTxtResponse(content=content, model=request.model, finish_reason=self.ai.stream_finish_reason)

    async def build_code(self, prompt: str, plan: str, current_code: str | None = None, *, patch: bool = False, partial_output: str | None = None) -> str:
        if patch and not current_code:
            raise GenerationError('缺少补丁对应的原始工程。')
        context = f'用户要求：{prompt}\nIris 的计划：{plan}'
        if current_code:
            context += f'\n当前版本：\n{current_code}'
        react = not current_code or '"src/App.jsx"' in current_code
        system = REACT_PROMPT if react else CODE_SYSTEM_PROMPT
        if patch:
            system = PATCH_PROMPT
            if react:
                system = system.replace('"styles.css"', '"src/styles.css"') + '仅修改 src 内业务组件和样式，不修改 main.jsx、入口 HTML 和依赖。保留 React 导入和组件关系。'
        if react:
            system += '''\n如用户要求持久化、后台、待办、CRUD 或当前工程已接入 useRecords，必须在 src/App.jsx 内 import { useRecords } from './records.js'; 顶层使用 const {items,loading,error,reload,create,update,remove}=useRecords('todos'); 集合名用英文业务标识，已有名称不改变。模块由平台提供，不生成或修改它、后端或配置。items 为已有数据数组，各项含数字 id 和业务字段。通过平台提供的数据能力持久化保存，首次打开从后台加载；刷新预览或关闭后重新打开同一项目，沿用原有集合并读取已有数据，不初始化覆盖或清空。提供新增、查询、编辑、状态切换和删除，分别 await create({title,completed:false})、update(id,{title})、update(id,{completed:true})、remove(id)，返回布尔成功值，成功再清空输入。展示 loading、error 和重试 onClick={reload}，提交中禁用，不用模拟数据。所有文件路径相对前端根目录。'''
        request = GenTxtRequest(
            messages=[ChatMessage(role='system', content=system),
                      ChatMessage(role='user', content=context)],
            model=CODE_MODEL, max_tokens=CODE_MAX_TOKENS, stream=True,
            temperature=0.3 if current_code else 0.4,
        )
        key = 'edits' if patch else 'files'
        # 新建工程由流式请求提供首段；修改工程在此发起第一轮。
        if current_code:
            response = await self._collect(request)
            partial_output = response.content if response.finish_reason == 'length' else None
        if not current_code or partial_output is not None:
            items = completed_items(partial_output or '', key)
            if items:
                request.messages.extend([
                    ChatMessage(role='assistant', content=partial_output),
                    ChatMessage(role='user', content=(
                        f'上一次输出被截断。前 {len(items)} 个条目已完整保留，禁止重复。'
                        f'只返回剩余条目组成的新 JSON 对象，根键仍为 {key}。从第一个不完整条目开头重新写完整该条目，'
                        '并完成其余内容，保持已有组件接口和路径一致。精简冗余样式和示例数据，不省略功能。'
                    )),
                ])
            else:
                request.messages.append(ChatMessage(role='user', content='上次未获得完整条目。紧凑输出，减少重复代码、样式和示例数据，优先完整实现功能并闭合 JSON。'))
            response = await self._collect(request)
            if response.finish_reason == 'length':
                raise GenerationError('本次生成仍超过输出上限，未保存不完整内容。请分步添加功能。')
            raw = merge_items(items, response.content or '', key) if items else (response.content or '').strip()
        else:
            raw = (response.content or '').strip()
        # 由前端对照同一份原始文件校验整个补丁，格式无效也走统一回退。
        return (raw or '{}') if patch else validate_manifest(raw, react)
