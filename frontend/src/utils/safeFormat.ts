export function formatProductDescription(raw: string | null | undefined): string {
  if (!raw) return '';

  return raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<\/(?:li|ul|ol|p|div|h[1-6])>/gi, '\n')
    .replace(/<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*)?\/?>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function isSafeLinkUrl(rawUrl: string | null | undefined): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  if (/^\/(?:$|[^/\\\s])/.test(trimmed)) {
    return true;
  }
  return /^https?:\/\//i.test(trimmed);
}

export function resolveMediaUrl(
  url: string | null | undefined,
  apiBaseUrl: string,
): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  if (/^(?:https?:\/\/|blob:|data:image\/(?:png|jpeg|jpg|gif|webp);base64,)/i.test(trimmed)) {
    return trimmed;
  }
  if (/^(?:javascript|data|vbscript):/i.test(trimmed)) {
    return '';
  }
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const origin = apiBaseUrl.trim().replace(/\/api\/?$/i, '').replace(/\/+$/, '');
  if (!origin) {
    return normalizedPath;
  }
  return `${origin}${normalizedPath}`;
}
