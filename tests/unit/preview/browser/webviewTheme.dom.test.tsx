import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebviewHost from '@/renderer/components/media/WebviewHost';
import OfficeWatchViewer from '@/renderer/pages/conversation/Preview/components/viewers/OfficeWatchViewer';

const mocks = vi.hoisted(() => ({
  t: (key: string) => key,
  start: vi.fn().mockResolvedValue({ url: '/api/ppt-proxy/59324' }),
  stop: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/common', () => {
  const bridge = {
    start: { invoke: mocks.start },
    stop: { invoke: mocks.stop },
    status: { on: () => () => {} },
  };
  return {
    ipcBridge: {
      application: { reportBrowserWebContentsId: { invoke: vi.fn().mockResolvedValue({ success: true }) } },
      pptPreview: bridge,
      wordPreview: bridge,
      excelPreview: bridge,
    },
  };
});
vi.mock('@/common/adapter/httpBridge', () => ({ getBaseUrl: () => '', isBackendHttpError: () => false }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: mocks.t }) }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  document.documentElement.removeAttribute('data-theme');
});

const url = 'http://127.0.0.1:59324/';
function attachGuest(container: HTMLElement) {
  const guest = container.querySelector('webview')!;
  const execute = vi.fn<(script: string) => Promise<unknown>>().mockResolvedValue(undefined);
  Object.assign(guest, { executeJavaScript: execute });
  return { guest, execute };
}
function ready(guest: Element) {
  act(() => guest.dispatchEvent(new Event('dom-ready')));
}
function themeScripts(execute: ReturnType<typeof attachGuest>['execute']) {
  return execute.mock.calls.map(([script]) => script).filter((script) => script.includes("setProperty('color-scheme'"));
}

describe('embedded document native theme', () => {
  it('applies dark scrollbars after load and again after the guest reloads', () => {
    const { container } = render(<WebviewHost url={url} colorScheme='dark' />);
    const { guest, execute } = attachGuest(container);
    ready(guest);
    expect(themeScripts(execute).at(-1)).toContain('"dark"');
    execute.mockClear();
    ready(guest);
    expect(themeScripts(execute)).toHaveLength(1);
  });

  it('changes native controls to light without replacing or navigating the guest', () => {
    const { container, rerender } = render(<WebviewHost url={url} colorScheme='dark' />);
    const { guest, execute } = attachGuest(container);
    ready(guest);
    rerender(<WebviewHost url={url} colorScheme='light' />);
    expect(themeScripts(execute).at(-1)).toContain('"light"');
    expect(container.querySelector('webview')).toBe(guest);
    expect(guest.getAttribute('src')).toBe(url);
  });

  it('leaves ordinary browser pages in their own native theme', () => {
    const { container } = render(<WebviewHost url={url} />);
    const { guest, execute } = attachGuest(container);
    ready(guest);
    expect(themeScripts(execute)).toEqual([]);
  });

  it('keeps the guest mounted when theme injection fails', async () => {
    const { container } = render(<WebviewHost url={url} colorScheme='dark' />);
    const { guest, execute } = attachGuest(container);
    execute.mockImplementation((script) => {
      if (script.includes("setProperty('color-scheme'")) return Promise.reject(new Error('navigating'));
      return Promise.resolve(undefined);
    });
    await act(async () => ready(guest));
    expect(container.querySelector('webview')).toBe(guest);
  });

  it('tolerates a synchronous theme failure while the guest navigates', () => {
    const { container } = render(<WebviewHost url={url} colorScheme='dark' />);
    const { guest, execute } = attachGuest(container);
    execute.mockImplementation((script) => {
      if (script.includes("setProperty('color-scheme'")) throw new Error('detached');
      return Promise.resolve(undefined);
    });
    expect(() => ready(guest)).not.toThrow();
  });
});

describe('Office viewer host theme integration', () => {
  it.each(['ppt', 'word', 'excel'] as const)(
    'updates %s theme without restarting the preview process',
    async (docType) => {
      vi.useFakeTimers();
      document.documentElement.setAttribute('data-theme', 'dark');
      const { container } = render(<OfficeWatchViewer docType={docType} file_path='/test.docx' />);
      await act(async () => vi.advanceTimersByTimeAsync(300));
      const { guest, execute } = attachGuest(container);
      ready(guest);
      expect(themeScripts(execute).at(-1)).toContain('"dark"');
      await act(async () => document.documentElement.setAttribute('data-theme', 'light'));
      expect(themeScripts(execute).at(-1)).toContain('"light"');
      expect([mocks.start.mock.calls.length, mocks.stop.mock.calls.length]).toEqual([1, 0]);
    }
  );

  it('updates the same-origin web iframe after load and host theme changes', async () => {
    const electronApi = window.electronAPI;
    delete (window as Window & { electronAPI?: unknown }).electronAPI;
    try {
      vi.useFakeTimers();
      document.documentElement.setAttribute('data-theme', 'dark');
      const { container } = render(<OfficeWatchViewer docType='word' file_path='/test.docx' />);
      await act(async () => vi.advanceTimersByTimeAsync(300));
      const iframe = container.querySelector('iframe')!;
      const embedded = document.implementation.createHTMLDocument();
      Object.defineProperty(iframe, 'contentDocument', { value: embedded });
      act(() => iframe.dispatchEvent(new Event('load')));
      expect(embedded.documentElement.style.colorScheme).toBe('dark');
      await act(async () => document.documentElement.setAttribute('data-theme', 'light'));
      expect(embedded.documentElement.style.colorScheme).toBe('light');
      expect(mocks.start).toHaveBeenCalledTimes(1);
    } finally {
      window.electronAPI = electronApi;
    }
  });
});
