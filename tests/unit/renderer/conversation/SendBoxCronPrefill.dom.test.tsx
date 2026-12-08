/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { capabilityToken, type CapabilityMention } from '@/common/chat/slash/capabilities';
import GuidInputCard from '@/renderer/pages/guid/components/GuidInputCard';
import CapabilityPicker from '@/renderer/components/chat/SendBox/CapabilityPicker';
import { ipcBridge } from '@/common';
import { EditorView } from '@codemirror/view';
import React, { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

const { layoutState } = vi.hoisted(() => ({
  layoutState: { isMobile: false },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key,
  }),
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    fs: {
      listAvailableSkills: { invoke: vi.fn().mockResolvedValue([{ name: 'report', description: '整理报告' }]) },
      listWorkspaceFiles: { invoke: vi.fn().mockResolvedValue([]) },
    },
    mcpService: {
      listServers: {
        invoke: vi
          .fn()
          .mockResolvedValue([{ id: 'report-server', name: 'report', description: '查询进展', enabled: true }]),
      },
    },
    conversation: {
      updateCapabilities: { invoke: vi.fn() },
      getCapabilities: {
        invoke: vi.fn().mockResolvedValue({
          revision: 0,
          skill_ids: [],
          mcp_ids: [],
          mcp_statuses: [],
          supports_session_update: true,
          supports_turn_selection: true,
        }),
      },
    },
  },
}));

vi.mock('@/renderer/hooks/chat/useInputFocusRing', () => ({
  useInputFocusRing: () => ({
    activeBorderColor: 'var(--color-primary-6)',
    inactiveBorderColor: 'var(--color-border-2)',
    activeShadow: 'none',
  }),
}));

vi.mock('@/renderer/hooks/context/ConversationContext', () => ({
  useConversationContextSafe: () => ({
    conversation_id: 'sendbox-prefill-conversation',
    type: 'acp',
  }),
}));

vi.mock('@/renderer/hooks/context/LayoutContext', () => ({
  useLayoutContext: () => ({ isMobile: layoutState.isMobile }),
}));

vi.mock('@/renderer/pages/conversation/Preview', () => ({
  usePreviewContext: () => ({
    setSendBoxHandler: vi.fn(),
    domSnippets: [],
    removeDomSnippet: vi.fn(),
    clearDomSnippets: vi.fn(),
  }),
}));

vi.mock('@/renderer/pages/conversation/Messages/hooks', () => ({
  useMessageList: () => [],
}));

vi.mock('@/renderer/hooks/file/useConversationExport', () => ({
  useConversationExport: () => ({
    isOpen: false,
    showMenu: false,
    step: 'menu',
    filename: '',
    pathPreview: '',
    menuItems: [],
    activeIndex: 0,
    loading: false,
    openExportFlow: vi.fn(),
    closeExportFlow: vi.fn(),
    handleKeyDown: vi.fn(),
    onSelectMenuItem: vi.fn(),
    setActiveIndex: vi.fn(),
    setFilename: vi.fn(),
    submitFilename: vi.fn(),
  }),
}));

vi.mock('@/renderer/components/chat/BtwOverlay/useBtwCommand', () => ({
  useBtwCommand: () => ({
    answer: '',
    question: '',
    isLoading: false,
    isOpen: false,
    ask: vi.fn(),
    dismiss: vi.fn(),
  }),
}));

vi.mock('@/renderer/hooks/file/useDragUpload', () => ({
  useDragUpload: () => ({ isFileDragging: false, dragHandlers: {} }),
}));

vi.mock('@/renderer/hooks/file/usePasteService', () => ({
  usePasteService: () => ({ onPaste: vi.fn(), onFocus: vi.fn() }),
}));

vi.mock('@/renderer/hooks/file/useUploadState', () => ({
  useUploadState: () => ({ isUploading: false }),
}));

vi.mock('@/renderer/hooks/file/useAbortUploadsOnConversationChange', () => ({
  useAbortUploadsOnConversationChange: vi.fn(),
}));

vi.mock('@/renderer/hooks/system/useLiveTranscriptInsertion', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/renderer/hooks/system/useLiveTranscriptInsertion')>();
  return {
    ...actual,
    useLiveTranscriptInsertion: () => ({ handleLiveTranscript: vi.fn() }),
  };
});

vi.mock('@/renderer/utils/emitter', () => ({
  emitter: { emit: vi.fn() },
  useAddEventListener: vi.fn(),
}));

vi.mock('@/renderer/components/chat/BtwOverlay', () => ({ default: () => null }));
vi.mock('@/renderer/components/chat/SpeechInputButton', () => ({ default: () => null }));
vi.mock('@/renderer/components/media/UploadProgressBar', () => ({ default: () => null }));
vi.mock('@/renderer/pages/guid/components/GuidWorkspaceFootnote', () => ({ default: () => null }));

