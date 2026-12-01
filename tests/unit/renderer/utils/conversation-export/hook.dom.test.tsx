import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendHttpError } from '@/common/adapter/httpBridge';
import { useConversationExport } from '@/renderer/hooks/file/useConversationExport';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  messages: vi.fn(),
  audit: vi.fn(),
  runtime: vi.fn(),
  write: vi.fn(),
  choose: vi.fn(),
  error: vi.fn(),
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    conversation: { get: { invoke: mocks.get } },
    database: {
      getConversationCompactionAudit: { invoke: mocks.audit },
      getConversationRuntimeDiagnostics: { invoke: mocks.runtime },
    },
    fs: { writeFile: { invoke: mocks.write } },
    dialog: { showOpen: { invoke: mocks.choose } },
  },
}));
vi.mock('@/renderer/pages/conversation/utils/conversationCache', () => ({
  getConversationOrNull: (...args: unknown[]) => mocks.get(...args),
}));
vi.mock('@/renderer/utils/chat/messagePagination', () => ({
  loadAllConversationMessagesPaged: (...args: unknown[]) => mocks.messages(...args),
}));
vi.mock('@/renderer/utils/ui/clipboard', () => ({ copyText: vi.fn() }));
vi.mock('@arco-design/web-react', () => ({ Button: () => null }));

const httpError = (status: number) =>
  new BackendHttpError({ method: 'GET', path: '/diagnostics', status, body: { code: 'NOT_FOUND' } });

async function save() {
  const hook = renderHook(() =>
    useConversationExport({
      conversation_id: 'fixture',
      workspace: 'D:\\original',
      t: (key) => key,
      messageApi: { error: mocks.error },
    })
  );
  await act(async () => hook.result.current.openExportFlow());
  await act(async () => hook.result.current.selectDirectory());
  await act(async () => hook.result.current.submitFilename());
  return hook;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.get.mockResolvedValue({ id: 'fixture', name: 'Fixture', type: 'aionrs', extra: { skills: [] } });
  mocks.messages.mockResolvedValue([
    { id: 'm1', type: 'text', position: 'left', content: { content: 'original answer' } },
  ]);
  mocks.audit.mockResolvedValue({ items: [] });
  mocks.runtime.mockResolvedValue({
    schemaVersion: 1,
    status: 'complete',
    snapshotCutoff: 'fixture-cutoff',
    coverage: { reasons: [] },
    components: [],
    events: [],
  });
  mocks.choose.mockResolvedValue(['D:\\chosen']);
  mocks.write.mockResolvedValue(true);
});

describe('conversation diagnostic collection and save', () => {
  it('uses the chosen directory and preserves existing messages with runtime diagnostics', async () => {
    const hook = await save();
    const written = mocks.write.mock.calls[0][0];
    expect(written).toMatchObject({
      workspace: 'D:\\chosen',
      path: expect.stringMatching(/^D:\\chosen\\.+\.diagnostic\.md$/),
    });
    expect(written.data).toContain('original answer');
    expect(written.data).toContain('Runtime diagnostics: complete');
    hook.unmount();
  });

  it('exports explicitly unsupported runtime diagnostics with an old backend', async () => {
    mocks.runtime.mockRejectedValue(httpError(404));
    const hook = await save();
    expect(mocks.get).toHaveBeenCalledTimes(3);
    expect(mocks.write.mock.calls[0][0].data).toContain('backend_unsupported');
    hook.unmount();
  });

  it('retains messages while reporting independent runtime and audit read failures', async () => {
    mocks.runtime.mockRejectedValue(new Error('private path and token'));
    mocks.audit.mockRejectedValue(new Error('private audit detail'));
    const hook = await save();
    const text = mocks.write.mock.calls[0][0].data;
    expect(text).toContain('"completeToolExecutionHistory": false');
    expect(text).toContain('original answer');
    expect(text).not.toContain('private');
    hook.unmount();
  });

  it.each([401, 403])('does not save an export after HTTP %i', async (status) => {
    mocks.runtime.mockRejectedValue(httpError(status));
    const hook = await save();
    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.error).toHaveBeenCalledWith('messages.export.saveFailed');
    hook.unmount();
  });

  it('does not treat a deleted conversation as a missing legacy route', async () => {
    mocks.runtime.mockRejectedValue(httpError(404));
    mocks.get
      .mockResolvedValueOnce({ id: 'fixture', type: 'aionrs', extra: {} })
      .mockResolvedValueOnce({ id: 'fixture', type: 'aionrs', extra: {} })
      .mockRejectedValue(httpError(404));
    const hook = await save();
    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.error).toHaveBeenCalledWith('messages.export.saveFailed');
    hook.unmount();
  });
});
