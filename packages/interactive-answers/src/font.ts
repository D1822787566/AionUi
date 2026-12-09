/** Only the host's fixed bundled font bytes cross this boundary; no URL loader. */
export async function applyBundledFont(payload: unknown, scope: Window & typeof globalThis = window): Promise<boolean> {
  const doc = scope.document;
  const { bytes, family } = (payload && typeof payload === 'object' ? payload : {}) as {
    bytes?: unknown;
    family?: unknown;
  };
  if (typeof family === 'string' && family.length <= 1024)
    doc.documentElement.style.setProperty('--answer-font-family', family);
  if (!(bytes instanceof ArrayBuffer) || !bytes.byteLength || bytes.byteLength > 20 * 1024 * 1024) {
    doc.documentElement.dataset.answerFont = 'fallback';
    return false;
  }
  try {
    const face = new scope.FontFace('Noto Sans SC', bytes, { style: 'normal', weight: '100 900', display: 'swap' });
    await face.load();
    doc.fonts.add(face);
    doc.documentElement.dataset.answerFont = 'bundled';
    await doc.fonts.ready;
    return true;
  } catch {
    doc.documentElement.dataset.answerFont = 'fallback';
    return false;
  }
}
