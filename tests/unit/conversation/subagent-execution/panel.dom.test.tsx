import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import conversation from '@/renderer/services/i18n/locales/zh-CN/conversation.json';
import type { SubagentRun, SubagentEntry } from '@/common/types/platform/subagentTypes';

const api = vi.hoisted(() => ({
  listSubagents: { invoke: vi.fn(), provider: vi.fn() },
  listSubagentEntries: { invoke: vi.fn(), provider: vi.fn() },
  responseStream: { on: vi.fn(() => () => {}), emit: vi.fn() },
  realtimeReconnected: { on: vi.fn(() => () => {}), emit: vi.fn() },
}));
const markdownRenders = vi.hoisted(() => vi.fn());
vi.mock('react-markdown', async (importOriginal) => {
  const { default: Markdown } = await importOriginal<typeof import('react-markdown')>();
  return {
    default: (props: React.ComponentProps<typeof Markdown>) => {
      markdownRenders(props.children);
      return <Markdown {...props} />;
    },
  };
});
vi.mock('@/common', () => ({ ipcBridge: { conversation: api } }));
import {
  subagents,
  useSubagentPanelOpen,
} from '@/renderer/pages/conversation/components/ChatLayout/SubagentExecution/store';
import TaskList from '@/renderer/pages/conversation/components/ChatLayout/SubagentExecution/TaskList';
import Panel from '@/renderer/pages/conversation/components/ChatLayout/SubagentExecution/Panel';
const run = (id: string, index = 0): SubagentRun => ({
  child_run_id: id,
  conversation_id: 'c',
  turn_id: 't',
  parent_call_id: 'aionrs-spawn',
  task_index: index,
  name: `任务${index + 1}`,
  prompt: '检查真实任务',
  status: 'running',
  started_at: Date.now(),
  ended_at: null,
  elapsed_ms: null,
  result: null,
  seq: 1,
  incomplete: false,
});
const tool: SubagentEntry = {
  child_run_id: 'a',
  entry_id: 'tool-1',
  position: 1,
  kind: 'tool',
  name: 'Read',
  content: '',
  input: '{"file_path":"sample.txt"}',
  output: '<script>window.pwned=true</script>',
  status: 'completed',
  started_at: 1,
  ended_at: 2,
  seq: 1,
};
const i18n = createInstance();
beforeEach(async () => {
  await i18n.init({
    lng: 'zh-CN',
    resources: { 'zh-CN': { translation: { conversation } } },
    interpolation: { escapeValue: false },
  });
  api.listSubagents.invoke.mockResolvedValue({ items: [run('a'), run('b', 1)], next_cursor: null });
  api.listSubagentEntries.invoke.mockImplementation(({ child_run_id }: { child_run_id: string }) =>
    Promise.resolve({ items: child_run_id === 'a' ? [tool] : [], next_cursor: null })
  );
  subagents.activate('c');
});
afterEach(() => {
  cleanup();
  subagents.activate(null);
  vi.clearAllMocks();
});
function mount() {
  return render(
    <I18nextProvider i18n={i18n}>
      <TaskList conversationId='c' parentCallId='aionrs-spawn' />
      <Panel />
    </I18nextProvider>
  );
}
describe('approved subagent interactions with real Arco controls', () => {
  it('keeps layout hosts stable through child output while opening and closing still update them', async () => {
    const renders = vi.fn();
    function Host() {
      const open = useSubagentPanelOpen('c');
      renders(open);
      return null;
    }
    render(<Host />);
    await waitFor(() => expect(subagents.getSnapshot().runs.a).toBeDefined());
    const initial = renders.mock.calls.length;
    for (let seq = 2; seq <= 51; seq++) {
      act(() => subagents.receive({ run: { ...subagents.getSnapshot().runs.a, seq }, entries: [], durable: true }));
    }
    expect(renders).toHaveBeenCalledTimes(initial);
    act(() => subagents.open(subagents.getSnapshot().runs.a));
    for (let seq = 2; seq <= 51; seq++) {
      act(() => subagents.receive({ run: { ...subagents.getSnapshot().runs.b, seq }, entries: [], durable: true }));
    }
    expect(renders).toHaveBeenCalledTimes(initial + 1);
    act(() => subagents.close());
    expect(renders).toHaveBeenCalledTimes(initial + 2);
  });
  it('keeps latest-output control outside the scroll region and follows history and final results', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /任务1/ }));
    await screen.findByRole('button', { name: '工具详情' });
    const scroller = document.querySelector<HTMLElement>('[data-subagent-scroll]')!;
    Object.defineProperties(scroller, {
      scrollHeight: { configurable: true, value: 2000 },
      clientHeight: { configurable: true, value: 400 },
    });
    fireEvent.wheel(scroller, { deltaY: -100 });
    const latest = screen.getByRole('button', { name: '回到最新步骤' });
    expect(scroller.contains(latest)).toBe(false);
    fireEvent.click(latest);
    expect(scroller.scrollTop).toBe(2000);
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 2400 });
    await act(async () => subagents.loadEntries('a', true));
    expect(scroller.scrollTop).toBe(2400);
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 2800 });
    act(() =>
      subagents.receive({
        run: { ...subagents.getSnapshot().runs.a, seq: 2, status: 'completed', result: 'final' },
        entries: [],
        durable: true,
      })
    );
    expect(scroller.scrollTop).toBe(2800);
    expect(screen.getByRole('button', { name: '跟随最新步骤' })).toBeVisible();
  });
  it('preserves an upward reading position, resumes at the bottom and ignores clicks in content', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /任务1/ }));
    await screen.findByRole('button', { name: '工具详情' });
    const scroller = document.querySelector<HTMLElement>('[data-subagent-scroll]')!;
    Object.defineProperties(scroller, {
      scrollHeight: { configurable: true, value: 2000 },
      clientHeight: { configurable: true, value: 400 },
    });
    scroller.scrollTop = 100;
    fireEvent.wheel(scroller, { deltaY: -50 });
    act(() => subagents.receive({ run: { ...subagents.getSnapshot().runs.a, seq: 2 }, entries: [], durable: true }));
    expect(scroller.scrollTop).toBe(100);
    scroller.scrollTop = 1600;
    fireEvent.scroll(scroller);
    fireEvent.pointerDown(screen.getByRole('heading', { name: '任务1' }));
    act(() => subagents.receive({ run: { ...subagents.getSnapshot().runs.a, seq: 3 }, entries: [], durable: true }));
    expect(scroller.scrollTop).toBe(2000);
    expect(screen.getByRole('button', { name: '跟随最新步骤' })).toHaveAttribute('aria-pressed', 'true');
  });
  it('does not parse unchanged long Markdown again when another child updates', async () => {
    const content = 'Unchanged history paragraph.\n\n'.repeat(500);
    api.listSubagentEntries.invoke.mockResolvedValue({
      items: [{ ...tool, kind: 'text', content }],
      next_cursor: null,
    });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /任务1/ }));
    await waitFor(() => expect(markdownRenders.mock.calls.some(([value]) => value === content)).toBe(true));
    const count = markdownRenders.mock.calls.filter(([value]) => value === content).length;
    for (let seq = 2; seq <= 21; seq++) {
      act(() => subagents.receive({ run: { ...subagents.getSnapshot().runs.b, seq }, entries: [], durable: true }));
    }
    expect(markdownRenders.mock.calls.filter(([value]) => value === content)).toHaveLength(count);
  });
  it('only opens on click and keeps expanded tool details through selection, updates and completion', async () => {
    mount();
    const row = await screen.findByRole('button', { name: /任务1/ });
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    fireEvent.click(row);
    fireEvent.click(await screen.findByRole('button', { name: '工具详情' }));
    expect(screen.getByText(tool.output!)).toBeVisible();
    expect(document.querySelector('script')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '下一个子 agent' }));
    fireEvent.click(screen.getByRole('button', { name: '上一个子 agent' }));
    act(() =>
      subagents.receive({
        run: { ...subagents.getSnapshot().runs.a, status: 'completed', result: 'done', seq: 2 },
        entries: [],
        durable: true,
      })
    );
    expect(screen.getByRole('button', { name: '工具详情' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(tool.output!)).toBeVisible();
  });
  it('closes with Escape and returns focus to the originating task', async () => {
    mount();
    const row = await screen.findByRole('button', { name: /任务1/ });
    fireEvent.click(row);
    const close = await screen.findByRole('button', { name: '关闭执行详情' });
    await waitFor(() => expect(screen.getByRole('heading', { name: '任务1' })).toHaveFocus());
    fireEvent.keyDown(close, { key: 'Escape' });
    await waitFor(() => expect(row).toHaveFocus());
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });
  it('uses a full-region dialog at narrow widths and marks missing history', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 700 });
    mount();
    act(() => window.dispatchEvent(new Event('resize')));
    fireEvent.click(await screen.findByRole('button', { name: /任务1/ }));
    expect(await screen.findByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    act(() =>
      subagents.receive({ run: { ...subagents.getSnapshot().runs.a, incomplete: true }, entries: [], durable: false })
    );
    expect(screen.getByRole('status')).toHaveTextContent('部分执行过程');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
  });
});
