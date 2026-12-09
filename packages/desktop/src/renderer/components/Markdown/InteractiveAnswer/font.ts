/** Read the existing renderer asset once; never fetch a model-provided font URL. */
let bundledFont: Promise<ArrayBuffer> | undefined;
export function loadBundledAnswerFont(): Promise<ArrayBuffer> {
  if (!bundledFont) {
    bundledFont = fetch(new URL('./fonts/NotoSansSC-VF.ttf', document.baseURI))
      .then(async (response) => {
        if (!response.ok) throw new Error('Bundled answer font unavailable');
        return response.arrayBuffer();
      })
      .then((bytes) => {
        if (!bytes.byteLength || bytes.byteLength > 20 * 1024 * 1024) throw new Error('Invalid bundled font size');
        return bytes;
      })
      .catch((error) => {
        bundledFont = undefined;
        throw error;
      });
  }
  return bundledFont;
}

/** Preserve a user's font choices while always retaining the bundled fallback. */
export function answerFontFamily(): string {
  const style = getComputedStyle(document.documentElement);
  const preferred =
    style.getPropertyValue('--md-font-family').trim() || style.getPropertyValue('--app-font-family').trim();
  return preferred ? `${preferred}, "Noto Sans SC", sans-serif` : '"Noto Sans SC", sans-serif';
}
