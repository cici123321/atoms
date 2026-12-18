interface StatusDotProps {
  tone: 'ok' | 'run' | 'fail';
  label?: string;
}

const TONE_COLOR: Record<StatusDotProps['tone'], string> = {
  ok: 'var(--ok)',
  run: 'var(--run)',
  fail: 'var(--fail)',
};

export function StatusDot({ tone, label }: StatusDotProps) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden
        className={`inline-block h-[6px] w-[6px] shrink-0 rounded-full ${tone === 'run' ? 'animate-dot' : ''}`}
        style={{ backgroundColor: TONE_COLOR[tone] }}
      />
      {label ? (
        <span className="text-[11.5px] font-medium" style={{ color: TONE_COLOR[tone] }}>
          {label}
        </span>
      ) : null}
    </span>
  );
}
