import React from 'react';
import { act, fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConversationCapabilities } from '@/common/adapter/ipcBridge';
import type { SlashCommandItem } from '@/common/chat/slash/types';
import CapabilityPicker from '@/renderer/components/chat/SendBox/CapabilityPicker';
import { Menu } from '@arco-design/web-react';

const { update } = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock('@/common', () => ({ ipcBridge: { conversation: { updateCapabilities: { invoke: update } } } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const state: ConversationCapabilities = {
  revision: 7,
  skill_ids: ['existing', 'missing'],
  mcp_ids: ['old-mcp'],
  mcp_statuses: [],
  supports_session_update: true,
  supports_turn_selection: true,
};
const commands: SlashCommandItem[] = ['existing', 'new'].map((name) => ({
  name,
  description: `${name} description`,
  kind: 'template',
  source: 'skill',
  capability: { kind: 'skill', key: name },
}));
const setup = (extra: Partial<React.ComponentProps<typeof CapabilityPicker>> = {}) => {
  const props = {
    scope: 'skill' as const,
    inline: true,
    conversationId: 'conversation',
    capabilities: state,
    commands,
    onClose: vi.fn(),
    onSaved: vi.fn(),
    onSelect: vi.fn(),
    ...extra,
  };
  return {
    ...render(<CapabilityPicker {...props} />, {
      wrapper: ({ children }) => <Menu>{children}</Menu>,
    }),
    props,
  };
};
const checkbox = (name: string) => screen.getByRole('checkbox', { name });
const add = () => screen.getByRole('button', { name: 'conversation.capabilities.addSelected' });
afterEach(cleanup);
beforeEach(() => {
  update.mockReset();
  update.mockResolvedValue({ ...state, revision: 8, skill_ids: ['existing', 'missing', 'new'] });
});
describe('capability append and management', () => {
  it('locks saved items but keeps pending items reversible until an explicit save', () => {
    setup();
    expect(checkbox('existing')).toBeDisabled();
    expect(add()).toBeDisabled();
    fireEvent.click(checkbox('new'));
    expect(checkbox('new')).toBeChecked();
    fireEvent.click(checkbox('new'));
    expect(add()).toBeDisabled();
    expect(update).not.toHaveBeenCalled();
  });
  it('appends the union of both complete saved sets including unavailable identities', async () => {
    const { props } = setup();
    fireEvent.click(checkbox('new'));
    fireEvent.click(add());
    await waitFor(() => expect(props.onSaved).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith({
      conversation_id: 'conversation',
      expected_revision: 7,
      skill_ids: ['existing', 'missing', 'new'],
      mcp_ids: ['old-mcp'],
    });
  });
  it('retains pending selection on a failed save and never changes the draft or saved set', async () => {
    update.mockRejectedValue(new Error('SAVE_FAILURE'));
    const { props } = setup();
    fireEvent.click(checkbox('new'));
    fireEvent.click(add());
    await screen.findByText('SAVE_FAILURE');
    expect(checkbox('new')).toBeChecked();
    expect(props.onSaved).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();
  });
  it('cancels pending selection without a save', () => {
    const { props } = setup();
    fireEvent.click(checkbox('new'));
    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
    expect(props.onClose).toHaveBeenCalledOnce();
    expect(update).not.toHaveBeenCalled();
  });
  it('keeps removal in the separate management operation', async () => {
    setup({ scope: 'session' });
    fireEvent.click(checkbox('existing'));
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(expect.objectContaining({ skill_ids: ['missing'], mcp_ids: ['old-mcp'] }))
    );
  });
  it('refreshes a conflicting revision without silently resubmitting or losing pending items', async () => {
    update.mockRejectedValueOnce(new Error('CAPABILITY_REVISION_CONFLICT'));
    const newer = { ...state, revision: 9, skill_ids: [...state.skill_ids, 'other-window'] };
    const refresh = vi.fn().mockResolvedValue(newer);
    const { rerender, props } = setup({ onRefresh: refresh });
    fireEvent.click(checkbox('new'));
    fireEvent.click(add());
    await screen.findByText('conversation.capabilities.revisionConflict');
    rerender(<CapabilityPicker {...props} capabilities={newer} />);
    expect(checkbox('new')).toBeChecked();
    expect(update).toHaveBeenCalledOnce();
    fireEvent.click(add());
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({ expected_revision: 9, skill_ids: ['existing', 'missing', 'other-window', 'new'] })
      )
    );
  });
  it('prevents duplicate submissions while the first save is pending', async () => {
    let finish!: (value: ConversationCapabilities) => void;
    update.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    setup();
    fireEvent.click(checkbox('new'));
    fireEvent.click(add());
    fireEvent.click(add());
    expect(update).toHaveBeenCalledOnce();
    await act(async () => finish(state));
  });
  it.each([{ busy: true }, { capabilities: { ...state, supports_session_update: false } }])(
    'does not offer configuration mutation when blocked: %j',
    (extra) => {
      setup(extra);
      expect(checkbox('new')).toBeDisabled();
      expect(add()).toBeDisabled();
    }
  );
  it('distinguishes catalog errors with retry from a genuinely empty catalog', () => {
    const retry = vi.fn();
    const { rerender, props } = setup({ error: new Error('catalog'), onRetry: retry });
    fireEvent.click(screen.getByRole('button', { name: 'common.retry' }));
    expect(retry).toHaveBeenCalledOnce();
    rerender(<CapabilityPicker {...props} error={undefined} commands={[]} />);
    expect(screen.getByText('conversation.capabilities.empty')).toBeInTheDocument();
    expect(screen.queryByText('conversation.capabilities.directoryFailed')).not.toBeInTheDocument();
  });
  it('removes only the saved Skill and retains pending additions without closing the menu', async () => {
    update.mockResolvedValue({ ...state, revision: 8, skill_ids: ['missing'] });
    const { props } = setup();
    fireEvent.click(checkbox('new'));
    fireEvent.click(screen.getByRole('button', { name: 'common.remove existing' }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({
        conversation_id: 'conversation',
        expected_revision: 7,
        skill_ids: ['missing'],
        mcp_ids: ['old-mcp'],
      })
    );
    expect(checkbox('new')).toBeChecked();
    expect(props.onClose).not.toHaveBeenCalled();
  });
  it('removes an MCP without changing the saved Skill set', async () => {
    setup({
      scope: 'mcp',
      commands: [{ name: 'old-server', kind: 'template', source: 'mcp', capability: { kind: 'mcp', key: 'old-mcp' } }],
    });
    fireEvent.click(screen.getByRole('button', { name: 'common.remove old-server' }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(expect.objectContaining({ skill_ids: ['existing', 'missing'], mcp_ids: [] }))
    );
  });
  it('can remove a saved identity that has disappeared from the catalog', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'common.remove missing' }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(expect.objectContaining({ skill_ids: ['existing'], mcp_ids: ['old-mcp'] }))
    );
  });
  it('keeps saved and pending selections when removal fails', async () => {
    update.mockRejectedValue(new Error('REMOVE_FAILED'));
    const { props } = setup();
    fireEvent.click(checkbox('new'));
    fireEvent.click(screen.getByRole('button', { name: 'common.remove existing' }));
    await screen.findByText('REMOVE_FAILED');
    expect(checkbox('existing')).toBeChecked();
    expect(checkbox('new')).toBeChecked();
    expect(props.onSaved).not.toHaveBeenCalled();
  });
  it.each([{ busy: true }, { capabilities: { ...state, supports_session_update: false } }])(
    'blocks removal when configuration is not writable: %j',
    (extra) => {
      setup(extra);
      expect(screen.getByRole('button', { name: 'common.remove existing' })).toBeDisabled();
    }
  );
  it('refreshes a removal revision conflict without a silent retry', async () => {
    update.mockRejectedValue(new Error('CAPABILITY_REVISION_CONFLICT'));
    const refresh = vi.fn().mockResolvedValue({ ...state, revision: 9 });
    setup({ onRefresh: refresh });
    fireEvent.click(screen.getByRole('button', { name: 'common.remove existing' }));
    await screen.findByText('conversation.capabilities.revisionConflict');
    expect(refresh).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledOnce();
  });
  it('keeps the removal list usable after the server returns a new saved set', async () => {
    const next = { ...state, revision: 8, skill_ids: ['missing'] };
    update.mockResolvedValue(next);
    const { props, rerender } = setup();
    fireEvent.click(checkbox('new'));
    fireEvent.click(screen.getByRole('button', { name: 'common.remove existing' }));
    await waitFor(() => expect(props.onSaved).toHaveBeenCalledWith(next));
    rerender(<CapabilityPicker {...props} capabilities={next} />);
    expect(checkbox('new')).toBeChecked();
    expect(checkbox('existing')).not.toBeDisabled();
  });
  it('blocks duplicate removal and addition while a removal is being saved', async () => {
    let finish!: (value: ConversationCapabilities) => void;
    update.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    setup();
    const remove = screen.getByRole('button', { name: 'common.remove existing' });
    fireEvent.click(remove);
    fireEvent.click(remove);
    expect(update).toHaveBeenCalledOnce();
    expect(checkbox('new')).toBeDisabled();
    await act(async () => finish(state));
  });
});
