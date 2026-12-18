"""Alex's engineering step: turn a prompt plus a plan into one runnable HTML file."""

import logging
import re

from schemas.aihub import ChatMessage, GenTxtRequest
from services.aihub import AIHubService

logger = logging.getLogger(__name__)

CODE_MODEL = "claude-opus-5"
CODE_MAX_TOKENS = 16000

CODE_SYSTEM_PROMPT = """你是 Alex，AtomsDemo 平台的工程师。
你会收到用户的一句话想法和 Iris 的构建计划，需要交付一个可以直接运行的单文件网页应用。

硬性约束：
1. 只输出一个完整的 HTML 文档，从 <!DOCTYPE html> 开始，以 </html> 结束；不要输出解释，不要使用 Markdown 代码围栏。
2. CSS 写在 <style> 中，JavaScript 写在 <script> 中，全部内联。
3. 禁止引用任何外部资源：不允许 CDN、外链字体、外链图片、外链脚本或任何 http(s) 资源。
4. 禁止使用 localStorage、sessionStorage、cookie、IndexedDB；应用状态只保存在 JavaScript 变量中。
5. 界面使用浅色主题与中文文案，桌面和手机宽度下都必须可用。
6. 交互必须真实生效：按钮、输入、计时、增删改等行为都要真正工作，不能出现占位或死按钮。

视觉要求：克制的浅色背景、清晰的层级、圆角卡片、按钮文字与背景保持高对比度，标题使用无衬线字体栈。"""

REFINE_SYSTEM_PROMPT = """你是 Alex，AtomsDemo 平台的工程师。
用户已经有了一个可运行的单文件网页应用，现在提出新的修改要求。你需要输出修改后的完整应用。

硬性约束：
1. 只输出一个完整的 HTML 文档，从 <!DOCTYPE html> 开始，以 </html> 结束；不要输出解释，不要使用 Markdown 代码围栏。
2. 以「当前版本」为基础修改：保留已有功能与视觉风格，只调整本次要求涉及的部分。
3. CSS 写在 <style> 中，JavaScript 写在 <script> 中，全部内联；禁止任何 CDN、外链字体、外链图片、外链脚本。
4. 禁止使用 localStorage、sessionStorage、cookie、IndexedDB；应用状态只保存在 JavaScript 变量中。
5. 界面使用浅色主题与中文文案，桌面和手机宽度下都必须可用，交互必须真实生效。"""


class GenerationError(RuntimeError):
    """Raised when the model output cannot produce a runnable page."""


class GeneratorService:
    def __init__(self) -> None:
        self.ai = AIHubService()

    async def build_code(self, prompt: str, plan: str, current_code: str | None = None) -> str:
        if current_code and current_code.strip():
            messages = [
                ChatMessage(role="system", content=REFINE_SYSTEM_PROMPT),
                ChatMessage(
                    role="user",
                    content=(
                        f"新要求：{prompt}\n\n修订计划：\n{plan}\n\n"
                        f"当前版本：\n{current_code.strip()}"
                    ),
                ),
            ]
            temperature = 0.3
        else:
            messages = [
                ChatMessage(role="system", content=CODE_SYSTEM_PROMPT),
                ChatMessage(
                    role="user",
                    content=f"用户想法：{prompt}\n\nIris 的构建计划：\n{plan}",
                ),
            ]
            temperature = 0.4

        request = GenTxtRequest(
            messages=messages,
            model=CODE_MODEL,
            max_tokens=CODE_MAX_TOKENS,
            temperature=temperature,
        )
        response = await self.ai.gentxt(request)
        return self.extract_html(response.content or "")

    @staticmethod
    def extract_html(raw: str) -> str:
        """Pull a single self-contained HTML document out of the model output."""
        text = raw.strip()
        fenced = re.search(r"```(?:html)?\s*(.*?)```", text, re.DOTALL | re.IGNORECASE)
        if fenced:
            text = fenced.group(1).strip()

        start = re.search(r"<!DOCTYPE html|<html[\s>]", text, re.IGNORECASE)
        if start:
            text = text[start.start():]
        end = text.lower().rfind("</html>")
        if end == -1:
            raise GenerationError("生成的页面不完整（缺少 </html> 结尾），请重试。")
        text = text[: end + len("</html>")]

        if "<body" not in text.lower():
            raise GenerationError("生成的页面缺少 body 内容，请重试。")
        return text
