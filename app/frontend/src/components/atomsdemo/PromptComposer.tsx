import { useEffect, useRef, type KeyboardEvent } from 'react';
import { ArrowUp } from 'lucide-react';

interface PromptComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder: string;
  size?: 'hero' | 'compact';
  disabled?: boolean;
  autoFocus?: boolean;
}

export function PromptComposer({
  value,
  onChange,
  onSubmit,
  placeholder,
  size = 'hero',
  disabled = false,
  autoFocus = false,
}: PromptComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isHero = size === 'hero';
  const canSend = value.trim().length > 0 && !disabled;

  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = 'auto';
    const max = isHero ? 200 : 132;
    node.style.height = `${Math.min(node.scrollHeight, max)}px`;
  }, [value, isHero]);

  useEffect(() => {
    if (autoFocus) textareaRef.current?.focus();
  }, [autoFocus]);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (canSend) onSubmit();
    }
  };

  return (
    <div
      className={
        isHero
          ? 'composer-card relative p-2 pl-5'
          : 'rounded-2xl border bg-white p-1.5 pl-4 transition-shadow focus-within:border-[var(--teal)]'
      }
      style={isHero ? undefined : { borderColor: 'var(--line)' }}
    >
      <div className="flex items-end gap-2">
        <textarea
          ref={textareaRef}
          value={value}
          rows={1}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label="描述你想构建的应用"
          className={`scroll-thin w-full resize-none bg-transparent outline-none placeholder:text-[var(--ink-muted)] ${
            isHero ? 'py-4 pr-2 text-[15px] leading-6 md:text-base' : 'py-2.5 pr-2 text-sm leading-6'
          }`}
          style={{ color: 'var(--ink)', maxHeight: isHero ? 200 : 132 }}
        />
        <button
          type="button"
          onClick={() => canSend && onSubmit()}
          disabled={!canSend}
          aria-label="发送"
          className={`mb-1 flex shrink-0 items-center justify-center rounded-full transition-all ${
            isHero ? 'h-11 w-11' : 'h-9 w-9'
          } ${canSend ? 'hover:scale-[1.04] active:scale-95' : 'cursor-not-allowed'}`}
          style={{
            backgroundColor: canSend ? 'var(--teal)' : 'var(--line-strong)',
            color: canSend ? '#ffffff' : 'var(--paper)',
          }}
        >
          <ArrowUp className={isHero ? 'h-5 w-5' : 'h-4 w-4'} strokeWidth={2.2} />
        </button>
      </div>
      {isHero ? (
        <div className="flex items-center gap-2 pb-2 pl-0.5">
          <span className="eyebrow" style={{ fontSize: 10.5, letterSpacing: '0.1em' }}>
            Enter 发送 · Shift + Enter 换行
          </span>
        </div>
      ) : null}
    </div>
  );
}
