import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, PanelLeftOpen, Plus } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { StatusDot } from '@/components/atomsdemo/StatusDot';
import { promptSummary, relativeTime } from '@/lib/format';
import { STATUS_META, type Project } from '@/lib/types';

const STORAGE_KEY = 'atomsdemo.sidebar_collapsed';

interface ProjectSidebarProps {
  projects: Project[];
  currentId: number;
  onToggle?: (collapsed: boolean) => void;
}

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'expanded';
  } catch {
    return true;
  }
}

export function ProjectSidebar({ projects, currentId, onToggle }: ProjectSidebarProps) {
  const [collapsed, setCollapsed] = useState<boolean>(() => readCollapsed());
  const [hovered, setHovered] = useState(false);
  const hoverTimer = useRef<number | null>(null);
  const navigate = useNavigate();

  const expanded = !collapsed || hovered;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, collapsed ? 'collapsed' : 'expanded');
    } catch {
      // Ignore storage failures; the in-memory state still works.
    }
    onToggle?.(collapsed);
  }, [collapsed, onToggle]);

  // Collapse back to the default narrow rail when switching projects, not on first mount.
  const mountedId = useRef(currentId);
  useEffect(() => {
    if (mountedId.current === currentId) return;
    mountedId.current = currentId;
    setCollapsed(true);
    setHovered(false);
  }, [currentId]);

  useEffect(() => {
    return () => {
      if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    };
  }, []);

  const handleEnter = () => {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    if (collapsed) setHovered(true);
  };

  const handleLeave = () => {
    hoverTimer.current = window.setTimeout(() => setHovered(false), 120);
  };

  const current = projects.find((project) => project.id === currentId);

  return (
    <aside
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      className={`relative z-20 flex h-full shrink-0 flex-col border-r ${
        expanded ? 'w-[248px]' : 'w-[64px]'
      }`}
      style={{
        borderColor: 'var(--line)',
        backgroundColor: 'var(--surface-sunken)',
        transition: 'width 260ms cubic-bezier(.22,.61,.36,1)',
      }}
      aria-label="项目导航"
    >
      <div className="flex h-14 items-center gap-2 px-3" style={{ borderBottom: '1px solid var(--line)' }}>
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          aria-label={collapsed ? '展开侧栏' : '收起侧栏'}
          aria-expanded={expanded}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-white"
          style={{ color: 'var(--ink-soft)' }}
        >
          <PanelLeftOpen
            className={`h-[18px] w-[18px] transition-transform duration-300 ${expanded ? 'rotate-180' : ''}`}
            strokeWidth={1.8}
          />
        </button>

        {expanded ? (
          <Link
            to="/"
            className="font-display truncate text-[14px] font-semibold"
            style={{ color: 'var(--ink)' }}
            onClick={() => setCollapsed(true)}
          >
            AtomsDemo
          </Link>
        ) : (
          <span
            className="font-display flex h-7 w-7 items-center justify-center rounded-lg text-[12px] font-bold text-white"
            style={{ backgroundColor: 'var(--ink)' }}
            aria-hidden
          >
            A
          </span>
        )}
      </div>

      {expanded ? (
        <div className="flex items-center gap-1 px-3 py-2.5">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors hover:bg-white"
            style={{ color: 'var(--ink-soft)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.9} />
            返回首页
          </Link>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="ml-auto inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-white"
            aria-label="新建项目"
            style={{ color: 'var(--ink-soft)' }}
          >
            <Plus className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-1 py-2.5">
          <Link
            to="/"
            className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-white"
            aria-label="返回首页"
            style={{ color: 'var(--ink-soft)' }}
          >
            <ArrowLeft className="h-[17px] w-[17px]" strokeWidth={1.9} />
          </Link>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-white"
            aria-label="新建项目"
            style={{ color: 'var(--ink-soft)' }}
          >
            <Plus className="h-[17px] w-[17px]" strokeWidth={1.9} />
          </button>
        </div>
      )}

      {expanded ? (
        <nav className="scroll-thin flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-4" aria-label="项目历史">
          <p className="eyebrow px-2 pb-1 pt-3" style={{ fontSize: 10 }}>
            我的项目 · {projects.length}
          </p>
          {projects.map((project) => {
            const active = project.id === currentId;
            const status = STATUS_META[project.status] ?? STATUS_META.generating;
            return (
              <Link
                key={project.id}
                to={`/chat/${project.id}`}
                aria-current={active ? 'page' : undefined}
                className="rounded-xl px-2.5 py-2 transition-colors"
                style={{
                  backgroundColor: active ? 'var(--surface)' : 'transparent',
                  boxShadow: active ? 'inset 0 0 0 1px var(--line)' : undefined,
                }}
              >
                <span className="flex items-start gap-2">
                  <span className="mt-[7px] shrink-0">
                    <StatusDot tone={status.tone} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className="block truncate text-[12.5px] font-medium"
                      style={{ color: active ? 'var(--ink)' : 'var(--ink-soft)' }}
                    >
                      {promptSummary(project.prompt, 26)}
                    </span>
                    <span className="font-mono-ui block text-[10.5px]" style={{ color: 'var(--ink-muted)' }}>
                      {relativeTime(project.created_at)}
                    </span>
                  </span>
                </span>
              </Link>
            );
          })}
          {projects.length === 0 ? (
            <p className="px-2 py-3 text-[12px]" style={{ color: 'var(--ink-muted)' }}>
              还没有项目
            </p>
          ) : null}
        </nav>
      ) : (
        <div className="flex flex-1 flex-col items-center gap-2 pt-2">
          {current ? (
            <span
              className="flex h-9 w-9 items-center justify-center rounded-full border text-[12px] font-semibold"
              style={{
                borderColor: 'var(--teal)',
                backgroundColor: 'var(--surface)',
                color: 'var(--teal-ink)',
              }}
              title={promptSummary(current.prompt, 40)}
            >
              {promptSummary(current.prompt, 1)}
            </span>
          ) : null}
          <span className="mt-1" aria-hidden>
            <span className="mx-auto block h-px w-6" style={{ backgroundColor: 'var(--line-strong)' }} />
          </span>
        </div>
      )}
    </aside>
  );
}
