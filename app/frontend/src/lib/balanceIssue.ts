export function balanceIssue(text?: string | null) {
  if (!text || !/(?:AI[ _-]*balance[ _-]*(?:is[ _-]*)?insufficient|insufficient[ _-]*AI[ _-]*balance|AI\s*余额不足|HTTP error! status: 402\b)/i.test(text)) return null;
  const requestId = text.match(/request[ _-]*id\s*[:：=]\s*([\w-]{1,128})/i)?.[1];
  return { requestId };
}
