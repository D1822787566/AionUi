/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Reconcile wiring: `reconcileGeneratingFromRuntime` lets an authoritative
 * runtime summary (hydrate / send-accepted) relight the sidebar spinner when a
 * WS stream frame was missed (window reload/reconnect race). It must only
 * ever turn the flag ON — clearing stays exclusively with terminal stream
 * frames / turn.completed.
 */

import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const stream = vi.hoisted(() => ({ receive: (_event: unknown) => {} }));

vi.mock('@/common', () => ({
  ipcBridge: {
    database: {
      getUserConversations: { invoke: vi.fn(() => new Promise(() => {})) },
    },
    conversation: {
      listChanged: { on: () => () => {} },
      responseStream: {
        on: (handler: (event: unknown) => void) => {
          stream.receive = handler;
          return () => {};
        },
      },
      turnCompleted: { on: () => () => {} },
      confirmation: { remove: { on: () => () => {} } },
    },
    application: {
      writeRendererLog: { invoke: vi.fn().mockResolvedValue(undefined) },
    },
  },
}));

vi.mock('@/renderer/utils/emitter', () => ({ addEventListener: () => () => {} }));

import {
  reconcileGeneratingFromRuntime,
  useConversationListSync,
} from '@/renderer/pages/conversation/GroupedHistory/hooks/useConversationListSync';

describe('reconcileGeneratingFromRuntime', () => {
  it('updates two background sessions independently through child output and parent completion', () => {
    const { result } = renderHook(() => useConversationListSync());
    act(() => {
      for (const conversation_id of ['child-session-a', 'child-session-b']) {
        stream.receive({ type: 'subagent', conversation_id, turn_id: 't', data: { run: { status: 'completed' } } });
      }
    });
    expect(['child-session-a', 'child-session-b'].map(result.current.isConversationGenerating)).toEqual([true, true]);
    act(() => stream.receive({ type: 'finish', conversation_id: 'child-session-a', turn_id: 't', data: {} }));
    expect(['child-session-a', 'child-session-b'].map(result.current.isConversationGenerating)).toEqual([false, true]);
    act(() => stream.receive({ type: 'subagent', conversation_id: 'child-session-a', turn_id: 't', data: {} }));
    expect(result.current.isConversationGenerating('child-session-a')).toBe(false);
  });
  // Each test uses a distinct conversation id (conv-a/b/c/d) since the store
  // backing this hook is module-level and persists across tests in this file.

  it('marks a conversation generating when isProcessing is true', () => {
    const { result } = renderHook(() => useConversationListSync());

    act(() => {
      reconcileGeneratingFromRuntime('conv-a', true);
    });

    expect(result.current.isConversationGenerating('conv-a')).toBe(true);
  });

  it('does not touch other conversations when reconciling one id', () => {
    const { result } = renderHook(() => useConversationListSync());

    act(() => {
      reconcileGeneratingFromRuntime('conv-b', true);
    });

    expect(result.current.isConversationGenerating('conv-b')).toBe(true);
    expect(result.current.isConversationGenerating('conv-c')).toBe(false);
  });

  it('leaves the generating state unchanged when isProcessing is false', () => {
    const { result } = renderHook(() => useConversationListSync());

    act(() => {
      reconcileGeneratingFromRuntime('conv-d', false);
    });

    expect(result.current.isConversationGenerating('conv-d')).toBe(false);
  });
});
