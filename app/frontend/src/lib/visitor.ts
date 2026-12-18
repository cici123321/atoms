const VISITOR_KEY = 'atomsdemo.visitor_id';

/**
 * Anonymous visitor identity. Generated once per browser and reused for every
 * project read/write so each visitor only ever sees their own work.
 */
export function getVisitorId(): string {
  try {
    const existing = window.localStorage.getItem(VISITOR_KEY);
    if (existing) return existing;

    const created =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(VISITOR_KEY, created);
    return created;
  } catch {
    // Storage can be blocked; fall back to an in-memory id for this page load.
    return `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}
