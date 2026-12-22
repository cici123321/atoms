import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Send, Sparkles, X } from 'lucide-react';
import { AgentActivityCard } from '@/components/atomsdemo/AgentActivityCard';
import { PreviewPanel } from '@/components/atomsdemo/PreviewPanel';
import { ProjectSidebar } from '@/components/atomsdemo/ProjectSidebar';
import { PromptComposer } from '@/components/atomsdemo/PromptComposer';
import { runAgentFlow, type RunEvent } from '@/lib/agent';
import { getProject, listMessages, listProjects } from '@/lib/projects';
import { projectTitle } from '@/lib/format';
import type { Project, ProjectMessage } from '@/lib/types';

interface QueueItem {
  id: string;
  text: string;
}

export default function Workspace() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const projectId = Number(id);

  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [messages, setMessages] = useState<ProjectMessage[]>([]);
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobilePane, setMobilePane] = useState<'chat' | 'preview'>('chat');

  const streamRef = useRef<HTMLDivElement>(null);
  const runningRef = useRef(false);
  const projectRef = useRef<Project | null>(null);

  useEffect(() => {
    projectRef.current = project;
  }, [project]);

  const scrollToBottom = useCallback(() => {
    const node = streamRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, []);

  const applyEvent = useCallback((event: RunEvent) => {
    if (event.type === 'message') {
      setMessages((prev) => (prev.some((item) => item.id === event.message.id) ? prev : [...prev, event.message]));
      return;
    }
    if (event.type === 'message-patch') {
      setMessages((prev) =>
        prev.map((item) => (item.id === event.id ? { ...item, ...event.patch } as ProjectMessage : item)),
      );
      return;
    }
    if (event.type === 'project-patch') {
      setProject((prev) => (prev ? { ...prev, ...event.patch } : prev));
      setProjects((prev) =>
        prev.map((item) => (item.id === projectId ? { ...item, ...event.patch } : item)),
      );
      return;
    }
    if (event.type === 'preview') {
      setPreviewCode(event.code);
    }
  }, [projectId]);

  const execute = useCallback(
    async (text: string, options: { recordUserMessage?: boolean; tempId?: number } = {}) => {
      const { recordUserMessage = true, tempId } = options;
      const active = projectRef.current;
      if (!active || runningRef.current) return false;
      runningRef.current = true;
      setRunning(true);
      try {
        const ok = await runAgentFlow({
          project: active,
          prompt: text,
          currentCode: active.code ?? null,
          recordUserMessage,
          emit: (event) => {
            // Swap the optimistic bubble for the persisted message.
            if (tempId && event.type === 'message' && event.message.role === 'user') {
              setMessages((prev) => prev.map((item) => (item.id === tempId ? event.message : item)));
              return;
            }
            applyEvent(event);
          },
        });
        const refreshed = await getProject(active.id);
        if (refreshed) {
          projectRef.current = refreshed;
          setProject(refreshed);
          if (refreshed.code) setPreviewCode(refreshed.code);
          setProjects((prev) => prev.map((item) => (item.id === refreshed.id ? refreshed : item)));
        }
        scrollToBottom();
        return ok;
      } finally {
        runningRef.current = false;
        setRunning(false);
      }
    },
    [applyEvent, scrollToBottom],
  );

  // Load project, history, and sibling projects; resume an unfinished run.
  useEffect(() => {
    let cancelled = false;
    if (!Number.isFinite(projectId)) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    (async () => {
      setLoading(true);
      setNotFound(false);
      setPreviewCode(null);
      try {
        const [all, found, history] = await Promise.all([
          listProjects(),
          getProject(projectId),
          listMessages(projectId),
        ]);
        if (cancelled) return;
        setProjects(all);
        if (!found) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        projectRef.current = found;
        setProject(found);
        setMessages(history);
        setPreviewCode(found.code ?? null);
        setLoading(false);

        // A project still in "generating" without a finished answer was interrupted; resume it.
        const hasAnswer = history.some((item) => item.role === 'alex' && item.status === 'completed');
        const needsRun = !hasAnswer && found.status === 'generating';

        if (needsRun) {
          const storedUserMessage = history.find((item) => item.role === 'user');
          const pending = storedUserMessage?.content ?? found.prompt;
          // A brand-new project has no stored prompt yet, so persist it during the run.
          await execute(pending, { recordUserMessage: !storedUserMessage });
        }
      } catch {
        if (!cancelled) {
          setNotFound(true);
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  useEffect(() => {
    scrollToBottom();
  }, [messages.length, scrollToBottom]);

  // Drain the queue once the current run finishes.
  useEffect(() => {
    if (running || queue.length === 0) return;
    const [next, ...rest] = queue;
    setQueue(rest);
    void execute(next.text);
  }, [running, queue, execute]);

  const handleSend = () => {
    const value = prompt.trim();
    if (!value) return;
    setPrompt('');
    if (!project) return;

    if (runningRef.current) {
      setQueue((prev) => [...prev, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, text: value }]);
      return;
    }

    void (async () => {
      // Show the user's message immediately, then let the agents take over.
      const tempId = -Date.now();
      setMessages((prev) => [
        ...prev,
        {
          id: tempId,
          project_id: projectId,
          role: 'user',
          content: value,
          status: 'completed',
          error: null,
          visitor_id: project.visitor_id,
          created_at: new Date().toISOString(),
        },
      ]);

      await execute(value, { recordUserMessage: true, tempId });
    })();
  };

  const handleRetry = () => {
    if (!project || running) return;
    const lastUser = [...messages].reverse().find((item) => item.role === 'user');
    void execute(lastUser?.content ?? project.prompt, { recordUserMessage: false });
  };

  const isGenerating = running || project?.status === 'generating';
  const title = useMemo(() => (project ? projectTitle(project.prompt) : '项目工作区'), [project]);

  const retryTarget = useMemo(() => {
    const lastFailed = [...messages].reverse().find((item) => item.status === 'failed');
    return lastFailed ? lastFailed.id : null;
  }, [messages]);

  if (notFound) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3" style={{ backgroundColor: 'var(--paper)' }}>
        <p className="font-display text-[16px] font-semibold" style={{ color: 'var(--ink)' }}>
          找不到这个项目
        </p>
        <p className="text-[13px]" style={{ color: 'var(--ink-muted)' }}>
          它可能属于其他访客，或者已经被删除。
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-2 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-medium text-white"
          style={{ backgroundColor: 'var(--teal)' }}
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          返回首页
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden" style={{ backgroundColor: 'var(--paper)' }}>
      <ProjectSidebar projects={projects} currentId={projectId} onToggle={(value) => setSidebarCollapsed(value)} />

      <div className="flex min-w-0 flex-1">
        {/* Conversation column */}
        <section
          className={`min-w-0 flex-col border-r lg:flex ${
            mobilePane === 'chat' ? 'flex flex-1' : 'hidden'
          }`}
          style={{ borderColor: 'var(--line)', flexBasis: sidebarCollapsed ? '48%' : '46%' }}
          aria-label="智能体对话"
        >
          <header className="flex h-14 shrink-0 items-center justify-between gap-3 px-4 md:px-5" style={{ borderBottom: '1px solid var(--line)' }}>
            <div className="min-w-0">
              <h1 className="font-display truncate text-[14px] font-semibold" style={{ color: 'var(--ink)' }}>
                {loading ? '加载中…' : title}
              </h1>
              <p className="truncate text-[11.5px]" style={{ color: 'var(--ink-muted)' }}>
                {isGenerating ? '智能体正在生成…' : project?.status === 'failed' ? '上次生成失败，可重试' : '对话记录会自动保存'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setMobilePane((value) => (value === 'chat' ? 'preview' : 'chat'))}
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors hover:bg-white lg:hidden"
                style={{ borderColor: 'var(--line-strong)', color: 'var(--ink-soft)' }}
                aria-label="切换对话与预览"
              >
                {mobilePane === 'chat' ? '看预览' : '看对话'}
              </button>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors hover:bg-white"
                style={{ borderColor: 'var(--line-strong)', color: 'var(--ink-soft)' }}
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.9} />
                新建
              </button>
            </div>
          </header>

          <div ref={streamRef} className="scroll-thin flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4 md:px-5">
            {loading ? (
              <div className="space-y-3">
                {[0, 1].map((key) => (
                  <div key={key} className="h-16 animate-pulse rounded-2xl" style={{ backgroundColor: 'var(--surface-sunken)' }} />
                ))}
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
                <Sparkles className="h-7 w-7" strokeWidth={1.4} style={{ color: 'var(--line-strong)' }} />
                <p className="text-[13px]" style={{ color: 'var(--ink-muted)' }}>
                  发送一句话，两位智能体开始工作。
                </p>
              </div>
            ) : (
              messages.map((message) =>
                message.role === 'user' ? (
                  <div key={message.id} className="flex justify-end">
                    <div
                      className="max-w-[86%] rounded-2xl rounded-br-md px-3.5 py-2.5 text-[13px] leading-6 text-white"
                      style={{ backgroundColor: 'var(--teal)' }}
                    >
                      {message.content}
                    </div>
                  </div>
                ) : (
                  <AgentActivityCard
                    key={message.id}
                    message={message}
                    defaultOpen={message.status === 'generating' || message.status === 'thinking'}
                    onRetry={retryTarget === message.id ? handleRetry : undefined}
                    retryDisabled={running}
                  />
                ),
              )
            )}
          </div>

          <div className="shrink-0 px-4 pb-4 pt-2 md:px-5">
            {queue.length > 0 ? (
              <div className="mb-2 rounded-2xl border px-3 py-2" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                    排队中 · 生成完成后依次发送
                  </span>
                  <span className="font-mono-ui text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                    {queue.length}
                  </span>
                </div>
                <ul className="flex flex-wrap gap-1.5">
                  {queue.map((item) => (
                    <li key={item.id}>
                      <span
                        className="inline-flex max-w-[240px] items-center gap-1 rounded-full border py-1 pl-2.5 pr-1 text-[12px]"
                        style={{ borderColor: 'var(--line-strong)', color: 'var(--ink-soft)' }}
                      >
                        <span className="truncate">{item.text}</span>
                        <button
                          type="button"
                          onClick={() => setQueue((prev) => prev.filter((entry) => entry.id !== item.id))}
                          aria-label="删除排队消息"
                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[var(--surface-sunken)]"
                        >
                          <X className="h-3 w-3" strokeWidth={2.2} />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <PromptComposer
              value={prompt}
              onChange={setPrompt}
              onSubmit={handleSend}
              placeholder={running ? '继续描述改动，生成完成后自动发送…' : '描述下一步想改什么…'}
              size="compact"
              autoFocus
            />
            <p className="mt-1.5 flex items-center gap-1 px-1 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              <Send className="h-3 w-3" strokeWidth={1.8} />
              在现有页面上继续迭代，每次都会保存新的完整代码
            </p>
          </div>
        </section>

        {/* Preview column */}
        <div
          className={`min-w-0 flex-1 flex-col lg:flex ${
            mobilePane === 'preview' ? 'flex' : 'hidden'
          }`}
          style={{ flexBasis: sidebarCollapsed ? '52%' : '54%' }}
        >
          <PreviewPanel key={projectId} projectId={projectId} code={project?.id === projectId ? previewCode : null} isGenerating={Boolean(isGenerating)} />
        </div>
      </div>
    </div>
  );
}
