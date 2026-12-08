import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Menu } from '@arco-design/web-react';
import type { ConversationCapabilities } from '@/common/adapter/ipcBridge';
import type { SlashCommandItem } from '@/common/chat/slash/types';
import CapabilityPicker from '@/renderer/components/chat/SendBox/CapabilityPicker';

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
  return { ...render(<CapabilityPicker {...props} />, { wrapper: ({ children }) => <Menu>{children}</Menu> }), props };
};
const checkbox = (name: string) => screen.getByRole('checkbox', { name });
afterEach(cleanup);
beforeEach(() => {
  update.mockReset();
  update.mockImplementation(async (input) => ({
    ...state,
    revision: input.expected_revision + 1,
    skill_ids: input.skill_ids,
    mcp_ids: input.mcp_ids,
  }));
});

describe('direct conversation capability checkboxes', () => {
  it('has no batch footer, separate remove button, or duplicate saved-status label', () => {
    setup();
    expect(screen.queryByRole('button', { name: 'conversation.capabilities.addSelected' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'common.cancel' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /common.remove/ })).not.toBeInTheDocument();
    expect(screen.queryByText('conversation.capabilities.alreadyAdded')).not.toBeInTheDocument();
    expect(checkbox('existing')).not.toBeDisabled();
  });
  it('saves a checked Skill immediately while retaining other saved and missing identities', async () => {
    const { props } = setup();
    fireEvent.click(checkbox('new'));
    await waitFor(() => expect(props.onSaved).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith({
      conversation_id: 'conversation',
      expected_revision: 7,
      skill_ids: ['existing', 'missing', 'new'],
      mcp_ids: ['old-mcp'],
    });
    expect(checkbox('new')).toBeChecked();
    expect(props.onClose).not.toHaveBeenCalled();
  });
  it('unchecks an existing Skill directly without uninstalling or altering the MCP set', async () => {
    const { props } = setup();
    fireEvent.click(checkbox('existing'));
    await waitFor(() => expect(props.onSaved).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ skill_ids: ['missing'], mcp_ids: ['old-mcp'] }));
    expect(checkbox('existing')).not.toBeChecked();
  });
  it('unchecks a saved MCP without altering the Skill set', async () => {
    const { props } = setup({
      scope: 'mcp',
      commands: [{ name: 'old-server', kind: 'template', source: 'mcp', capability: { kind: 'mcp', key: 'old-mcp' } }],
    });
    fireEvent.click(checkbox('old-server'));
    await waitFor(() => expect(props.onSaved).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ skill_ids: ['existing', 'missing'], mcp_ids: [] }));
  });
  it('allows unchecking an identity that disappeared from the catalog', async () => {
    const { props } = setup();
    fireEvent.click(checkbox('missing'));
    await waitFor(() => expect(props.onSaved).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ skill_ids: ['existing'], mcp_ids: ['old-mcp'] }));
  });
  it('uses the confirmed new revision and set for the next click even before parent cache refresh', async () => {
    const { props } = setup();
    fireEvent.click(checkbox('new'));
    await waitFor(() => expect(props.onSaved).toHaveBeenCalledOnce());
    fireEvent.click(checkbox('existing'));
    await waitFor(() => expect(props.onSaved).toHaveBeenCalledTimes(2));
    expect(update).toHaveBeenLastCalledWith(
      expect.objectContaining({ expected_revision: 8, skill_ids: ['missing', 'new'], mcp_ids: ['old-mcp'] })
    );
  });
  it.each(['new', 'existing'])('keeps the original check state when saving %s fails', async (name) => {
    update.mockRejectedValue(new Error('SAVE_FAILED'));
    const { props } = setup();
    fireEvent.click(checkbox(name));
    await screen.findByText('SAVE_FAILED');
    expect(checkbox('new')).not.toBeChecked();
    expect(checkbox('existing')).toBeChecked();
    expect(props.onSaved).not.toHaveBeenCalled();
  });
  it('refreshes a revision conflict and requires another click instead of automatically overwriting', async () => {
    const newer = { ...state, revision: 9, skill_ids: ['existing', 'missing', 'other-window'] };
    const refresh = vi.fn().mockResolvedValue(newer);
    update.mockRejectedValueOnce(new Error('CAPABILITY_REVISION_CONFLICT'));
    setup({ onRefresh: refresh });
    fireEvent.click(checkbox('new'));
    await screen.findByText('conversation.capabilities.revisionConflict');
    expect(update).toHaveBeenCalledOnce();
    expect(checkbox('new')).not.toBeChecked();
    fireEvent.click(checkbox('new'));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
    expect(update).toHaveBeenLastCalledWith(
      expect.objectContaining({ expected_revision: 9, skill_ids: ['existing', 'missing', 'other-window', 'new'] })
    );
  });
  it('blocks all checkbox mutations while one save is pending', async () => {
    let finish!: (value: ConversationCapabilities) => void;
    update.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    setup();
    fireEvent.click(checkbox('new'));
    fireEvent.click(checkbox('existing'));
    expect(update).toHaveBeenCalledOnce();
    expect(checkbox('new')).toBeDisabled();
    expect(checkbox('existing')).toBeDisabled();
    await act(async () => finish({ ...state, revision: 8, skill_ids: ['existing', 'missing', 'new'] }));
  });
  it.each([{ busy: true }, { capabilities: { ...state, supports_session_update: false } }])(
    'blocks additions and removals when configuration is not writable: %j',
    (extra) => {
      setup(extra);
      expect(checkbox('new')).toBeDisabled();
      expect(checkbox('existing')).toBeDisabled();
      expect(update).not.toHaveBeenCalled();
    }
  );
  it('distinguishes a catalog failure with retry from a genuinely empty catalog', () => {
    const retry = vi.fn();
    const { rerender, props } = setup({ error: new Error('catalog'), onRetry: retry });
    fireEvent.click(screen.getByRole('button', { name: 'common.retry' }));
    expect(retry).toHaveBeenCalledOnce();
    rerender(<CapabilityPicker {...props} error={undefined} commands={[]} />);
    expect(screen.getByText('conversation.capabilities.empty')).toBeInTheDocument();
    expect(screen.queryByText('conversation.capabilities.directoryFailed')).not.toBeInTheDocument();
  });
  it('preserves explicit save for the legacy session editor', async () => {
    setup({ scope: 'session' });
    fireEvent.click(checkbox('existing'));
    expect(update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith(expect.objectContaining({ skill_ids: ['missing'] })));
  });
});
