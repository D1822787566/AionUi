import React, { useRef, useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { PromptTemplatesProvider, usePromptTemplates } from '@/renderer/components/chat/SendBox/PromptTemplates/data';
import {
  computePromptInsertion,
  usePromptInsertion,
  type PromptInsertion,
} from '@/renderer/components/chat/SendBox/PromptTemplates/usePromptInsertion';
import PromptTrigger from '@/renderer/components/chat/SendBox/PromptTemplates/Trigger';
import type { PromptChoice } from '@/renderer/components/chat/SendBox/PromptTemplates/types';

const api = vi.hoisted(() => ({
  request: vi.fn(),
  coreUser: 'core-user',
  listeners: new Map<string, (data: unknown) => void>(),
}));
vi.mock('@/common/adapter/httpBridge', () => ({
  httpRequest: (...args: unknown[]) => api.request(...args),
  isBackendHttpError: (error: unknown) => Boolean(error && typeof error === 'object' && 'code' in error),
  wsEmitter: (event: string) => ({
    on: (callback: (data: unknown) => void) => {
      api.listeners.set(event, callback);
      return () => api.listeners.delete(event);
    },
  }),
}));
vi.mock('@/common/config/configService', () => ({
  configService: { get: () => undefined, subscribe: () => () => {} },
}));
const template = {
  id: '9eb6278e-62fb-44f4-981c-4c6bbb701151',
  name: '会议纪要',
  tags: ['办公'],
  body: '模板😀\n{{cursor}}',
  publishedRevision: 1,
  publishedAt: '2026-11-19T00:00:00Z',
};
let insertion: PromptInsertion;
let choice: PromptChoice;
let composing: React.RefObject<boolean>;
function Harness({
  target = 'conversation-a',
  trigger = false,
}: {
  target?: string;
  trigger?: boolean;
}): React.ReactElement {
  const [input, setInput] = useState('前😀选中后');
  const textarea = useRef<HTMLTextAreaElement>(null);
  composing = useRef(false);
  const data = usePromptTemplates();
  insertion = usePromptInsertion({
    input,
    setInput,
    target,
    getTextarea: () => textarea.current,
    isComposing: composing,
  });
  choice = data?.choices('public')[0] as PromptChoice;
  return (
    <>
      <textarea
        aria-label='draft'
        ref={textarea}
        value={input}
        onChange={(event) => setInput(event.target.value)}
        onKeyDown={insertion.handleUndoKeyDown}
      />
      <span data-testid='files'>attachment.pdf · @@会话引用</span>
      <button onClick={() => void data?.load()}>load</button>
      {trigger && <PromptTrigger insertion={insertion} />}
    </>
  );
}
function App({ target, trigger }: { target?: string; trigger?: boolean }): React.ReactElement {
  return (
    <MemoryRouter>
      <PromptTemplatesProvider identityKey='desktop'>
        <Harness target={target} trigger={trigger} />
      </PromptTemplatesProvider>
    </MemoryRouter>
  );
}
beforeEach(() => {
  api.request.mockReset();
  api.coreUser = 'core-user';
  api.listeners.clear();
  api.request.mockImplementation(async (_method: string, path: string) => {
    if (path === '/api/system/current-user') return { id: api.coreUser };
    if (path.endsWith('/public'))
      return {
        sourceUrl: 'http://platform.local',
        items: [template],
        catalogRevision: 1,
        schemaVersion: 1,
        cacheAvailable: true,
        stale: false,
        syncing: false,
        refreshRecommended: false,
        lastSuccessAt: null,
        lastAttemptAt: null,
        lastErrorCode: null,
      };
    if (path.endsWith('/personal')) return { templates: [] };
    if (path.endsWith('/favorites')) return { favorites: [] };
    throw new Error(path);
  });
});
afterEach(cleanup);
async function ready(): Promise<HTMLTextAreaElement> {
  fireEvent.click(screen.getByText('load'));
  await waitFor(() => expect(choice?.id).toBe(template.id));
  return screen.getByLabelText('draft');
}
describe('prompt insertion transaction', () => {
  it('uses UTF-16 selection offsets, preserves other draft state and supports a single undo', async () => {
    render(<App trigger />);
    const input = await ready();
    input.setSelectionRange(3, 5);
    const anchor = insertion.capture()!;
    await act(async () => {
      expect(await insertion.insert(choice, anchor)).toBe(true);
    });
    expect(input.value).toBe('前😀模板😀\n{{cursor}}后');
    expect(input.selectionStart).toBe(3 + template.body.length);
    expect(document.activeElement).toBe(input);
    expect(screen.getByTestId('files').textContent).toBe('attachment.pdf · @@会话引用');
    expect(screen.queryByRole('button', { name: 'conversation.promptTemplates.undo' })).toBeNull();
    expect(screen.queryByText('conversation.promptTemplates.inserted')).toBeNull();
    expect(fireEvent.keyDown(input, { ctrlKey: true, shiftKey: true, key: 'Z' })).toBe(true);
    expect(fireEvent.keyDown(input, { ctrlKey: true, isComposing: true, key: 'z' })).toBe(true);
    expect(input.value).toBe('前😀模板😀\n{{cursor}}后');
    expect(fireEvent.keyDown(input, { ctrlKey: true, key: 'z' })).toBe(false);
    expect(input.value).toBe('前😀选中后');
    expect([input.selectionStart, input.selectionEnd]).toEqual([3, 5]);
    expect(fireEvent.keyDown(input, { ctrlKey: true, key: 'z' })).toBe(true);
  });
  it('rejects an old selection after editing or conversation switch and never overwrites later edits with undo', async () => {
    const view = render(<App />);
    const input = await ready();
    const old = insertion.capture()!;
    fireEvent.change(input, { target: { value: '后来编辑' } });
    await act(async () => {
      expect(await insertion.insert(choice, old)).toBe(false);
    });
    const current = insertion.capture()!;
    await act(async () => {
      expect(await insertion.insert(choice, current)).toBe(true);
    });
    fireEvent.change(input, { target: { value: '后续新文本' } });
    expect(fireEvent.keyDown(input, { metaKey: true, key: 'z' })).toBe(true);
    expect(input.value).toBe('后续新文本');
    const beforeSwitch = insertion.capture()!;
    view.rerender(<App target='conversation-b' />);
    await act(async () => {
      expect(await insertion.insert(choice, beforeSwitch)).toBe(false);
    });
    expect(input.value).toBe('后续新文本');
  });
  it('rejects composition, a changed Core user, destroyed inputs, and a sent draft', async () => {
    const view = render(<App />);
    const input = await ready();
    let anchor = insertion.capture()!;
    composing.current = true;
    await act(async () => {
      expect(await insertion.insert(choice, anchor)).toBe(false);
    });
    composing.current = false;
    act(() => insertion.invalidate());
    await act(async () => {
      expect(await insertion.insert(choice, anchor)).toBe(false);
    });
    anchor = insertion.capture()!;
    api.coreUser = 'different-core-user';
    await act(async () => {
      expect(await insertion.insert(choice, anchor)).toBe(false);
    });
    expect(input.value).toBe('前😀选中后');
    const detached = insertion;
    view.unmount();
    expect(await detached.insert(choice, anchor)).toBe(false);
  });
  it('keeps /prompt on cancel and replaces only its command range after selection', async () => {
    render(<App trigger />);
    const input = await ready();
    fireEvent.change(input, { target: { value: '/prompt ' } });
    act(() => {
      insertion.requestPicker(true);
    });
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'conversation.promptTemplates.search' }), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(input.value).toBe('/prompt ');
    act(() => insertion.requestPicker(true));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'conversation.promptTemplates.insert' }));
    await waitFor(() => expect(input.value).toBe(template.body));
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(fireEvent.keyDown(input, { ctrlKey: true, key: 'z' })).toBe(false);
    expect(input.value).toBe('/prompt ');
  });
  it('inserts at the end without a valid selection and does not expand template variables', () => {
    expect(computePromptInsertion('abc', 100, 101, '{{cursor}}')).toEqual({ text: 'abc{{cursor}}', caret: 13 });
  });
});