import SendBox from '@/renderer/components/chat/SendBox';
import { requestConversationSendBoxPrefill } from '@/renderer/hooks/chat/useSendBoxDraft';

const SendBoxHarness = () => {
  const [value, setValue] = useState('Existing draft');
  return <SendBox value={value} onChange={setValue} onSend={vi.fn().mockResolvedValue(undefined)} />;
};

const CapabilityHarness = ({
  onSend = vi.fn().mockResolvedValue(undefined),
}: {
  onSend?: (input: string, capabilities?: CapabilityMention[]) => Promise<void>;
}) => {
  const [input, setInput] = useState('🙂 前文 /rep 后文');
  const [capabilities, setCapabilities] = useState<CapabilityMention[]>([]);
  return (
    <SWRConfig value={{ provider: () => new Map() }}>
      <SendBox
        value={input}
        onChange={setInput}
        selectedCapabilities={capabilities}
        onSelectedCapabilitiesChange={setCapabilities}
        onSend={onSend}
      />
    </SWRConfig>
  );
};

// Always reacquire the active input: adding/removing the last token switches editors.
function currentInput() {
  const node = screen.queryByTestId('sendbox-compact-input');
  if (!node) {
    const textarea = (screen.queryByTestId('sendbox-input') ?? screen.getByTestId('guid-input')) as HTMLTextAreaElement;
    return {
      node: textarea,
      value: textarea.value,
      select: (caret: number) => {
        textarea.focus();
        textarea.setSelectionRange(caret, caret);
        fireEvent.keyUp(textarea, { key: 'ArrowRight' });
      },
      append: (text: string) => fireEvent.change(textarea, { target: { value: textarea.value + text } }),
    };
  }
  const view = EditorView.findFromDOM(node)!;
  return {
    node,
    value: view.state.doc.toString(),
    select: (caret: number) =>
      act(() => {
        view.focus();
        view.dispatch({ selection: { anchor: caret } });
      }),
    append: (text: string) => act(() => view.dispatch({ changes: { from: view.state.doc.length, insert: text } })),
  };
}
async function selectCapability(kind: 'Skill' | 'MCP') {
  const input = currentInput();
  input.select(input.value.lastIndexOf('/rep') + 4);
  const options = await screen.findAllByRole('option');
  fireEvent.click(options.find((option) => option.textContent?.includes(kind))!);
  await waitFor(() => expect(currentInput().value).toContain(`[${kind} · report ×]`));
}

