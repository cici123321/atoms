import { client } from '@/lib/api';
import { createMessage, updateMessage, updateProject } from '@/lib/projects';
import type { Project, ProjectMessage, ProjectStatus } from '@/lib/types';

const IRIS_MODEL = 'deepseek-v4-pro';
const ALEX_MODEL = 'claude-opus-5';

const IRIS_PROMPT = `你是 Iris，AtomsDemo 平台的规划师。用户会用一句中文描述想构建的网页应用，你负责给出简短、可直接执行的构建计划。

要求：
- 中文纯文本，总长度不超过 180 字。
- 严格分为两个小节：
## 功能列表
- 3 到 5 条，每条一句话，写清核心交互与状态。
## 技术要点
- 3 到 4 条，说明数据结构、关键交互实现与界面要点。
- 不要提问，不要寒暄，不要输出代码。`;

const ALEX_PROMPT = `你是 Alex，AtomsDemo 平台的工程师。根据用户想法和 Iris 的计划，输出一个可直接运行的单文件网页应用。

硬性要求：
1. 只输出 HTML 文档本身：从 <!DOCTYPE html> 开始，以 </html> 结束；不要 Markdown 代码围栏，不要任何解释文字。
2. CSS 写在 <style> 中，JavaScript 写在 <script> 中，全部内联。
3. 禁止任何外部资源（CDN、外链字体、图片、脚本），禁止 localStorage、sessionStorage、cookie。
4. 浅色主题、中文文案，桌面与手机宽度下都可用；交互必须真实生效，不要死按钮。
5. 为保证一次输出完整，代码控制在 350 行以内，聚焦核心交互。

视觉要求：克制的浅色背景、清晰的层级、圆角卡片、按钮文字与背景高对比，标题使用无衬线字体栈。`;

export type RunEvent =
  | { type: 'message'; message: ProjectMessage }
  | { type: 'message-patch'; id: number; patch: Partial<ProjectMessage> }
  | { type: 'project-patch'; patch: Partial<Project> }
  | { type: 'preview'; code: string };

export interface RunInput {
  project: Project;
  prompt: string;
  currentCode: string | null;
  emit: (event: RunEvent) => void;
  /** False when the user message is already persisted (e.g. resuming a run). */
  recordUserMessage?: boolean;
}

function errorText(error: unknown): string {
  const anyError = error as { data?: { detail?: string }; response?: { data?: { detail?: string } }; message?: string };
  return (
    anyError?.data?.detail ||
    anyError?.response?.data?.detail ||
    anyError?.message ||
    '生成过程中出现未知错误'
  );
}

