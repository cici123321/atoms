import type { FeedItem } from '@/lib/feed';

interface FeedCardProps {
  item: FeedItem;
  onUse: (item: FeedItem) => void;
}

export function FeedCard({ item, onUse }: FeedCardProps) {
  return (
    <button
      type="button"
      onClick={() => onUse(item)}
      className="surface-card group flex flex-col overflow-hidden text-left focus-visible:outline-none"
      aria-label={`使用 ${item.title} 开始构建`}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden" style={{ backgroundColor: 'var(--surface-sunken)' }}>
        <img
          src={item.image}
          alt={`${item.title} 界面示意`}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-display text-[14px] font-semibold" style={{ color: 'var(--ink)' }}>
            {item.title}
          </h3>
          <span className="font-mono-ui shrink-0 text-[10.5px]" style={{ color: 'var(--ink-muted)' }}>
            {item.meta}
          </span>
        </div>
        <p className="line-clamp-2 mt-1.5 text-[12.5px] leading-5" style={{ color: 'var(--ink-soft)' }}>
          {item.summary}
        </p>
        <span
          className="mt-3 text-[11.5px] font-medium opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          style={{ color: 'var(--teal-ink)' }}
        >
          用作我的想法 →
        </span>
      </div>
    </button>
  );
}
