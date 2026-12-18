import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, FolderOpen, Sparkles } from 'lucide-react';
import { PromptComposer } from '@/components/atomsdemo/PromptComposer';
import { ProjectCard } from '@/components/atomsdemo/ProjectCard';
import { FeedCard } from '@/components/atomsdemo/FeedCard';
import { createProject, listProjects } from '@/lib/projects';
import { DISCOVER_ITEMS, TEMPLATE_ITEMS, type FeedItem } from '@/lib/feed';
import type { Project } from '@/lib/types';

const EXAMPLES = [
  { label: '番茄钟', prompt: '做一个番茄钟，25 分钟专注、5 分钟休息，支持开始暂停重置。' },
  { label: '待办清单', prompt: '做一个待办清单，支持添加、勾选完成和删除任务。' },
  { label: '天气卡片', prompt: '做一个天气卡片，展示当前城市温度和未来三天预报。' },
  { label: '记账小工具', prompt: '做一个记账小工具，记录每笔支出并汇总本月总额。' },
];

type TabKey = 'projects' | 'discover' | 'templates';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'projects', label: '项目' },
  { key: 'discover', label: '发现' },
  { key: 'templates', label: '模板' },
];

export default function HomePage() {
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState('');
  const [tab, setTab] = useState<TabKey>('projects');
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setProjects(await listProjects());
    } catch {
      setError('项目列表加载失败，请稍后重试。');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async () => {
    const value = prompt.trim();
    if (!value || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const project = await createProject(value);
      navigate(`/chat/${project.id}`, { state: { kickoff: true } });
    } catch {
      setError('创建项目失败，请稍后重试。');
      setSubmitting(false);
    }
  };

  const handleUseFeed = (item: FeedItem) => {
    setPrompt(`${item.title}：${item.summary}`);
    setTab('projects');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const feed = tab === 'discover' ? DISCOVER_ITEMS : TEMPLATE_ITEMS;

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--paper)' }}>
      <header className="sticky top-0 z-30 border-b backdrop-blur-md" style={{ borderColor: 'var(--line)', backgroundColor: 'rgba(251,250,248,0.88)' }}>
        <div className="mx-auto flex h-14 max-w-[1120px] items-center justify-between px-5 md:px-10">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-7 w-7 items-center justify-center rounded-lg"
              style={{ backgroundColor: 'var(--ink)' }}
              aria-hidden
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="#ffffff" strokeWidth="1.6">
                <circle cx="12" cy="12" r="2.4" />
                <ellipse cx="12" cy="12" rx="9" ry="4" />
                <ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(60 12 12)" />
                <ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(120 12 12)" />
              </svg>
            </span>
            <span className="font-display text-[15px] font-semibold tracking-tight" style={{ color: 'var(--ink)' }}>
              AtomsDemo
            </span>
          </div>
          <span className="eyebrow hidden sm:inline" style={{ fontSize: 10 }}>
            Mini agent workbench
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-[1120px] px-5 pb-24 md:px-10">
        <section className="pt-[clamp(44px,7vh,88px)] text-center">
          <span className="eyebrow">Iris 规划 · Alex 构建</span>
          <h1
            className="font-display mx-auto mt-3 max-w-[760px] text-[clamp(30px,4vw,50px)] font-semibold leading-[1.15]"
            style={{ color: 'var(--ink)' }}
          >
            说一句话，得到一个能跑的网页应用
          </h1>
          <p className="mx-auto mt-3 max-w-[560px] text-[14px] leading-6" style={{ color: 'var(--ink-soft)' }}>
            两位智能体接力完成：Iris 先拆解计划，Alex 再写出完整页面。生成的代码在右侧沙箱里实时预览。
          </p>

          <div className="mx-auto mt-8 max-w-[720px]">
            <PromptComposer
              value={prompt}
              onChange={setPrompt}
              onSubmit={handleSubmit}
              placeholder="描述你想构建的应用，例如：做一个番茄钟…"
              disabled={submitting}
              autoFocus
            />

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {EXAMPLES.map((example) => (
                <button
                  key={example.label}
                  type="button"
                  onClick={() => setPrompt(example.prompt)}
                  className="inline-flex items-center gap-1.5 rounded-full border bg-white px-3.5 py-1.5 text-[12.5px] font-medium transition-colors"
                  style={{ borderColor: 'var(--line)', color: 'var(--ink-soft)' }}
                  onMouseEnter={(event) => {
                    event.currentTarget.style.backgroundColor = 'var(--teal-soft)';
                    event.currentTarget.style.color = 'var(--teal-ink)';
                    event.currentTarget.style.borderColor = 'var(--teal)';
                  }}
                  onMouseLeave={(event) => {
                    event.currentTarget.style.backgroundColor = '#ffffff';
                    event.currentTarget.style.color = 'var(--ink-soft)';
                    event.currentTarget.style.borderColor = 'var(--line)';
                  }}
                >
                  <Sparkles className="h-3 w-3" strokeWidth={1.9} />
                  {example.label}
                </button>
              ))}
            </div>

            {error ? (
              <p
                role="alert"
                className="mx-auto mt-4 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px]"
                style={{ borderColor: 'var(--fail)', color: 'var(--fail)' }}
              >
                <AlertCircle className="h-3.5 w-3.5" strokeWidth={2} />
                {error}
              </p>
            ) : null}
          </div>
        </section>

        <section className="mt-[clamp(52px,7vh,84px)]" aria-label="内容浏览">
          <div className="flex items-center justify-between gap-4 border-b" style={{ borderColor: 'var(--line)' }}>
            <div className="flex items-center gap-1" role="tablist" aria-label="项目、发现、模板">
              {TABS.map((item) => {
                const active = tab === item.key;
                return (
                  <button
                    key={item.key}
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(item.key)}
                    className="relative px-3 py-3 text-[13.5px] font-medium transition-colors"
                    style={{ color: active ? 'var(--ink)' : 'var(--ink-muted)' }}
                  >
                    {item.label}
                    <span
                      aria-hidden
                      className="absolute inset-x-2 -bottom-px h-[2px] rounded-full"
                      style={{ backgroundColor: 'var(--teal)', opacity: active ? 1 : 0 }}
                    />
                  </button>
                );
              })}
            </div>
            <span className="font-mono-ui hidden text-[11px] sm:inline" style={{ color: 'var(--ink-muted)' }}>
              {tab === 'projects' ? `${projects.length} 个项目` : tab === 'discover' ? `${DISCOVER_ITEMS.length} 个样例` : `${TEMPLATE_ITEMS.length} 个模板`}
            </span>
          </div>

          <div className="pt-5">
            {tab === 'projects' ? (
              loading ? (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {[0, 1, 2].map((key) => (
                    <div key={key} className="h-[168px] animate-pulse rounded-2xl" style={{ backgroundColor: 'var(--surface-sunken)' }} />
                  ))}
                </div>
              ) : projects.length === 0 ? (
                <div
                  className="flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-16 text-center"
                  style={{ borderColor: 'var(--line-strong)' }}
                >
                  <FolderOpen className="h-9 w-9" strokeWidth={1.4} style={{ color: 'var(--line-strong)' }} />
                  <p className="font-display mt-3 text-[15px] font-semibold" style={{ color: 'var(--ink)' }}>
                    还没有项目，输入一句话开始构建吧
                  </p>
                  <p className="mt-1.5 text-[12.5px]" style={{ color: 'var(--ink-muted)' }}>
                    提交后会自动跳转到项目工作区，智能体立刻开始规划。
                  </p>
                </div>
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {projects.map((project) => (
                    <ProjectCard key={project.id} project={project} />
                  ))}
                </div>
              )
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {feed.map((item) => (
                  <FeedCard key={item.id} item={item} onUse={handleUseFeed} />
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
