import { client } from '@/lib/api';
import { dataGuide, frontendOnly, isSplit } from './dataProject';
import type { SourceFile } from './sourceFiles';

function requireData(files: SourceFile[], prompt: string, existing: boolean) {
  if ((existing || /持久化|后台接口|后端接口|数据库|云端存储|persisten|database/i.test(prompt)) && !isSplit(files)) {
    throw new ManifestSyntaxError('未接入后台数据接口，请重试。');
  }
  return files;
}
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
- 3 到 4 条，说明 React 组件拆分、状态归属、关键交互与样式。
- 不要提问，不要寒暄，不要输出代码。`;

const ALEX_PROMPT = `你是 Alex，根据 Iris 的计划构建可运行的中文响应式 React 18 + Vite 应用。只输出合法 JSON，正确转义，禁止围栏、解释或占位符：
{"files":[{"path":"src/App.jsx","content":"..."},{"path":"src/components/MainView.jsx","content":"..."},{"path":"src/styles.css","content":"..."}]}
平台自动提供 package.json、index.html 和 src/main.jsx（挂载默认导出的 App 并引入 src/styles.css），不要输出这三个文件。App.jsx 必须实际导入使用至少一个 src/components/ 下独立的 JSX 业务组件，按功能拆分，可添加 src 下的 .js 工具模块。每个 JSX 文件都 import React from 'react'，只使用 React、Hooks、静态相对路径 import/export，显式扩展名。样式集中在 src/styles.css。禁止其他依赖、CDN、外部资源、动态导入、网络请求和 localStorage。状态用 React 管理，交互完整，文件建议不超过 200 行。`;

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
): Promise<{ text: string; cut: boolean }> {
  let buffer = '';
  let cut = false;
  const result = await client.ai.gentxt({
    messages: [
      { role: 'system', content: ALEX_PROMPT + '\n' + dataGuide },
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
  return { text: result?.content || buffer, cut: cut || truncated(result) };
}

async function requestBuild(
  prompt: string,
  plan: string,
  currentCode: string | null,
  patch = false,
  partialOutput?: string,
): Promise<string> {
  const response = (await client.apiCall.invoke({
    url: '/api/v1/generator/build',
    method: 'POST',
    data: { prompt, plan, current_code: currentCode, patch, partial_output: partialOutput },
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

  const stored = readProject(currentCode).files;
  const persistent = isSplit(stored);
  const files = persistent ? frontendOnly(stored) : stored;
  const contextCode = persistent ? JSON.stringify({ files: files.filter(file => file.path !== 'src/records.js') }) : currentCode;
  const planner = currentCode
    ? `你是 Iris，规划本次增量修改。用不超过180字的中文纯文本，先在「## 需修改的文件」下列出本次实际需要修改的文件名及原因，再在「## 修改计划」下说明最小改动，保留无关功能。只能从这些文件选择：${files.map(file => file.path).join('、')}。不要输出代码。`
    : IRIS_PROMPT;
  let plan = '';
  try {
    let buffer = '';
    const result = await client.ai.gentxt({
      messages: [
        { role: 'system', content: planner + '\n若涉及持久化或待办，规划 Python 接口的数据字段和增删改查，首次加载从后台读取，保留集合名称。' },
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
    let partialOutput: string | undefined;
    if (!currentCode) {
      let streamed: Awaited<ReturnType<typeof streamManifest>> | undefined;
      try {
        streamed = await streamManifest(prompt, plan, content => {
          emit({ type: 'message-patch', id: alexMessage.id, patch: { content, status: 'generating' } });
        });
      } catch (error) {
        if (balanceIssue(errorText(error))) throw error;
      }
      if (streamed?.cut) {
        partialOutput = streamed.text;
      } else if (streamed?.text) {
        try {
          const generated = requireData(parseManifest(streamed.text, true), prompt, false);
          if (!generated.some(file => file.path.endsWith('src/App.jsx'))) throw new ManifestSyntaxError('未收到 React 工程');
          code = JSON.stringify({ files: generated });
        } catch (error) {
          if (!(error instanceof ManifestSyntaxError)) throw error;
          if (!/\}\s*(?:```)?\s*$/.test(streamed.text)) partialOutput = streamed.text;
        }
      }
    }
    let activity = '';
    const progress = (content: string) => emit({ type: 'message-patch', id: alexMessage.id, patch: { content, status: 'generating' } });
    if (currentCode) {
      progress('正在生成增量补丁…');
      // 网络、余额或重试耗尽的错误直接显示，不额外发起全量请求。
      const raw = await requestBuild(prompt, plan, persistent ? contextCode : JSON.stringify({ files }), true);
      try {
        const patch = JSON.parse(raw);
        if (Object.keys(patch).length !== 1) throw new Error('补丁格式不正确');
        const updated = applyEdits(files, patch.edits);
        if (files.length === 1) {
          if (!/^\s*</.test(currentCode) || !/^\s*</.test(updated[0].content)) throw new Error('单页格式无效');
          code = updated[0].content;
        } else {
          code = JSON.stringify({ files: requireData(parseManifest(JSON.stringify({ files: updated })), prompt, persistent) });
        }
        activity = JSON.stringify(patch, null, 2);
      } catch {
        progress('补丁未通过校验，已放弃整批修改，正在从原版本全量重新生成…');
        activity = '补丁未通过校验，已从原版本全量重新生成。';
      }
    } else if (!code) {
      progress(partialOutput ? '输出被截断，正在检查已完成的文件并补齐工程…' : '未收到完整工程，正在使用更长的输出重新生成…');
    }
    if (!code) {
      const raw = await requestBuild(prompt, plan, contextCode, false, partialOutput);
      code = JSON.stringify({ files: requireData(parseManifest(raw, true), prompt, persistent) });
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
