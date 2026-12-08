import { afterEach, expect, it, vi } from 'vitest';
import { isResizeObserverNotification, observeFrameHeight } from '../../../packages/interactive-answers/src/runtime';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it('recognizes only the two nonfatal browser layout notifications', () => {
  expect(isResizeObserverNotification('ResizeObserver loop completed with undelivered notifications.')).toBe(true);
  expect(isResizeObserverNotification('ResizeObserver loop limit exceeded')).toBe(true);
  expect(isResizeObserverNotification('TypeError: invalid chart data')).toBe(false);
});
it('measures content after layout once, coalesces notifications and allows height to shrink', () => {
  let resize: () => void = () => {};
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect = disconnect;
    }
  );
  let flush: FrameRequestCallback = () => {};
  const request = vi.fn((callback: FrameRequestCallback) => {
    flush = callback;
    return 1;
  });
  vi.stubGlobal('requestAnimationFrame', request);
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const box = vi.spyOn(document.body, 'getBoundingClientRect').mockReturnValue({ height: 600 } as DOMRect);
  const report = vi.fn();
  const stop = observeFrameHeight(report);
  resize();
  resize();
  expect(report).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledTimes(1);
  flush(0);
  box.mockReturnValue({ height: 200 } as DOMRect);
  resize();
  flush(0);
  expect(report.mock.calls).toEqual([[600], [200]]);
  stop();
  expect(disconnect).toHaveBeenCalledOnce();
});
