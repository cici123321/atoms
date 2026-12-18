"""Alex 的多文件工程生成与增量修订。"""
import json
import re

from schemas.aihub import ChatMessage, GenTxtRequest
from services.aihub import AIHubService

CODE_MODEL = 'claude-opus-5'
CODE_MAX_TOKENS = 16000
CODE_SYSTEM_PROMPT = '''你是 Alex，依据 Iris 的计划生成可直接本地打开的网页工程。
只输出合法 JSON，正确转义换行和引号，不要围栏或解释。默认只生成这三个文件：
{"files":[{"path":"index.html","content":"..."},{"path":"styles.css","content":"..."},{"path":"app.js","content":"..."}]}
最多4个文件，每个文件建议不超过200行。index.html 必须是完整 HTML，head 中放 <link rel="stylesheet" href="styles.css">，body 末尾放 <script src="app.js"></script>。全部样式和逻辑分别写到样式表和普通脚本中。禁止 CDN、外部依赖、模块、网络请求和 localStorage，只用 JS 变量保存状态。浅色中文响应式布局，交互真实可用。
修订时保留原功能和风格，当前版本可能是旧单页 HTML 或文件清单，始终返回修改后的完整 JSON 工程。'''
PATCH_PROMPT = '''你是 Alex，只修改用户指定的部分。只输出合法 JSON，不要解释、围栏或完整文件：
{"edits":[{"path":"styles.css","search":"原文片段","replace":"替换片段"}]}
依据 Iris 的计划，仅编辑当前工程已存在的文件。逐条应用，每条 search 必须精确复制该文件中唯一存在的非空原文片段，保留空格、缩进和换行，必要时加入上下文。replace 是替换后的局部文本，删除时为空字符串。正确转义 JSON，尽量让补丁不超过40行。禁止新增 CDN、网络请求、外部依赖和 localStorage。'''


class GenerationError(RuntimeError):
    """输出无法用于预览。"""


def validate_manifest(raw: str) -> str:
    start = re.search(r'\{\s*"files"\s*:', raw)
    try:
        data, _ = json.JSONDecoder(strict=False).raw_decode(raw, start.start() if start else 0)
    except json.JSONDecodeError as exc:
        raise GenerationError('生成的工程内容被截断或格式不正确，请简化需求后重试。') from exc
    files = data.get('files') if isinstance(data, dict) else None
    if not isinstance(files, list) or not 3 <= len(files) <= 4:
        raise GenerationError('文件清单应包含 3 至 4 个文件，请重试。')
    paths = set()
    for file in files:
        if not isinstance(file, dict):
            raise GenerationError('文件格式不正确，请重试。')
        path, content = file.get('path'), file.get('content')
        if not isinstance(path, str) or not path or path in paths or not isinstance(content, str) or not content.strip():
            raise GenerationError('文件名重复或内容为空，请重试。')
        paths.add(path)
    if not {'index.html', 'styles.css', 'app.js'} <= paths:
        raise GenerationError('缺少必要的工程文件，请重试。')
    return json.dumps({'files': files}, ensure_ascii=False)


class GeneratorService:
    def __init__(self) -> None:
        self.ai = AIHubService()

    async def build_code(self, prompt: str, plan: str, current_code: str | None = None, *, patch: bool = False) -> str:
        if patch and not current_code:
            raise GenerationError('缺少补丁对应的原始工程。')
        context = f'用户要求：{prompt}\nIris 的计划：{plan}'
        if current_code:
            context += f'\n当前版本：\n{current_code}'
        request = GenTxtRequest(
            messages=[ChatMessage(role='system', content=PATCH_PROMPT if patch else CODE_SYSTEM_PROMPT),
                      ChatMessage(role='user', content=context)],
            model=CODE_MODEL, max_tokens=CODE_MAX_TOKENS,
            temperature=0.3 if current_code else 0.4,
        )
        response = await self.ai.gentxt(request)
        # 新建时此接口已经是流式生成的唯一补试。
        if current_code and response.finish_reason == 'length':
            request.messages.append(ChatMessage(role='user', content='上次输出被截断，请精简并重新输出完整的请求格式，不要续写。'))
            response = await self.ai.gentxt(request)
        if response.finish_reason == 'length':
            raise GenerationError('输出重试后仍被截断，请拆分需求后重试。')
        raw = (response.content or '').strip()
        # 由前端对照同一份原始文件校验整个补丁，格式无效也走统一回退。
        return (raw or '{}') if patch else validate_manifest(raw)
