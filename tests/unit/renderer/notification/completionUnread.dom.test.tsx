import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const handlers = vi.hoisted(() => ({
  stream: undefined as ((e: unknown) => void) | undefined,
  completed: undefined as ((e: unknown) => void) | undefined,
  list: undefined as ((e: unknown) => void) | undefined,
}));
vi.mock('@/renderer/utils/emitter', () => ({ addEventListener: vi.fn() }));
vi.mock('@/renderer/pages/conversation/utils/conversationCache', () => ({
  getConversationOrNull: () => new Promise(() => {}),
}));
vi.mock('@/common', () => ({
  ipcBridge: {
    database: {
      getUserConversations: {
        invoke: vi.fn().mockResolvedValue({
          items: [
            { id: 'health-check', extra: { is_health_check: true } },
            { id: 'team-member', extra: { team_id: 'team1' } },
          ],
        }),
      },
    },
    application: { writeRendererLog: { invoke: vi.fn().mockResolvedValue(undefined) } },
    conversation: {
      responseStream: {
        on: (fn: (e: unknown) => void) => {
          const previous = handlers.stream;
          handlers.stream = fn;
          return () => {
            handlers.stream = previous;
          };
        },
      },
      turnCompleted: {
        on: (fn: (e: unknown) => void) => {
          const previous = handlers.completed;
          handlers.completed = fn;
          return () => {
            handlers.completed = previous;
          };
        },
      },
      listChanged: {
        on: (fn: (e: unknown) => void) => {
          const previous = handlers.list;
          handlers.list = fn;
          return () => {
            handlers.list = previous;
          };
        },
      },
      confirmation: { remove: { on: vi.fn() } },
    },
  },
}));

import {
  markConversationStopRequested,
  useConversationListSync,
} from '@/renderer/pages/conversation/GroupedHistory/hooks/useConversationListSync';
import { useConversationRuntimeView } from '@/renderer/pages/conversation/runtime/useConversationRuntimeView';

describe('completed but not viewed conversations', () => {
  it('suppresses the cancelled finish via the shared runtime hook after switching conversations', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    const { result, unmount } = renderHook(() => ({
      list: useConversationListSync(),
      runtime: useConversationRuntimeView('shared-stop'),
    }));
    act(() => {
      result.current.runtime.markStopRequested('stopped-turn');
      result.current.list.setActiveConversation('other-conversation');
    });
    act(() => handlers.stream?.({ conversation_id: 'shared-stop', turn_id: 'stopped-turn', type: 'finish', data: {} }));
    expect(result.current.list.completionUnreadCount).toBe(0);
    await act(async () => {});
    unmount();
    vi.restoreAllMocks();
  });

  it('allows a successful finish after a rejected stop request', () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    const { result, unmount } = renderHook(() => ({
      list: useConversationListSync(),
      runtime: useConversationRuntimeView('stop-rejected'),
    }));
    act(() => {
      result.current.runtime.markStopRequested('rejected-turn');
      result.current.runtime.resetLocalGate('stop_failed');
      handlers.stream?.({ conversation_id: 'stop-rejected', turn_id: 'rejected-turn', type: 'finish', data: {} });
    });
    expect(result.current.list.hasCompletionUnread('stop-rejected')).toBe(true);
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    act(() => result.current.list.setActiveConversation('stop-rejected'));
    unmount();
    vi.restoreAllMocks();
  });

  it('excludes hidden health-check and team-member sessions from the taskbar count', async () => {
    const { result } = renderHook(() => useConversationListSync());
    await waitFor(() => expect(result.current.conversations).toEqual([]));
    act(() => {
      handlers.stream?.({ conversation_id: 'health-check', turn_id: 'hidden1', type: 'finish', data: {} });
      handlers.stream?.({ conversation_id: 'team-member', turn_id: 'hidden2', type: 'finish', data: {} });
    });
    expect(result.current.completionUnreadCount).toBe(0);
  });

  it('counts only successful unseen conversations and clears only the viewed conversation', () => {
    let focused = false;
    let hidden = false;
    vi.spyOn(document, 'hasFocus').mockImplementation(() => focused);
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    const { result } = renderHook(() => useConversationListSync());
    const stream = (id: string, turn: string, type = 'finish') =>
      act(() => handlers.stream?.({ conversation_id: id, turn_id: turn, type, data: {} }));
    const count = () => result.current.completionUnreadCount;

    stream('a', 'a1');
    stream('a', 'a1');
    stream('a', 'a2');
    stream('b', 'b1');
    expect(count()).toBe(2);
    act(() => result.current.setActiveConversation('a'));
    act(() => result.current.clearCompletionUnread('a'));
    expect(count()).toBe(2); // Merely navigating while backgrounded is not viewing.
    focused = true;
    act(() => window.dispatchEvent(new Event('focus')));
    expect(count()).toBe(1);
    stream('a', 'a1'); // Replay after viewing must not re-add.
    stream('a', 'a3'); // Foreground active conversation is already viewed.
    expect(count()).toBe(1);

    focused = false;
    stream('a', 'a4'); // Same selected conversation, other app in foreground.
    expect(count()).toBe(2);
    focused = true;
    hidden = true;
    act(() => window.dispatchEvent(new Event('focus')));
    expect(count()).toBe(2);
    hidden = false;
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(count()).toBe(1);
    act(() => result.current.setActiveConversation('b'));
    expect(count()).toBe(0);

    focused = false;
    stream('failed', 'e1', 'error');
    stream('failed', 'e1');
    act(() =>
      handlers.completed?.({ session_id: 'failed', turn_id: 'e1', state: 'ai_waiting_input', status: 'finished' })
    );
    stream('failed-status', 'e2', 'agent_status');
    act(() =>
      handlers.stream?.({
        conversation_id: 'failed-status',
        turn_id: 'e2',
        type: 'agent_status',
        data: { status: 'disconnected' },
      })
    );
    stream('failed-status', 'e2');
    act(() => markConversationStopRequested('stopped', 's1'));
    stream('stopped', 's1');
    act(() => handlers.completed?.({ session_id: 'stopped', turn_id: 's1', state: 'stopped', status: 'finished' }));
    stream('waiting', 'w1', 'ask');
    act(() => result.current.markManualUnread('manual'));
    expect(count()).toBe(0);

    stream('stopped', 's2'); // A later successful turn can notify normally.
    stream('delete', 'd1');
    act(() => handlers.list?.({ action: 'deleted', conversation_id: 'delete' }));
    expect(count()).toBe(1);
    act(() => markConversationStopRequested('stopped', 's3'));
    stream('stopped', 's3');
    expect(count()).toBe(1); // A new stopped turn does not erase an earlier unseen success.
    focused = true;
    act(() => result.current.setActiveConversation('stopped'));
    expect(count()).toBe(0);
    vi.restoreAllMocks();
  });
});
