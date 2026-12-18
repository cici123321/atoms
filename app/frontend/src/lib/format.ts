const TITLE_LIMIT = 20;

function toDate(value: string | null): Date | null {
  if (!value) return null;
  const hasZone = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(value);
  const normalized = hasZone ? value : `${value.replace(' ', 'T')}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function relativeTime(value: string | null): string {
  const date = toDate(value);
  if (!date) return '刚刚';

  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return '刚刚';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} 分钟前`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} 小时前`;
  if (seconds < 172800) return '昨天';
  if (seconds < 2592000) return `${Math.floor(seconds / 86400)} 天前`;
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

/** Project title derived from the first 20 characters of the prompt. */
export function projectTitle(prompt: string): string {
  const clean = prompt.trim().replace(/\s+/g, ' ');
  return clean.length > TITLE_LIMIT ? `${clean.slice(0, TITLE_LIMIT)}…` : clean || '未命名项目';
}

/** Single-line prompt summary for compact lists. */
export function promptSummary(prompt: string, limit = 42): string {
  const clean = prompt.trim().replace(/\s+/g, ' ');
  return clean.length > limit ? `${clean.slice(0, limit)}…` : clean;
}

export function formatClock(value: string | null): string {
  const date = toDate(value);
  if (!date) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
