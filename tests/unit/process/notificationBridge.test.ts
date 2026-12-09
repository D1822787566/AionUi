/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

let notificationEnabled: boolean | undefined = true;
const clickedEmit = vi.fn();
const platformSend = vi.fn();

// Defined via vi.hoisted so the hoisted vi.mock factory can reference the class
// at evaluation time without a temporal-dead-zone error.
const { FakeElectronNotification } = vi.hoisted(() => {
  class FakeElectronNotification {
    static instances: FakeElectronNotification[] = [];
    static isSupported = vi.fn(() => true);
    handlers: Record<string, () => void> = {};
    show = vi.fn();
    constructor(public options: { title: string; body: string; icon?: string }) {
      FakeElectronNotification.instances.push(this);
    }
    on(event: string, cb: () => void): this {
      this.handlers[event] = cb;
      return this;
    }
  }
  return { FakeElectronNotification };
});

vi.mock('@/common', () => ({
  ipcBridge: {
    notification: {
      show: { provider: vi.fn() },
      clicked: { emit: (...args: unknown[]) => clickedEmit(...args) },
      setCompletionBadge: { provider: vi.fn() },
    },
  },
}));

vi.mock('@/common/platform', () => ({
  getPlatformServices: () => ({
    paths: { isPackaged: () => false },
    notification: { send: (...args: unknown[]) => platformSend(...args) },
  }),
}));

vi.mock('@process/utils/initStorage', () => ({
  ProcessConfig: { get: vi.fn(async () => notificationEnabled) },
}));

vi.mock('@/common/electronSafe', () => ({
  electronNotification: FakeElectronNotification,
  electronNativeImage: {
    createFromDataURL: vi.fn(() => ({ isEmpty: () => false, getSize: () => ({ width: 32, height: 32 }) })),
  },
}));

vi.mock('fs', () => ({ default: { existsSync: () => false }, existsSync: () => false }));

import {
  showNotification,
  setNotificationMainWindow,
  setCompletionBadge,
  initNotificationBridge,
} from '@/process/bridge/notificationBridge';
import { ipcBridge } from '@/common';
import { electronNativeImage } from '@/common/electronSafe';

const makeWindow = (focused: boolean) => ({
  isDestroyed: () => false,
  isFocused: () => focused,
  isMinimized: () => false,
  restore: vi.fn(),
  show: vi.fn(),
  focus: vi.fn(),
  setOverlayIcon: vi.fn(),
});

let logSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.spyOn(process, 'platform', 'get').mockReturnValue('win32');
  setCompletionBadge({ count: 0, icon: null, description: '' });
  notificationEnabled = true;
  clickedEmit.mockClear();
  platformSend.mockClear();
  FakeElectronNotification.instances.length = 0;
  logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  logSpy.mockRestore();
  vi.restoreAllMocks();
});

