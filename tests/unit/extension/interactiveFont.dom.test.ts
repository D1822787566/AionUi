import { afterEach, expect, it, vi } from 'vitest';
import { applyBundledFont } from '../../../packages/interactive-answers/src/font';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('data-answer-font');
  document.documentElement.style.removeProperty('--answer-font-family');
  document.documentElement.style.removeProperty('--md-font-family');
  document.documentElement.style.removeProperty('--app-font-family');
});

it('reads only the fixed bundled asset and shares one raw buffer across answer frames', async () => {
  vi.resetModules();
  const bytes = new ArrayBuffer(12);
  const fetch = vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => bytes });
  vi.stubGlobal('fetch', fetch);
  const { loadBundledAnswerFont } = await import('@/renderer/components/Markdown/InteractiveAnswer/font');
  const [a, b] = await Promise.all([loadBundledAnswerFont(), loadBundledAnswerFont()]);
  expect(a).toBe(b);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(String(fetch.mock.calls[0][0])).toMatch(/\/fonts\/NotoSansSC-VF\.ttf$/);
});

it('allows the next frame to retry after a failed local resource read', async () => {
  vi.resetModules();
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new Error('missing'))
    .mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(12) });
  vi.stubGlobal('fetch', fetch);
  const { loadBundledAnswerFont } = await import('@/renderer/components/Markdown/InteractiveAnswer/font');
  await expect(loadBundledAnswerFont()).rejects.toThrow('missing');
  expect((await loadBundledAnswerFont()).byteLength).toBe(12);
});

it('rejects missing or invalid local font files without caching their result', async () => {
  vi.resetModules();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) })
    .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new ArrayBuffer(21 * 1024 * 1024) });
  vi.stubGlobal('fetch', fetch);
  const { loadBundledAnswerFont } = await import('@/renderer/components/Markdown/InteractiveAnswer/font');
  await expect(loadBundledAnswerFont()).rejects.toThrow('unavailable');
  await expect(loadBundledAnswerFont()).rejects.toThrow('Invalid bundled font size');
  await expect(loadBundledAnswerFont()).rejects.toThrow('Invalid bundled font size');
});

it('retains explicit Markdown and interface font choices ahead of the bundled fallback', async () => {
  const { answerFontFamily } = await import('@/renderer/components/Markdown/InteractiveAnswer/font');
  expect(answerFontFamily()).toBe('"Noto Sans SC", sans-serif');
  document.documentElement.style.setProperty('--app-font-family', 'Arial');
  expect(answerFontFamily()).toBe('Arial, "Noto Sans SC", sans-serif');
  document.documentElement.style.setProperty('--md-font-family', 'Georgia');
  expect(answerFontFamily()).toBe('Georgia, "Noto Sans SC", sans-serif');
});

it('constructs a URL-free variable font and registers it without changing CSP', async () => {
  const add = vi.fn();
  const load = vi.fn().mockResolvedValue(undefined);
  const ctor = vi.fn(function () {
    return { load };
  });
  Object.defineProperty(document, 'fonts', { configurable: true, value: { add, ready: Promise.resolve() } });
  vi.stubGlobal('FontFace', ctor);
  const bytes = new ArrayBuffer(12);
  expect(await applyBundledFont({ bytes, family: 'Preferred, "Noto Sans SC"' })).toBe(true);
  expect(ctor).toHaveBeenCalledWith('Noto Sans SC', bytes, { style: 'normal', weight: '100 900', display: 'swap' });
  expect(add).toHaveBeenCalledTimes(1);
  expect(document.documentElement.dataset.answerFont).toBe('bundled');
});

it('rejects font URLs and oversized payloads and preserves system fallback on failure', async () => {
  expect(await applyBundledFont({ bytes: 'https://invalid.test/font.ttf' })).toBe(false);
  expect(await applyBundledFont({ bytes: new ArrayBuffer(21 * 1024 * 1024) })).toBe(false);
  vi.stubGlobal(
    'FontFace',
    vi.fn(function () {
      throw new Error('invalid font');
    })
  );
  expect(await applyBundledFont({ bytes: new ArrayBuffer(12) })).toBe(false);
  expect(document.documentElement.dataset.answerFont).toBe('fallback');
});

it('keeps the latest font preference when a slow font load completes', async () => {
  let finish!: () => void;
  const load = new Promise<void>((resolve) => {
    finish = resolve;
  });
  Object.defineProperty(document, 'fonts', { configurable: true, value: { add: vi.fn(), ready: Promise.resolve() } });
  vi.stubGlobal(
    'FontFace',
    vi.fn(function () {
      return { load: () => load };
    })
  );
  const pending = applyBundledFont({ bytes: new ArrayBuffer(12), family: 'Arial' });
  document.documentElement.style.setProperty('--answer-font-family', 'Georgia');
  finish();
  await pending;
  expect(document.documentElement.style.getPropertyValue('--answer-font-family')).toBe('Georgia');
});

it('retains a preferred system font and records fallback when the host asset is missing', async () => {
  expect(await applyBundledFont({ bytes: null, family: 'Arial, "Noto Sans SC", sans-serif' })).toBe(false);
  expect(document.documentElement.dataset.answerFont).toBe('fallback');
  expect(document.documentElement.style.getPropertyValue('--answer-font-family')).toContain('Arial');
});