/** Keep only the first complete HTML document from a model response. */
export function normalizeHtml(raw: string): string | null {
  let text = (raw || '').trim();
  if (!text) return null;

  const fence = text.match(/```(?:html)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();

  const start = text.search(/<!DOCTYPE html|<html[\s>]/i);
  if (start > 0) text = text.slice(start);

  const end = text.toLowerCase().lastIndexOf('</html>');
  if (end === -1) return null;
  text = text.slice(0, end + '</html>'.length);

  if (!/<body[\s>]/i.test(text)) return null;
  return text;
}

async function streamHtml(
  prompt: string,
  plan: string,
  onText: (text: string) => void,
): Promise<string> {
  let buffer = '';
  const result = await client.ai.gentxt({
    messages: [
      { role: 'system', content: ALEX_PROMPT },
      { role: 'user', content: `用户想法：${prompt}\n\nIris 的构建计划：\n${plan}` },
    ],
    model: ALEX_MODEL,
    stream: true,
    timeout: 420_000,
    onChunk: (chunk) => {
      buffer += chunk.content ?? '';
      onText(buffer);
    },
  });
  return result?.content || buffer;
}

async function requestBuild(
  project: Project,
  prompt: string,
  plan: string,
  currentCode: string | null,
): Promise<string> {
  const response = (await client.apiCall.invoke({
    url: '/api/v1/generator/build',
    method: 'POST',
    data: { prompt, plan, current_code: currentCode },
    options: { timeout: 600_000 },
  })) as { code?: string; data?: { code?: string } };
  const code = response?.data?.code ?? response?.code;
  if (!code) throw new Error('工程师没有返回可用的页面代码');
  return code;
}

/**
 * Runs Iris (plan, streamed) and Alex (single-file app), persisting every step.
 * Returns true when the project ends in the completed state.
 */
export async function runAgentFlow({ project, prompt, currentCode, emit, recordUserMessage = true }: RunInput): Promise<boolean> {
  const fail = async (message: ProjectMessage, reason: string) => {
    await updateMessage(message.id, { status: 'failed', error: reason });
    emit({ type: 'message-patch', id: message.id, patch: { status: 'failed', error: reason } });
    await updateProject(project.id, { status: 'failed' });
    emit({ type: 'project-patch', patch: { status: 'failed' } });
  };

  // Mark the project as generating for the whole run so cards show a live status.
  await updateProject(project.id, { status: 'generating' });
  emit({ type: 'project-patch', patch: { status: 'generating' } });

  if (recordUserMessage) {
    const userMessage = await createMessage({
      projectId: project.id,
      role: 'user',
      content: prompt,
      status: 'completed',
    });
    emit({ type: 'message', message: userMessage });
  }

  // Iris｜规划师 — streamed plan.
  const irisMessage = await createMessage({
    projectId: project.id,
    role: 'iris',
    content: '',
    status: 'thinking',
  });
  emit({ type: 'message', message: irisMessage });

  let plan = '';
  try {
    let buffer = '';
    const result = await client.ai.gentxt({
      messages: [
        { role: 'system', content: IRIS_PROMPT },
        { role: 'user', content: `用户想法：${prompt}` },
      ],
      model: IRIS_MODEL,
      stream: true,
      timeout: 180_000,
      onChunk: (chunk) => {
        buffer += chunk.content ?? '';
        emit({
          type: 'message-patch',
          id: irisMessage.id,
          patch: { content: buffer, status: 'generating' },
        });
      },
    });
    plan = (result?.content || buffer).trim();
    if (!plan) throw new Error('规划师没有返回内容，请重试。');
    await updateMessage(irisMessage.id, { content: plan, status: 'completed' });
    emit({ type: 'message-patch', id: irisMessage.id, patch: { content: plan, status: 'completed' } });
  } catch (error) {
    await fail(irisMessage, errorText(error));
    return false;
  }

  // Alex｜工程师 — one self-contained HTML file.
  const alexMessage = await createMessage({
    projectId: project.id,
    role: 'alex',
    content: '',
    status: 'thinking',
  });
  emit({ type: 'message', message: alexMessage });

  try {
    let code: string | null = null;

    if (currentCode) {
      // Refinement of an existing app needs the full file as context.
      emit({ type: 'message-patch', id: alexMessage.id, patch: { status: 'generating' } });
      code = normalizeHtml(await requestBuild(project, prompt, plan, currentCode));
      emit({ type: 'message-patch', id: alexMessage.id, patch: { content: code ?? '' } });
    } else {
      let streamed = '';
      try {
        const raw = await streamHtml(prompt, plan, (text) => {
          streamed = text;
          emit({
            type: 'message-patch',
            id: alexMessage.id,
            patch: { content: text, status: 'generating' },
          });
        });
        code = normalizeHtml(raw) ?? normalizeHtml(streamed);
      } catch {
        // Streaming can fail or be capped; the backend route has a larger budget.
        code = null;
      }

      if (!code) {
        emit({ type: 'message-patch', id: alexMessage.id, patch: { status: 'generating' } });
        code = normalizeHtml(await requestBuild(project, prompt, plan, null));
        emit({ type: 'message-patch', id: alexMessage.id, patch: { content: code ?? '' } });
      }
    }

    if (!code) throw new Error('生成的页面不完整，请重试。');

    await updateMessage(alexMessage.id, { content: code, status: 'completed' });
    emit({ type: 'message-patch', id: alexMessage.id, patch: { content: code, status: 'completed' } });
    emit({ type: 'preview', code });

    const status: ProjectStatus = 'completed';
    await updateProject(project.id, { plan, code, status });
    emit({ type: 'project-patch', patch: { plan, code, status } });
    return true;
  } catch (error) {
    await fail(alexMessage, errorText(error));
    return false;
  }
}
