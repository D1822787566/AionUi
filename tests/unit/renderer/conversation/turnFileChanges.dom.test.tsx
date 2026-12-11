import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { act, fireEvent, render, screen, waitFor, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TurnFileChanges } from '@/common/types/platform/turnFileChanges';
import type { TMessage } from '@/common/chat/chatLib';
import TurnChanges from '@/renderer/pages/conversation/Messages/MessageFileChanges/TurnChanges';
import { useTurnChanges } from '@/renderer/pages/conversation/Messages/MessageFileChanges/useTurnChanges';
import { fileChangePlacements } from '@/renderer/pages/conversation/Messages/MessageFileChanges/placement';
const { launch, diff, list, listeners } = vi.hoisted(() => ({
  launch: vi.fn(),
  diff: vi.fn(),
  list: vi.fn(),
  listeners: new Map<string, (data: unknown) => void>(),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, data?: { count: number }) => (data?.count !== undefined ? `${key}:${data.count}` : key),
  }),
}));
vi.mock('@/renderer/hooks/file/usePreviewLauncher', () => ({ usePreviewLauncher: () => ({ launchPreview: launch }) }));
vi.mock('@/common', () => ({
  ipcBridge: {
    conversation: {
      listTurnFileChanges: { invoke: list },
      getTurnFileDiff: { invoke: diff },
      fileChanges: {
        on: (fn: (data: unknown) => void) => {
          listeners.set('changes', fn);
          return () => listeners.delete('changes');
        },
      },
      realtimeReconnected: {
        on: (fn: (data: unknown) => void) => {
          listeners.set('connect', fn);
          return () => listeners.delete('connect');
        },
      },
    },
  },
}));
const summary = (turn = 'turn', revision = 1): TurnFileChanges => ({
  schema_version: 1,
  conversation_id: 'conversation',
  turn_id: turn,
  revision,
  phase: 'completed',
  collection_scope: 'B_declared_local_writes',
  completeness: 'complete',
  reason_codes: [],
  added: 4,
  removed: 2,
  files: Array.from({ length: 4 }, (_, i) => ({
    file_id: `file${i}`,
    path: `dir${i}/same.txt`,
    change_type: 'modified',
    before_hash: 'a',
    after_hash: 'b',
    call_ids: ['call'],
    diff_state: 'available',
    added: 1,
    removed: 0,
    reason_codes: [],
  })),
});
describe('turn file changes', () => {
  it('opens immutable saved history without supplying a path to the current-file loader', async () => {
    const record = summary();
    diff.mockResolvedValue({ diff_state: 'available', patch: 'SAVED_PATCH' });
    render(<TurnChanges summary={record} />);
    expect(screen.queryByText('dir3/same.txt')).not.toBeInTheDocument();
    expect(screen.queryByText('conversation.fileChanges.phases.completed')).not.toBeInTheDocument();
    expect(screen.queryByText('conversation.fileChanges.knownText')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('conversation.fileChanges.view'));
    await waitFor(() =>
      expect(launch).toHaveBeenCalledWith(
        expect.objectContaining({ diffContent: 'SAVED_PATCH', contentType: 'diff', editable: false })
      )
    );
    expect(launch.mock.calls.at(-1)![0]).not.toHaveProperty('relativePath');
    expect(screen.getByText('dir3/same.txt')).toBeVisible();
  });
  it('keeps file paths and current-file actions free of Arco text-button fill', () => {
    diff.mockResolvedValue({ diff_state: 'available', patch: 'SAVED_PATCH' });
    render(<TurnChanges summary={summary()} />);
    const path = screen.getAllByTestId('turn-file-path')[0];
    expect(path.tagName).toBe('BUTTON');
    expect(path).toHaveAttribute('type', 'button');
    expect(path).toHaveAttribute('title', 'dir0/same.txt');
    expect(path).not.toHaveClass('arco-btn');
  });
  it('keeps the card border and dark-theme text on explicit theme tokens', () => {
    const css = readFileSync(
      path.resolve(
        'packages/desktop/src/renderer/pages/conversation/Messages/MessageFileChanges/TurnChanges.module.css'
      ),
      'utf8'
    );
    const block = (selector: string) => css.match(new RegExp(`\\.${selector}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
    expect(block('card')).toContain('border: 1px solid var(--border-base)');
    expect(block('card')).toContain('background: var(--bg-1)');
    expect(block('card')).toContain('color: var(--text-primary)');
    expect(block('title')).toContain('color: var(--text-primary)');
    expect(block('pathButton')).toContain('color: var(--primary)');
    expect(block('added')).toContain('color: var(--success)');
    expect(block('removed')).toContain('color: var(--danger)');
    const card = render(<TurnChanges summary={summary()} />).container.querySelector(
      '[data-testid="turn-file-changes"]'
    );
    expect(card).not.toHaveClass('border-1');
    expect(card).not.toHaveClass('text-13px');
    expect(card?.querySelector('.text-t-secondary')).toBeNull();
  });
  it('retries a failed history read without invoking a writing tool or losing selected file', async () => {
    diff.mockRejectedValueOnce(new Error('storage')).mockResolvedValueOnce({ diff_state: 'conflict', patch: null });
    render(<TurnChanges summary={summary()} />);
    fireEvent.click(screen.getByText('dir0/same.txt'));
    fireEvent.click(await screen.findByText('common.retry'));
    await screen.findByText('conversation.fileChanges.states.conflict');
    expect(diff.mock.calls.at(-1)![0].file_id).toBe('file0');
  });
  it('keeps binaries separate from text statistics and shows canceled/partial state', () => {
    const record = summary();
    record.phase = 'canceled';
    record.completeness = 'partial';
    record.files[0] = { ...record.files[0], diff_state: 'binary', added: null, removed: null };
    render(<TurnChanges summary={record} />);
    expect(screen.getByText('conversation.fileChanges.states.binary')).toBeVisible();
    expect(screen.getByText('conversation.fileChanges.phases.canceled')).toBeVisible();
    expect(screen.getByText('conversation.fileChanges.partial')).toBeVisible();
  });
  it('does not claim success or insert a streaming card for collecting/empty-complete records', () => {
    const record = summary();
    record.phase = 'collecting';
    const result = render(<TurnChanges summary={record} />);
    expect(screen.queryByTestId('turn-file-changes')).not.toBeInTheDocument();
    result.rerender(<TurnChanges summary={{ ...record, phase: 'completed', files: [] }} />);
    expect(screen.queryByTestId('turn-file-changes')).not.toBeInTheDocument();
  });
  it('places each complete turn after its last real item, including canceled tools without final text', () => {
    const messages = [
      { id: 'u', backend_turn_id: 't', position: 'right' },
      { id: 'tool', backend_turn_id: 't' },
      { id: 'final', backend_turn_id: 't' },
      { id: 'next', position: 'right' },
      { id: 'canceled', backend_turn_id: 'c' },
    ] as TMessage[];
    const rows = [
      { id: 'u' },
      { id: 'p', sourceMessageIds: ['tool'] },
      { id: 'final' },
      { id: 'next' },
      { id: 'canceled' },
    ];
    expect([...fileChangePlacements(rows, messages)]).toEqual([
      [2, ['t']],
      [4, ['c']],
    ]);
    expect([
      ...fileChangePlacements(rows, messages.map(({ backend_turn_id: _turn, ...message }) => message) as TMessage[]),
    ]).toEqual([]);
  });
  it('rejects stale revisions and other conversations and restores newer data on reconnect', async () => {
    list.mockResolvedValue({ turns: [summary()], uncollected_turn_ids: [] });
    const hook = renderHook(() => useTurnChanges('conversation', ['turn']));
    await waitFor(() => expect(hook.result.current.turns.turn.revision).toBe(1));
    act(() => listeners.get('changes')!({ summary: summary('turn', 3) }));
    act(() => listeners.get('changes')!({ summary: summary('turn', 2) }));
    expect(hook.result.current.turns.turn.revision).toBe(3);
    act(() => listeners.get('changes')!({ summary: { ...summary('turn', 4), conversation_id: 'other' } }));
    expect(hook.result.current.turns.turn.revision).toBe(3);
    list.mockResolvedValue({ turns: [summary('turn', 5)], uncollected_turn_ids: [] });
    act(() => listeners.get('connect')!({}));
    await waitFor(() => expect(hook.result.current.turns.turn.revision).toBe(5));
  });
  it('clears cross-conversation state and reports read/storage failures as errors, not zero changes', async () => {
    list.mockRejectedValue(new Error('offline'));
    const hook = renderHook(({ id }) => useTurnChanges(id, ['turn']), { initialProps: { id: 'conversation' } });
    await waitFor(() => expect(hook.result.current.error).toBe(true));
    hook.rerender({ id: 'other' });
    expect(hook.result.current.turns).toEqual({});
  });
});
