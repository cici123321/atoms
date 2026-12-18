import { useState } from 'react';
import { AlertTriangle, Check, ChevronDown, RotateCcw } from 'lucide-react';
import { balanceIssue } from '@/lib/balanceIssue';
import { AGENT_META, type ProjectMessage } from '@/lib/types';

interface AgentActivityCardProps {
  message: ProjectMessage;
  defaultOpen?: boolean;
  onRetry?: () => void;
  retryDisabled?: boolean;
}

const STATUS_TEXT: Record<ProjectMessage['status'], string> = {
  queued: '排队中',
  thinking: '思考中…',
  generating: '生成中…',
  completed: '已完成',
  failed: '失败',
};

export function AgentActivityCard({
  message,
  defaultOpen = false,
  onRetry,
  retryDisabled = false,
}: AgentActivityCardProps) {
  const meta = AGENT_META[message.role];
  const isBusy = message.status === 'thinking' || message.status === 'generating';
  const issue = balanceIssue(message.error);
  const isFailed = message.status === 'failed';

  const [open, setOpen] = useState(defaultOpen);
  const expanded = isFailed ? true : open;

  return (
    <div
      className="overflow-hidden rounded-2xl border bg-white"
      style={{ borderColor: isFailed ? 'var(--fail)' : 'var(--line)' }}
    >
      <button
        type="button"
        onClick={() => !isFailed && setOpen((value) => !value)}
        aria-expanded={expanded}
        disabled={isFailed}
        className="flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-[var(--surface-sunken)] disabled:cursor-default disabled:hover:bg-white"
      >
        <span
          className="font-display flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12.5px] font-semibold"
          style={{ backgroundColor: 'var(--teal-soft)', color: 'var(--teal-ink)' }}
          aria-hidden
        >
          {meta.initial}
        </span>

        <span className="min-w-0 flex-1">
          <span className="font-display block truncate text-[13.5px] font-semibold" style={{ color: 'var(--ink)' }}>
            {meta.name}｜{meta.title}
          </span>
          <span className="flex items-center gap-1.5 text-[11.5px]" style={{ color: isFailed ? 'var(--fail)' : 'var(--ink-muted)' }}>
            {isBusy ? (
              <span
                aria-hidden
                className="animate-dot inline-block h-[5px] w-[5px] rounded-full"
                style={{ backgroundColor: 'var(--run)' }}
              />
            ) : null}
            {isFailed ? <AlertTriangle className="h-3 w-3" strokeWidth={2} /> : null}
            {message.status === 'completed' ? <Check className="h-3 w-3" strokeWidth={2.4} style={{ color: 'var(--ok)' }} /> : null}
            {STATUS_TEXT[message.status]}
          </span>
        </span>

        {!isFailed ? (
          <ChevronDown
            className={`h-4 w-4 shrink-0 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
            style={{ color: 'var(--ink-muted)' }}
            strokeWidth={1.8}
          />
        ) : null}
      </button>

      {expanded ? (
        <div className="border-t px-3.5 py-3" style={{ borderColor: isFailed ? 'var(--fail)' : 'var(--line)' }}>
          {isFailed ? (
            <div role="alert" className="space-y-3 text-[13px] leading-5 text-[var(--ink-soft)]">
              {issue ? (
                <>
                  <h3 className="font-semibold text-[var(--fail)]">AI 余额不足，本次生成未完成</h3>
                  <p>生成代码使用 Cloud &amp; AI Wallet 中的 AI 余额。套餐积分与它分开计算，不能用于本次生成。</p>
                  <p>请项目所有者核对 AI 余额，补充后回到这里重试。免费版需先升级至 Pro 或 Max 才能充值。</p>
                  <div className="flex flex-wrap items-center gap-3">
                    <a className="rounded-full bg-[var(--teal)] px-4 py-2 font-medium text-white hover:bg-[var(--teal-hover)]" href="https://atoms.dev/dashboard?settings=cloudAiBalance" target="_blank" rel="noopener noreferrer">查看余额与充值 ↗</a>
                    <a className="text-[var(--teal)] underline underline-offset-4" href="https://help.atoms.dev/en/articles/12129567-ai-and-cloud-wallet" target="_blank" rel="noopener noreferrer">查看计费说明</a>
                  </div>
                  <div className="rounded-lg bg-[var(--surface-sunken)] p-2.5 text-xs leading-5">
                    若余额充足仍报错，请{issue.requestId && '提供下方请求 ID 并'}联系<a className="text-[var(--teal)] underline" href="https://help.atoms.dev/en/articles/12129593-community-support" target="_blank" rel="noopener noreferrer">官方支持</a>。
                    {issue.requestId && <div className="mt-1 select-all break-all font-mono-ui">请求 ID：{issue.requestId}</div>}
                  </div>
                </>
              ) : <p>{message.error || '生成失败，请重试。'}</p>}
              {onRetry ? (
                <button
                  type="button"
                  onClick={onRetry}
                  disabled={retryDisabled}
                  className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                  style={{ backgroundColor: 'var(--teal)' }}
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={2.2} />
                  {issue ? '充值后重试' : '重试'}
                </button>
              ) : null}
            </div>
          ) : message.content ? (
            <div className="scroll-thin max-h-[320px] overflow-y-auto">
              <pre
                className={`whitespace-pre-wrap break-words text-[12.5px] leading-[1.75] ${
                  message.role === 'alex' ? 'font-mono-ui' : ''
                }`}
                style={{ color: 'var(--ink-soft)' }}
              >
                {message.content}
                {isBusy ? (
                  <span
                    aria-hidden
                    className="animate-caret ml-0.5 inline-block h-[13px] w-[2px] translate-y-[2px]"
                    style={{ backgroundColor: 'var(--teal)' }}
                  />
                ) : null}
              </pre>
            </div>
          ) : (
            <p className="text-[12.5px]" style={{ color: 'var(--ink-muted)' }}>
              {message.status === 'thinking' ? '正在分析需求…' : '等待输出…'}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