describe('SendBox structured capability interaction', () => {
  it('saves an explicit empty selection only after backend confirmation, allowing removed capabilities to be unchecked', async () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();
    const state = {
      revision: 4,
      skill_ids: ['removed-skill'],
      mcp_ids: [],
      mcp_statuses: [],
      supports_session_update: true,
      supports_turn_selection: true,
    };
    vi.mocked(ipcBridge.conversation.updateCapabilities.invoke).mockResolvedValue({
      ...state,
      revision: 5,
      skill_ids: [],
    });
    render(
      <CapabilityPicker
        scope='session'
        conversationId='picker-conversation'
        capabilities={state}
        commands={[]}
        onSelect={vi.fn()}
        onSaved={onSaved}
        onClose={onClose}
      />
    );
    fireEvent.click(await screen.findByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ revision: 5, skill_ids: [] })));
    expect(ipcBridge.conversation.updateCapabilities.invoke).toHaveBeenCalledWith({
      conversation_id: 'picker-conversation',
      expected_revision: 4,
      skill_ids: [],
      mcp_ids: [],
    });
    expect(onClose).toHaveBeenCalledOnce();
  });
  it('keeps the picker selection open after a failed save', async () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();
    vi.mocked(ipcBridge.conversation.updateCapabilities.invoke).mockRejectedValue(
      new Error('CAPABILITY_REVISION_CONFLICT')
    );
    render(
      <CapabilityPicker
        scope='session'
        conversationId='picker-conversation'
        capabilities={{
          revision: 4,
          skill_ids: ['removed-skill'],
          mcp_ids: [],
          mcp_statuses: [],
          supports_session_update: true,
          supports_turn_selection: true,
        }}
        commands={[]}
        onSelect={vi.fn()}
        onSaved={onSaved}
        onClose={onClose}
      />
    );
    fireEvent.click(await screen.findByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'common.save' })).not.toHaveClass('arco-btn-loading')
    );
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('CAPABILITY_REVISION_CONFLICT')).toBeVisible();
  });
  it('shows unsupported backends without an actionable save button', () => {
    render(
      <CapabilityPicker
        scope='session'
        capabilities={{
          revision: 0,
          skill_ids: [],
          mcp_ids: [],
          mcp_statuses: [],
          supports_session_update: false,
          supports_turn_selection: false,
        }}
        commands={[]}
        onSelect={vi.fn()}
        onSaved={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText('conversation.capabilities.unsupported')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'common.save' })).toBeDisabled();
  });
  it('selects at the caret without replacing surrounding text or executing, and deletes/undoes a label', async () => {
    layoutState.isMobile = false;
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(<CapabilityHarness onSend={onSend} />);
    await selectCapability('Skill');
    expect(currentInput().value).toBe('🙂 前文 [Skill · report ×] 后文');
    expect(onSend).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'conversation.capabilities.remove' }));
    await waitFor(() => expect(currentInput().value).toBe('🙂 前文  后文'));
    fireEvent.keyDown(currentInput().node, { key: 'z', ctrlKey: true });
    expect(currentInput().value).toBe('🙂 前文 [Skill · report ×] 后文');
    fireEvent.keyDown(currentInput().node, { key: 'y', ctrlKey: true });
    expect(currentInput().value).toBe('🙂 前文  后文');
  });
  it('passes the selected Skill and same-name MCP identities with their own UTF-16 ranges', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(<CapabilityHarness onSend={onSend} />);
    await selectCapability('Skill');
    currentInput().append(' /rep');
    await selectCapability('MCP');
    fireEvent.keyDown(currentInput().node, { key: 'Enter' });
    await waitFor(() => expect(onSend).toHaveBeenCalledOnce());
    expect(onSend.mock.calls[0][1]).toMatchObject([
      { kind: 'skill', key: 'report', start: 6, end: 24 },
      { kind: 'mcp', key: 'report-server' },
    ]);
    expect(onSend.mock.calls[0][0]).toBe('🙂 前文 [Skill · report ×] 后文 [MCP · report ×]');
  });
  it('keeps the selected text and label after an HTTP send failure', async () => {
    const onSend = vi.fn().mockRejectedValue(new Error('CAPABILITY_UNAVAILABLE'));
    render(<CapabilityHarness onSend={onSend} />);
    await selectCapability('Skill');
    fireEvent.keyDown(currentInput().node, { key: 'Enter' });
    await waitFor(() => expect(onSend).toHaveBeenCalledOnce());
    await waitFor(() => expect(currentInput().value).toBe('🙂 前文 [Skill · report ×] 后文'));
    expect(screen.getByRole('button', { name: 'conversation.capabilities.remove' })).toBeInTheDocument();
  });
  it('does not select or send during composition, and Esc only dismisses the menu', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(<CapabilityHarness onSend={onSend} />);
    const textarea = screen.getByTestId('sendbox-input') as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(10, 10);
    fireEvent.keyUp(textarea, { key: 'ArrowRight' });
    await screen.findAllByRole('option');
    fireEvent.compositionStart(textarea);
    fireEvent.keyDown(textarea, { key: 'Enter', isComposing: true, keyCode: 229 });
    expect(onSend).not.toHaveBeenCalled();
    expect(textarea.value).toBe('🙂 前文 /rep 后文');
    fireEvent.compositionEnd(textarea);
    await screen.findAllByRole('option');
    fireEvent.keyDown(textarea, { key: 'Escape' });
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(textarea.value).toBe('🙂 前文 /rep 后文');
  });
});

it('renders removable inline capabilities on the new-conversation input and restores them with undo', async () => {
  const initial = capabilityToken({ kind: 'skill', name: 'report' });
  const GuidHarness = () => {
    const [input, setInput] = useState(`前文 ${initial} 后文`);
    const [capabilities, setCapabilities] = useState<CapabilityMention[]>([
      { kind: 'skill', key: 'report', name: 'report', start: 3, end: 21 },
    ]);
    return (
      <GuidInputCard
        draftId='ccs-guid'
        input={input}
        onInputChange={setInput}
        capabilities={capabilities}
        onCapabilitiesChange={setCapabilities}
        onKeyDown={vi.fn()}
        onPaste={vi.fn()}
        onFocus={vi.fn()}
        onBlur={vi.fn()}
        placeholder=''
        isInputActive={false}
        isFileDragging={false}
        activeBorderColor=''
        inactiveBorderColor=''
        activeShadow=''
        dragHandlers={{}}
        files={[]}
        onRemoveFile={vi.fn()}
        actionRow={() => null}
        workspaceDir=''
        onSelectWorkspace={vi.fn()}
        onClearWorkspace={vi.fn()}
      />
    );
  };
  render(<GuidHarness />);
  const remove = await screen.findByRole('button', { name: 'conversation.capabilities.remove' });
  expect(remove.parentElement?.textContent).toBe('report');
  fireEvent.click(remove);
  await waitFor(() => expect(currentInput().value).toBe('前文  后文'));
  fireEvent.keyDown(currentInput().node, { key: 'z', ctrlKey: true });
  expect(currentInput().value).toBe(`前文 ${initial} 后文`);
});

