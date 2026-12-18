import { ArrowUpRight, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusDot } from '@/components/atomsdemo/StatusDot';
import { projectTitle, relativeTime } from '@/lib/format';
import { STATUS_META, type Project } from '@/lib/types';

interface ProjectCardProps {
  project: Project;
}

export function ProjectCard({ project }: ProjectCardProps) {
  const status = STATUS_META[project.status] ?? STATUS_META.generating;

  return (
    <Link
      to={`/chat/${project.id}`}
      className="surface-card group flex min-h-[168px] flex-col p-5 focus-visible:outline-none"
      aria-label={`打开项目：${projectTitle(project.prompt)}，状态${status.label}`}
    >
      <div className="flex items-center justify-between gap-3">
        <StatusDot tone={status.tone} label={status.label} />
        <span className="font-mono-ui inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
          <Clock className="h-3 w-3" strokeWidth={1.8} />
          {relativeTime(project.created_at)}
        </span>
      </div>

      <h3 className="font-display mt-3 text-[15px] font-semibold leading-snug" style={{ color: 'var(--ink)' }}>
        {projectTitle(project.prompt)}
      </h3>
      <p className="line-clamp-2 mt-1.5 text-[13px] leading-5" style={{ color: 'var(--ink-soft)' }}>
        {project.prompt}
      </p>

      <div className="mt-auto flex items-center justify-between pt-4">
        <span className="text-[11.5px]" style={{ color: 'var(--ink-muted)' }}>
          {project.code ? '预览已就绪' : '等待生成'}
        </span>
        <ArrowUpRight
          className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
          style={{ color: 'var(--ink-muted)' }}
          strokeWidth={1.8}
        />
      </div>
    </Link>
  );
}
