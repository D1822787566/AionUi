import type { Runtime, BlockResponse } from '@/common/chat/interactive/types';
const json = (value: unknown) =>
  JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
/** Construct only from a validated installed runtime plus host-owned identity; model text never becomes HTML. */
export function buildFrameDocument(
  runtime: Runtime,
  block: BlockResponse,
  token: string,
  labels: { submit: string; error: string }
): string {
  const nonce = token.replace(/[^a-zA-Z0-9]/g, '');
  const boot = { token, spec: block.spec, state: block.state ?? undefined, interactive: block.interactive, labels };
  const theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const font = Math.max(12, Math.min(24, parseFloat(getComputedStyle(document.body).fontSize) || 14));
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'none'; img-src 'none'; font-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'"><style nonce="${nonce}">${runtime.style.replace(/<\/style/gi, '<\\/style')}body{font-size:${font}px}</style></head><body arco-theme="${theme}"><div id="root"></div><script nonce="${nonce}">window.__AIONUI_PLUGIN__=${json(boot)};</script><script nonce="${nonce}">${runtime.script.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
}
export function validFrameMessage(
  event: MessageEvent,
  source: Window | null,
  token: string
): event is MessageEvent<{ type: 'state' | 'action' | 'height' | 'ready' | 'error'; token: string; payload: unknown }> {
  if (!source || event.source !== source || event.origin !== 'null' || !event.data || typeof event.data !== 'object')
    return false;
  try {
    if (JSON.stringify(event.data).length > 40000) return false;
  } catch {
    return false;
  }
  return (
    event.data.token === token &&
    ['state', 'action', 'height', 'ready', 'error'].includes(event.data.type) &&
    Object.keys(event.data).every((key) => ['type', 'token', 'payload'].includes(key))
  );
}