describe('Windows completion badge', () => {
  const header = Buffer.alloc(24);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(header);
  header.write('IHDR', 12);
  header.writeUInt32BE(32, 16);
  header.writeUInt32BE(32, 20);
  const png = 'data:image/png;base64,' + header.toString('base64');
  it('sets the native overlay independently of the toast switch and window focus', () => {
    notificationEnabled = false;
    const win = makeWindow(true);
    setNotificationMainWindow(win as never);
    setCompletionBadge({ count: 2, icon: png, description: '2 completed conversations to review' });
    expect(win.setOverlayIcon).toHaveBeenLastCalledWith(expect.any(Object), '2 completed conversations to review');
  });

  it('clears the overlay at zero and restores the last overlay on a replacement window', () => {
    setCompletionBadge({ count: 2, icon: png, description: '2 completed' });
    const replacement = makeWindow(false);
    setNotificationMainWindow(replacement as never);
    expect(replacement.setOverlayIcon).toHaveBeenLastCalledWith(expect.any(Object), '2 completed');
    setCompletionBadge({ count: 0, icon: null, description: 'ignored' });
    expect(replacement.setOverlayIcon).toHaveBeenLastCalledWith(null, '');
  });

  it.each([-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])('rejects invalid count %s', (count) => {
    expect(() => setCompletionBadge({ count, icon: png, description: '' })).toThrow('Invalid completion badge');
  });

  it.each([
    null,
    'https://example.com/a.png',
    'data:image/svg+xml;base64,AAAA',
    'data:image/png;base64,' + 'A'.repeat(32768),
  ])('rejects a missing, remote or oversized image', (icon) => {
    expect(() => setCompletionBadge({ count: 1, icon, description: '' })).toThrow('Invalid completion badge PNG');
  });

  it('rejects malformed descriptions and image dimensions', () => {
    expect(() => setCompletionBadge({ count: 1, icon: png, description: 'a'.repeat(513) })).toThrow();
    vi.mocked(electronNativeImage!.createFromDataURL).mockReturnValueOnce({
      isEmpty: () => false,
      getSize: () => ({ width: 1024, height: 1024 }),
    } as never);
    expect(() => setCompletionBadge({ count: 1, icon: png, description: '' })).toThrow(
      'Invalid completion badge dimensions'
    );
    vi.mocked(electronNativeImage!.createFromDataURL).mockReturnValueOnce({
      isEmpty: () => true,
      getSize: () => ({ width: 0, height: 0 }),
    } as never);
    expect(() => setCompletionBadge({ count: 1, icon: png, description: '' })).toThrow(
      'Invalid completion badge dimensions'
    );
  });

  it('checks PNG header dimensions before invoking the native image decoder', () => {
    const oversized = Buffer.from(header);
    oversized.writeUInt32BE(100000, 16);
    vi.mocked(electronNativeImage!.createFromDataURL).mockClear();
    expect(() =>
      setCompletionBadge({ count: 1, icon: 'data:image/png;base64,' + oversized.toString('base64'), description: '' })
    ).toThrow('Invalid completion badge dimensions');
    expect(electronNativeImage!.createFromDataURL).not.toHaveBeenCalled();
  });

  it('keeps the notification bridge alive when the native overlay API throws', () => {
    const win = makeWindow(false);
    setNotificationMainWindow(win as never);
    win.setOverlayIcon.mockImplementation(() => {
      throw new Error('window closing');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => setCompletionBadge({ count: 1, icon: png, description: '1 completed' })).not.toThrow();
    expect(error).toHaveBeenCalledWith('[Notification] Failed to update completion badge:', expect.any(Error));
    setNotificationMainWindow(makeWindow(false) as never);
  });

  it('does not touch native overlays on non-Windows platforms or destroyed windows', () => {
    const win = makeWindow(false);
    setNotificationMainWindow(win as never);
    win.setOverlayIcon.mockClear();
    vi.spyOn(process, 'platform', 'get').mockReturnValue('linux');
    setCompletionBadge({ count: 1, icon: png, description: '' });
    expect(win.setOverlayIcon).not.toHaveBeenCalled();
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32');
    setNotificationMainWindow({ ...win, isDestroyed: () => true } as never);
    setCompletionBadge({ count: 1, icon: png, description: '' });
    expect(win.setOverlayIcon).not.toHaveBeenCalled();
  });

  it('registers the badge on the existing IPC provider', () => {
    initNotificationBridge();
    expect(ipcBridge.notification.setCompletionBadge.provider).toHaveBeenCalledWith(setCompletionBadge);
  });
});

describe('showNotification', () => {
  it('shows a native notification when the main window is not focused', async () => {
    setNotificationMainWindow(makeWindow(false) as never);
    await showNotification({ title: 'AionUi', body: 'done', conversation_id: 'c1' });
    expect(FakeElectronNotification.instances).toHaveLength(1);
    expect(FakeElectronNotification.instances[0].show).toHaveBeenCalledTimes(1);
  });

  it('does not notify when the main window is focused', async () => {
    setNotificationMainWindow(makeWindow(true) as never);
    await showNotification({ title: 'AionUi', body: 'done', conversation_id: 'c1' });
    expect(FakeElectronNotification.instances).toHaveLength(0);
  });

  it('does not notify when the setting is disabled', async () => {
    notificationEnabled = false;
    setNotificationMainWindow(makeWindow(false) as never);
    await showNotification({ title: 'AionUi', body: 'done', conversation_id: 'c1' });
    expect(FakeElectronNotification.instances).toHaveLength(0);
  });

  it('focuses the window and emits notification.clicked on click', async () => {
    const win = makeWindow(false);
    setNotificationMainWindow(win as never);
    await showNotification({ title: 'AionUi', body: 'done', conversation_id: 'c1' });

    FakeElectronNotification.instances[0].handlers.click?.();

    expect(win.show).toHaveBeenCalledTimes(1);
    expect(win.focus).toHaveBeenCalledTimes(1);
    expect(clickedEmit).toHaveBeenCalledWith({ conversation_id: 'c1' });
  });

  it('logs when skipping because notifications are disabled in settings', async () => {
    notificationEnabled = false;
    setNotificationMainWindow(makeWindow(false) as never);
    await showNotification({ title: 'AionUi', body: 'done', conversation_id: 'c1' });
    expect(logSpy).toHaveBeenCalledWith('[Notification] Skipped: notifications are disabled in settings');
  });

  it('logs when skipping because the main window is focused', async () => {
    setNotificationMainWindow(makeWindow(true) as never);
    await showNotification({ title: 'AionUi', body: 'done', conversation_id: 'c1' });
    expect(logSpy).toHaveBeenCalledWith('[Notification] Skipped: main window is focused');
  });

  it('logs after calling show() including the isSupported result', async () => {
    setNotificationMainWindow(makeWindow(false) as never);
    await showNotification({ title: 'AionUi', body: 'done', conversation_id: 'c1' });
    expect(FakeElectronNotification.instances[0].show).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith('[Notification] show() called (isSupported=true)');
  });
});
