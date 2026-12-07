import { describe, it, expect } from 'vitest';
import type { Session, WebContents, WebFrameMain } from 'electron';
import { installPluginFramePolicy } from '@/process/startup/pluginFramePolicy';
describe('plugin frame network boundary', () => {
  it('retains identity after a frame changes its name and leaves host traffic alone', () => {
    let request:
      | ((details: { url: string; frame: WebFrameMain }, callback: (result: { cancel: boolean }) => void) => void)
      | undefined;
    let created: ((contents: WebContents) => void) | undefined;
    const listeners = new Map<string, (...args: unknown[]) => void>();
    const session = {
      webRequest: {
        onBeforeRequest: (listener: typeof request) => {
          request = listener;
        },
      },
    } as unknown as Session;
    installPluginFramePolicy(session, (listener) => {
      created = listener;
    });
    created!({
      on: (event: string, listener: (...args: unknown[]) => void) => {
        listeners.set(event, listener);
      },
    } as unknown as WebContents);
    const frame = { frameTreeNodeId: 42, name: 'aionui-plugin-test', parent: null } as unknown as WebFrameMain;
    listeners.get('frame-created')!(null, { frame });
    Object.assign(frame, { name: '' });
    let cancelled = false;
    request!({ url: 'http://127.0.0.1:1234/private', frame }, (value) => {
      cancelled = value.cancel;
    });
    expect(cancelled).toBe(true);
    request!(
      {
        url: 'https://allowed-model.invalid',
        frame: { frameTreeNodeId: 1, name: '', parent: null } as unknown as WebFrameMain,
      },
      (value) => {
        cancelled = value.cancel;
      }
    );
    expect(cancelled).toBe(false);
    let prevented = false;
    listeners.get('will-frame-navigate')!({
      url: 'https://external.invalid',
      frame,
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented).toBe(true);
  });
});
