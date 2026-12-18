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

const ALEX_PROMPT = `你是 Alex，依据 Iris 的计划生成可以直接本地打开的中文浅色响应式网页工程，交互必须有效。
只输出合法 JSON，正确转义换行和双引号，不要围栏或解释，默认只生成三个文件：
{"files":[{"path":"index.html","content":"..."},{"path":"styles.css","content":"..."},{"path":"app.js","content":"..."}]}
最多 4 个文件，每个建议不超过 200 行，保持简洁，优先保证输出完整。index.html 是完整 HTML，在 head 放 <link rel="stylesheet" href="styles.css">，body 末尾放 <script src="app.js"></script>。全部样式、逻辑分别放入样式表和普通脚本。禁止 CDN、外部资源、模块、网络请求和 localStorage，状态仅用 JS 变量保存。`;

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

import { balanceIssue } from '@/lib/balanceIssue';

function errorText(error: unknown): string {
  if (typeof error === 'string') return error;
  const failure = error as { data?: { detail?: unknown }; response?: { status?: number; data?: { detail?: unknown } }; message?: string };
  const detail = failure?.response?.data?.detail ?? failure?.data?.detail;
  if (typeof detail === 'string' && detail) return detail;
  if (failure?.response?.status === 402) return 'AI 余额不足';
  return failure?.message || '生成过程中出现未知错误';
}

import { applyEdits, ManifestSyntaxError, parseManifest, readProject } from '@/lib/sourceFiles';

function truncated(value: unknown) {
  return (value as { finish_reason?: string } | undefined)?.finish_reason === 'length';
}

async function streamManifest(
  prompt: string,
  plan: string,
  onText: (text: string) => void,
): Promise<string> {
  let buffer = '';
  let cut = false;
  const result = await client.ai.gentxt({
    messages: [
      { role: 'system', content: ALEX_PROMPT },
      { role: 'user', content: `用户想法：${prompt}\n\nIris 的构建计划：\n${plan}` },
    ],
    model: ALEX_MODEL,
    stream: true,
    timeout: 600_000,
    onChunk: (chunk) => {
      cut ||= truncated(chunk);
      buffer += chunk.content ?? '';
      onText(buffer);
    },
  });
  return cut || truncated(result) ? '' : result?.content || buffer;
}

async function requestBuild(
  prompt: string,
  plan: string,
  currentCode: string | null,
  patch = false,
): Promise<string> {
  const response = (await client.apiCall.invoke({
    url: '/api/v1/generator/build',
    method: 'POST',
    data: { prompt, plan, current_code: currentCode, patch },
    options: { timeout: 600_000 },
  })) as { code?: string; detail?: string; data?: { code?: string; detail?: string } };
  const detail = response?.data?.detail ?? response?.detail;
  if (detail) throw new Error(detail);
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

  const files = readProject(currentCode).files;
  const planner = currentCode
    ? `你是 Iris，规划本次增量修改。用不超过180字的中文纯文本，先在「## 需修改的文件」下列出本次实际需要修改的文件名及原因，再在「## 修改计划」下说明最小改动，保留无关功能。只能从这些文件选择：${files.map(file => file.path).join('、')}。不要输出代码。`
    : IRIS_PROMPT;
  let plan = '';
  try {
    let buffer = '';
    const result = await client.ai.gentxt({
      messages: [
        { role: 'system', content: planner },
        { role: 'user', content: `用户想法：${prompt}` },
      ],
      model: IRIS_MODEL,
      stream: true,
      timeout: 600_000,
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
    // 流式请求正常结束也可能只返回半份清单。仅对此类解析失败补救一次。
    let code = '';
    if (!currentCode) {
      let streamed: string | undefined;
      try {
        streamed = await streamManifest(prompt, plan, content => {
          emit({ type: 'message-patch', id: alexMessage.id, patch: { content, status: 'generating' } });
        });
      } catch (error) {
        if (balanceIssue(errorText(error))) throw error;
      }
      if (streamed) {
        try {
          code = JSON.stringify({ files: parseManifest(streamed) });
        } catch (error) {
          if (!(error instanceof ManifestSyntaxError)) throw error;
        }
      }
    }
    let activity = '';
    const progress = (content: string) => emit({ type: 'message-patch', id: alexMessage.id, patch: { content, status: 'generating' } });
    if (currentCode) {
      progress('正在生成增量补丁…');
      // 网络、余额或重试耗尽的错误直接显示，不额外发起全量请求。
      const raw = await requestBuild(prompt, plan, JSON.stringify({ files }), true);
      try {
        const patch = JSON.parse(raw);
        if (Object.keys(patch).length !== 1) throw new Error('补丁格式不正确');
        const updated = applyEdits(files, patch.edits);
        if (files.length === 1) {
          if (!/^\s*</.test(currentCode) || !/^\s*</.test(updated[0].content)) throw new Error('单页格式无效');
          code = updated[0].content;
        } else {
          code = JSON.stringify({ files: parseManifest(JSON.stringify({ files: updated })) });
        }
        activity = JSON.stringify(patch, null, 2);
      } catch {
        progress('补丁未通过校验，已放弃整批修改，正在从原版本全量重新生成…');
        activity = '补丁未通过校验，已从原版本全量重新生成。';
      }
    } else if (!code) {
      progress('未收到完整工程，正在使用更长的输出重新生成…');
    }
    if (!code) {
      const raw = await requestBuild(prompt, plan, currentCode);
      code = JSON.stringify({ files: parseManifest(raw) });
    }

    const status: ProjectStatus = 'completed';
    await updateProject(project.id, { plan, code, status });
    emit({ type: 'project-patch', patch: { plan, code, status } });
    emit({ type: 'preview', code });
    const content = activity || code;
    await updateMessage(alexMessage.id, { content, status: 'completed' });
    emit({ type: 'message-patch', id: alexMessage.id, patch: { content, status: 'completed' } });
    return true;
  } catch (error) {
    await fail(alexMessage, errorText(error));
    return false;
  }
}