describe('SendBox scheduled-task prefill', () => {
  it.each([false, true])('places the workspace entry after Draft box when multiline=%s', (multiline) => {
    layoutState.isMobile = false;
    render(
      <SendBox
        value='Draft'
        onSend={vi.fn().mockResolvedValue(undefined)}
        onAddToDraft={vi.fn()}
        defaultMultiLine={multiline}
        lockMultiLine={multiline}
        afterDraftAction={<span data-testid='workspace-entry'>Project directory</span>}
      />
    );
    const draft = screen.getByTestId('sendbox-add-to-draft-btn');
    const workspace = screen.getByTestId('workspace-entry');
    expect(workspace.closest('.sendbox-left-tool-group')).toContainElement(draft);
    expect(draft.compareDocumentPosition(workspace) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('preserves the draft, focuses the mounted desktop input, and moves the caret to the end', async () => {
    layoutState.isMobile = false;
    render(
      <div>
        <button type='button'>Outside focus target</button>
        <SendBoxHarness />
      </div>
    );

    const textarea = screen.getByTestId('sendbox-input') as HTMLTextAreaElement;
    screen.getByRole('button', { name: 'Outside focus target' }).focus();
    expect(textarea).not.toHaveFocus();

    act(() => {
      requestConversationSendBoxPrefill('sendbox-prefill-conversation', 'Create with /cron in AionUi');
    });

    await waitFor(() => expect(textarea).toHaveValue('Existing draft\nCreate with /cron in AionUi'));
    await waitFor(() => expect(textarea).toHaveFocus());
    expect(textarea.selectionStart).toBe(textarea.value.length);
    expect(textarea.selectionEnd).toBe(textarea.value.length);
  });

  it('does not force focus on mobile', async () => {
    layoutState.isMobile = true;
    render(
      <div>
        <button type='button'>Mobile outside target</button>
        <SendBoxHarness />
      </div>
    );

    const textarea = screen.getByTestId('sendbox-input') as HTMLTextAreaElement;
    screen.getByRole('button', { name: 'Mobile outside target' }).focus();

    act(() => {
      requestConversationSendBoxPrefill('sendbox-prefill-conversation', 'Create with /cron in AionUi');
    });

    await waitFor(() => expect(textarea).toHaveValue('Existing draft\nCreate with /cron in AionUi'));
    expect(textarea).not.toHaveFocus();
  });

  it('chains consecutive requests before the controlled value rerenders', async () => {
    layoutState.isMobile = false;
    render(<SendBoxHarness />);
    const textarea = screen.getByTestId('sendbox-input') as HTMLTextAreaElement;

    act(() => {
      requestConversationSendBoxPrefill('sendbox-prefill-conversation', 'First /cron prompt');
      requestConversationSendBoxPrefill('sendbox-prefill-conversation', 'Second /cron prompt');
    });

    await waitFor(() => expect(textarea).toHaveValue('Existing draft\nFirst /cron prompt\nSecond /cron prompt'));
    expect(textarea).toHaveFocus();
    expect(textarea.selectionStart).toBe(textarea.value.length);
  });

  it('keeps the prefill when the textarea cannot be focused', async () => {
    layoutState.isMobile = false;
    render(<SendBoxHarness />);
    const textarea = screen.getByTestId('sendbox-input') as HTMLTextAreaElement;
    const outsideTarget = document.createElement('button');
    document.body.append(outsideTarget);
    outsideTarget.focus();

    const originalQuerySelector = Element.prototype.querySelector;
    const querySelectorSpy = vi.spyOn(Element.prototype, 'querySelector').mockImplementation(function (selector) {
      if (selector === 'textarea' && (this as Element).classList.contains('sendbox-panel')) return null;
      return originalQuerySelector.call(this, selector);
    });

    act(() => {
      requestConversationSendBoxPrefill('sendbox-prefill-conversation', 'Create with /cron in AionUi');
    });

    await waitFor(() => expect(textarea).toHaveValue('Existing draft\nCreate with /cron in AionUi'));
    expect(outsideTarget).toHaveFocus();

    querySelectorSpy.mockRestore();
    outsideTarget.remove();
  });
});
