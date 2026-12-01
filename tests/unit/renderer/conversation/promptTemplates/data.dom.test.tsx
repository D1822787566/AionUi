import React from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import {
  notifyPromptSourceChanged,
  PromptTemplatesProvider,
  usePromptTemplates,
} from '@/renderer/components/chat/SendBox/PromptTemplates/data';
import PromptLibrary from '@/renderer/components/chat/SendBox/PromptTemplates/Library';
import type { PersonalPrompt } from '@/renderer/components/chat/SendBox/PromptTemplates/types';

const api = vi.hoisted(() => ({
  request: vi.fn(),
  user: 'system_default_user',
  source: 'http://platform.local',
  callbacks: new Map<string, (event: unknown) => void>(),
  sourceCallback: (): void => {},
}));
vi.mock('@/common/adapter/httpBridge', () => ({
  httpRequest: (...args: unknown[]) => api.request(...args),
  isBackendHttpError: (error: unknown) => Boolean(error && typeof error === 'object' && 'code' in error),
  wsEmitter: (name: string) => ({
    on: (cb: (event: unknown) => void) => {
      api.callbacks.set(name, cb);
      return () => api.callbacks.delete(name);
    },
  }),
}));
vi.mock('@/common/config/configService', () => ({
  configService: {
    get: () => api.source,
    subscribe: (_key: string, callback: () => void) => {
      api.sourceCallback = callback;
      return () => {};
    },
  },
}));
let publicState: Record<string, unknown>;
let personal: PersonalPrompt[];
const publicTemplate = {
  id: '9eb6278e-62fb-44f4-981c-4c6bbb701151',
  name: '会议纪要',
  tags: ['办公'],
  body: '可见旧正文',
  publishedRevision: 1,
  publishedAt: '2026-11-19T00:00:00Z',
};
function wrapper({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <MemoryRouter>
      <PromptTemplatesProvider identityKey='desktop'>{children}</PromptTemplatesProvider>
    </MemoryRouter>
  );
}
beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({
      matches: false,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
  api.request.mockReset();
  api.user = 'system_default_user';
  api.source = 'http://platform.local';
  api.callbacks.clear();
  publicState = {
    sourceUrl: api.source,
    schemaVersion: 1,
    catalogRevision: 1,
    items: [publicTemplate],
    cacheAvailable: true,
    stale: false,
    syncing: false,
    refreshRecommended: false,
    lastSuccessAt: null,
    lastAttemptAt: null,
    lastErrorCode: null,
  };
  personal = [
    {
      id: '59c0f49d-f1cd-4d91-80a0-2480b5a10001',
      name: '我的模板',
      body: '个人正文',
      tags: [],
      revision: 1,
      origin: null,
      createdAt: '',
      updatedAt: '',
    },
  ];
  api.request.mockImplementation(async (method: string, path: string) => {
    if (path === '/api/system/current-user') return { id: api.user };
    if (path.endsWith('/public')) return structuredClone(publicState);
    if (path.endsWith('/personal') && method === 'GET') return { templates: structuredClone(personal) };
    if (path.endsWith('/favorites')) return { favorites: [] };
    if (path.endsWith('/sync')) return publicState;
    throw { code: 'PROMPT_REVISION_CONFLICT' };
  });
});
afterEach(cleanup);
it('scopes all results to the real Core user, rejects late results on a source change and retains personal data', async () => {
  const { result } = renderHook(() => usePromptTemplates(), { wrapper });
  await act(async () => {
    await result.current!.load();
  });
  expect(result.current!.userId).toBe('system_default_user');
  expect(result.current!.personal).toHaveLength(1);
  let release: ((value: unknown) => void) | undefined;
  api.request.mockImplementationOnce(async () => ({ id: api.user }));
  api.request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      })
  );
  let old: Promise<void>;
  act(() => {
    old = result.current!.load();
  });
  await waitFor(() => expect(typeof release).toBe('function'));
  await act(async () => {
    api.source = 'http://other.local';
    api.sourceCallback();
    release!(publicState);
    await old!;
  });
  expect(result.current!.publicState).toBeUndefined();
  expect(result.current!.personal[0].name).toBe('我的模板');
  expect(result.current!.sourceEpoch).toBeGreaterThan(0);
});
it('merges concurrent open checks, uses metadata events only for GET invalidation, and does not sync another user', async () => {
  const { result } = renderHook(() => usePromptTemplates(), { wrapper });
  publicState.refreshRecommended = true;
  await act(async () => {
    await Promise.all([result.current!.load(true), result.current!.load(true)]);
  });
  expect(api.request.mock.calls.filter(([method, path]) => method === 'POST' && path.endsWith('/sync'))).toHaveLength(
    1
  );
  api.request.mockClear();
  act(() =>
    api.callbacks.get('promptTemplates.changed')?.({ user_id: 'another-user', scope: 'public', sourceUrl: api.source })
  );
  expect(api.request).not.toHaveBeenCalled();
  await act(async () => {
    api.callbacks.get('promptTemplates.changed')?.({ user_id: api.user, scope: 'public', sourceUrl: api.source });
  });
  await waitFor(() => expect(api.request.mock.calls.some(([, path]) => path.endsWith('/public'))).toBe(true));
  expect(api.request.mock.calls.some(([method]) => method === 'POST')).toBe(false);
});
it('keeps the chosen visible body across background publication and searches Chinese', async () => {
  const onUse = vi.fn(async () => true);
  render(<PromptLibrary picker onUse={onUse} />, { wrapper });
  await waitFor(() => expect(screen.getByText('会议纪要', { selector: 'strong' })).toBeTruthy());
  fireEvent.click(screen.getByText('会议纪要', { selector: 'strong' }));
  publicState.items = [{ ...publicTemplate, body: '后台新正文', publishedRevision: 2 }];
  await act(async () => {
    api.callbacks.get('promptTemplates.changed')?.({ user_id: api.user, scope: 'public', sourceUrl: api.source });
  });
  await waitFor(() => expect(screen.getByText('后台新正文', { selector: 'span' })).toBeTruthy());
  fireEvent.click(screen.getByText('conversation.promptTemplates.insert'));
  await waitFor(() => expect(onUse).toHaveBeenCalled());
  expect(onUse.mock.calls[0][0].body).toBe('可见旧正文');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '找不到' } });
  expect(screen.getByText('conversation.promptTemplates.noMatches')).toBeTruthy();
});
it('preserves a conflicted edit until explicit reload reads the latest entity and revision', async () => {
  render(<PromptLibrary />, { wrapper });
  await waitFor(() => expect(screen.getByText('会议纪要', { selector: 'strong' })).toBeTruthy());
  fireEvent.click(screen.getByRole('tab', { name: 'conversation.promptTemplates.personal 1' }));
  fireEvent.click(screen.getByText('conversation.promptTemplates.edit'));
  const dialog = within(screen.getByRole('dialog'));
  const fields = dialog.getAllByRole('textbox');
  fireEvent.change(fields[0], { target: { value: '保留我的修改' } });
  fireEvent.change(fields[2], { target: { value: '用户刚编辑的正文' } });
  fireEvent.click(dialog.getByText('common.save'));
  await waitFor(() => expect(dialog.getByText('conversation.promptTemplates.reload')).toBeTruthy());
  expect(
    api.request.mock.calls.some(
      ([method, path, body]) => method === 'PUT' && path.endsWith(`/${personal[0].id}`) && body.expectedRevision === 1
    )
  ).toBe(true);
  expect(fields[0]).toHaveValue('保留我的修改');
  expect(fields[2]).toHaveValue('用户刚编辑的正文');
  const previous = api.request.getMockImplementation()!;
  api.request.mockImplementation(async (method: string, path: string) => {
    if (method === 'GET' && path.endsWith(`/${personal[0].id}`))
      return { template: { ...personal[0], name: '服务器最新版', body: '服务器正文', revision: 2 } };
    return previous(method, path);
  });
  fireEvent.click(dialog.getByText('conversation.promptTemplates.reload'));
  await waitFor(() => expect(fields[0]).toHaveValue('服务器最新版'));
  expect(fields[2]).toHaveValue('服务器正文');
  expect(api.request.mock.calls.some(([method, path]) => method === 'GET' && path.endsWith(`/${personal[0].id}`))).toBe(
    true
  );
});
it('reopens the current source after a successful setting save without changing personal ownership', async () => {
  const { result } = renderHook(() => usePromptTemplates(), { wrapper });
  await act(async () => {
    await result.current!.load();
  });
  api.source = 'http://new.local';
  publicState = { ...publicState, sourceUrl: api.source, items: [], catalogRevision: 0, cacheAvailable: false };
  await act(async () => {
    notifyPromptSourceChanged();
  });
  await waitFor(() => expect(result.current!.publicState?.sourceUrl).toBe(api.source));
  expect(result.current!.userId).toBe('system_default_user');
  expect(result.current!.personal).toHaveLength(1);
});
it('discards results when the source changes during the final identity check', async () => {
  const { result } = renderHook(() => usePromptTemplates(), { wrapper });
  await act(async () => {
    await result.current!.load();
  });
  const previous = api.request.getMockImplementation()!;
  let userReads = 0;
  let release: ((value: unknown) => void) | undefined;
  api.request.mockImplementation((method: string, path: string) => {
    if (path === '/api/system/current-user' && ++userReads === 2)
      return new Promise((resolve) => {
        release = resolve;
      });
    return previous(method, path);
  });
  let loading: Promise<void>;
  act(() => {
    loading = result.current!.load();
  });
  await waitFor(() => expect(release).toBeTypeOf('function'));
  await act(async () => {
    api.source = 'http://new.local';
    api.sourceCallback();
    release!({ id: api.user });
    await loading!;
  });
  expect(result.current!.publicState).toBeUndefined();
  expect(result.current!.personal[0].name).toBe('我的模板');
});
it('does not submit a mutation when its source changes during identity verification', async () => {
  const { result } = renderHook(() => usePromptTemplates(), { wrapper });
  await act(async () => {
    await result.current!.load();
  });
  let release: ((value: unknown) => void) | undefined;
  api.request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      })
  );
  let saving: Promise<unknown>;
  act(() => {
    saving = result.current!.save({ name: '新模板', body: '正文', tags: [] }).catch((error: unknown) => error);
  });
  await waitFor(() => expect(release).toBeTypeOf('function'));
  let error: unknown;
  await act(async () => {
    api.source = 'http://new.local';
    api.sourceCallback();
    release!({ id: api.user });
    error = await saving!;
  });
  expect(error).toEqual(new Error('PROMPT_USER_CHANGED'));
  expect(api.request.mock.calls.some(([method]) => method === 'POST' || method === 'PUT')).toBe(false);
});
