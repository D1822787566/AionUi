/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import CompactInput from '@/renderer/components/chat/SendBox/Capabilities/CompactInput';
import type { TextInputHandle } from '@/renderer/components/chat/SendBox/Capabilities/selection';
import FilePreview from '@/renderer/components/media/FilePreview';
import {
  reconcileCapabilityMentions,
  removeCapabilityMention,
  type CapabilityMention,
} from '@/common/chat/slash/capabilities';
import { isPlatformPrimaryModifier } from '@/renderer/utils/ui/keyboardShortcuts';
import UploadProgressBar from '@/renderer/components/media/UploadProgressBar';
import { useLayoutContext } from '@/renderer/hooks/context/LayoutContext';
import { useCompositionInput } from '@/renderer/hooks/chat/useCompositionInput';
import { Button, Input, Message } from '@arco-design/web-react';
import type { RefTextAreaType } from '@arco-design/web-react/es/Input';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PromptTrigger, usePromptInsertion } from '@/renderer/components/chat/SendBox/PromptTemplates';
import styles from '../index.module.css';
import GuidWorkspaceFootnote from './GuidWorkspaceFootnote';

type GuidInputCardProps = {
  draftId: string;
  inputHandleRef?: React.RefObject<TextInputHandle | null>;
  capabilities?: CapabilityMention[];
  onCapabilitiesChange?: (value: CapabilityMention[]) => void;
  onCaretChange?: (caret: number) => void;
  onSlashEnabledChange?: (enabled: boolean) => void;
  promptRequest?: number;
  disabled?: boolean;
  focusRequestKey?: string;
  // Input state
  input: string;
  onInputChange: (value: string) => void;
  onKeyDown: (event: React.KeyboardEvent) => void;
  onPaste: React.ClipboardEventHandler;
  onFocus: () => void;
  onBlur: () => void;
  placeholder: string;

  // Styling
  isInputActive: boolean;
  isFileDragging: boolean;
  activeBorderColor: string;
  inactiveBorderColor: string;
  activeShadow: string;
  dragHandlers: React.HTMLAttributes<HTMLDivElement>;

  // Files
  files: string[];
  onRemoveFile: (path: string) => void;

  // Action row
  actionRow: (promptTemplateButton: React.ReactNode) => React.ReactNode;
  slashCommandMenu?: React.ReactNode;

  // Workspace
  workspaceDir: string;
  onSelectWorkspace: (dir: string) => void;
  onClearWorkspace: () => void;
};

const GuidInputCard: React.FC<GuidInputCardProps> = ({
  draftId,
  inputHandleRef,
  capabilities = [],
  onCapabilitiesChange,
  onCaretChange,
  onSlashEnabledChange,
  promptRequest,
  disabled,
  focusRequestKey,
  input,
  onInputChange,
  onKeyDown,
  onPaste,
  onFocus,
  onBlur,
  placeholder,
  isInputActive,
  isFileDragging,
  activeBorderColor,
  inactiveBorderColor,
  activeShadow,
  dragHandlers,
  files,
  onRemoveFile,
  actionRow,
  slashCommandMenu,
  workspaceDir,
  onSelectWorkspace,
  onClearWorkspace,
}) => {
  const layout = useLayoutContext();
  const { t } = useTranslation();
  const isMobile = layout?.isMobile ?? false;
  const { compositionHandlers, isComposing, isComposingState } = useCompositionInput();
  const inputRef = useRef<RefTextAreaType | null>(null);
  const compactRef = useRef<TextInputHandle>(null);
  const getTextarea = useCallback(() => compactRef.current ?? inputRef.current?.dom ?? null, []);
  useLayoutEffect(() => {
    const handle = getTextarea();
    if (inputHandleRef) inputHandleRef.current = handle;
    return () => {
      if (inputHandleRef?.current === handle) inputHandleRef.current = null;
    };
  }, [inputHandleRef, capabilities.length, disabled, getTextarea]);
  const [pasted, setPasted] = useState(false);
  const undo = useRef<Array<{ input: string; capabilities: CapabilityMention[] }>>([]);
  const redo = useRef<Array<{ input: string; capabilities: CapabilityMention[] }>>([]);
  const previous = useRef({ input, capabilities });
  const applyingHistory = useRef(false);
  useLayoutEffect(() => {
    if (previous.current.input !== input) {
      if (applyingHistory.current) applyingHistory.current = false;
      else if (previous.current.capabilities.length || capabilities.length || undo.current.length) {
        undo.current.push(previous.current);
        if (undo.current.length > 100) undo.current.shift();
        redo.current = [];
      }
    }
    previous.current = { input, capabilities };
  }, [input, capabilities]);
  useEffect(() => {
    onSlashEnabledChange?.(!isComposingState && !pasted);
  }, [isComposingState, pasted, onSlashEnabledChange]);
  const removeCapability = (mention: CapabilityMention) => {
    const result = removeCapabilityMention(input, mention, capabilities);
    onInputChange(result.value);
    onCapabilitiesChange?.(result.mentions);
    requestAnimationFrame(() => {
      getTextarea()?.focus();
      getTextarea()?.setSelectionRange(result.caret, result.caret);
      onCaretChange?.(result.caret);
    });
  };
  const promptInsertion = usePromptInsertion({
    input,
    setInput: onInputChange,
    target: draftId,
    getTextarea,
    isComposing,
    active: !disabled,
  });
  useEffect(() => {
    if (promptRequest) promptInsertion.requestPicker(true);
  }, [promptRequest]);
  const textareaAutoSize = isMobile ? { minRows: 2, maxRows: 8 } : { minRows: 2, maxRows: 20 };

  useEffect(() => {
    if (!focusRequestKey || isMobile) return;
    getTextarea()?.focus();
    getTextarea()?.setSelectionRange(input.length, input.length);
  }, [focusRequestKey, input, isMobile]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (isComposing.current) return;
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) setPasted(false);
    if (isPlatformPrimaryModifier(e.nativeEvent) && ['z', 'y'].includes(e.key.toLowerCase())) {
      const isUndo = e.key.toLowerCase() === 'z' && !e.shiftKey;
      const from = isUndo ? undo.current : redo.current;
      const to = isUndo ? redo.current : undo.current;
      const snapshot = from.pop();
      if (snapshot) {
        e.preventDefault();
        to.push({ input, capabilities });
        applyingHistory.current = true;
        onInputChange(snapshot.input);
        onCapabilitiesChange?.(snapshot.capabilities);
        return;
      }
    }
    const textarea = getTextarea();
    if (
      textarea &&
      textarea.selectionStart === textarea.selectionEnd &&
      (e.key === 'Backspace' || e.key === 'Delete')
    ) {
      const caret = textarea.selectionStart;
      const mention = capabilities.find((m) =>
        e.key === 'Backspace' ? m.start < caret && caret <= m.end : m.start <= caret && caret < m.end
      );
      if (mention) {
        e.preventDefault();
        removeCapability(mention);
        return;
      }
    }
    if (promptInsertion.handleUndoKeyDown(e)) return;
    if (!e.shiftKey && (e.key === 'Enter' || e.key === 'Tab') && /^\/prompt\s*$/.test(input)) {
      e.preventDefault();
      promptInsertion.requestPicker(true);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) promptInsertion.invalidate();
    onKeyDown(e);
  };

  const handleChange = (value: string) => {
    promptInsertion.invalidate();
    const next = reconcileCapabilityMentions(input, value, capabilities);
    if (value && next.length < capabilities.length) Message.warning(t('conversation.capabilities.labelChanged'));
    onCapabilitiesChange?.(next);
    onInputChange(value);
  };
  const handlePaste: React.ClipboardEventHandler = (event) => {
    setPasted(true);
    const value = event.clipboardData?.getData('text/plain');
    const handle = getTextarea();
    if (compactRef.current && handle && value && !event.clipboardData.files.length) {
      event.preventDefault();
      const start = handle.selectionStart;
      const pastedText = value.replace(/\n\s*$/, '');
      handleChange(input.slice(0, start) + pastedText + input.slice(handle.selectionEnd));
      requestAnimationFrame(() => {
        getTextarea()?.setSelectionRange(start + pastedText.length, start + pastedText.length);
        onCaretChange?.(start + pastedText.length);
      });
    } else onPaste(event);
  };

  const borderColor = isFileDragging
    ? 'rgb(var(--primary-3))'
    : isInputActive
      ? activeBorderColor
      : inactiveBorderColor;

  return (
    <div
      className={`${styles.guidInputCardWrap} guid-input-card-shell relative rd-24px flex flex-col ${slashCommandMenu ? 'overflow-visible' : 'overflow-hidden'} transition-all duration-200 ${isFileDragging ? 'b b-solid border-dashed guid-input-card-shell--dragging' : ''}`}
      style={{
        zIndex: 1,
        transition: 'box-shadow 0.25s ease',
        width: isMobile ? 'calc(100% + 28px)' : undefined,
        marginLeft: isMobile ? -14 : undefined,
        marginRight: isMobile ? -14 : undefined,
        ...(isFileDragging
          ? {
              backgroundColor: 'var(--color-primary-light-1)',
              borderColor: 'rgb(var(--primary-3))',
              borderWidth: '1px',
            }
          : {
              boxShadow: isInputActive ? activeShadow : 'none',
            }),
      }}
      {...dragHandlers}
    >
      {/* inner white card — narrower than outer wrap */}
      <div
        className={`${styles.guidInputInner} relative p-12px flex flex-col bg-dialog-fill-0`}
        style={{
          transition: 'box-shadow 0.25s ease, border-color 0.25s ease',
          borderColor: isFileDragging ? 'rgb(var(--primary-3))' : borderColor,
          boxShadow: isInputActive && !isFileDragging ? activeShadow : 'none',
        }}
      >
        <div className={styles.capabilityEditor}>
          {capabilities.length > 0 ? (
            <CompactInput
              ref={compactRef}
              value={input}
              mentions={capabilities}
              references={[]}
              disabled={disabled}
              onChange={handleChange}
              onCaretChange={(caret) => onCaretChange?.(caret)}
              onRemove={removeCapability}
              onKeyDownCapture={handleKeyDown}
              onPaste={handlePaste}
              onFocus={onFocus}
              onBlur={onBlur}
              onMouseDown={() => undefined}
              onTouchStart={() => undefined}
              {...compositionHandlers}
            />
          ) : (
            <Input.TextArea
              disabled={disabled}
              ref={inputRef}
              autoSize={textareaAutoSize}
              placeholder={placeholder}
              spellCheck={false}
              className={`text-14px focus:b-none rounded-xl !bg-transparent !b-none !resize-none !py-0 !pe-0 !ps-7px ${styles.lightPlaceholder}`}
              value={input}
              onSelect={(event) => onCaretChange?.((event.currentTarget as HTMLTextAreaElement).selectionStart)}
              onKeyUp={(event) => onCaretChange?.((event.currentTarget as HTMLTextAreaElement).selectionStart)}
              onChange={handleChange}
              onPaste={handlePaste}
              onFocus={onFocus}
              onBlur={onBlur}
              {...compositionHandlers}
              onKeyDown={handleKeyDown}
              data-testid='guid-input'
            />
          )}
        </div>
        <div style={{ height: 12, flexShrink: 0 }} aria-hidden='true' />
        {files.length > 0 && (
          <div className='flex flex-wrap items-center gap-8px mt-12px mb-12px'>
            {files.map((path) => (
              <FilePreview key={path} path={path} onRemove={() => onRemoveFile(path)} />
            ))}
          </div>
        )}
        <UploadProgressBar source='sendbox' />
        {actionRow(<PromptTrigger insertion={promptInsertion} disabled={disabled} />)}
        {slashCommandMenu && <div className='absolute start-0 end-0 top-[calc(100%+4px)] z-70'>{slashCommandMenu}</div>}
      </div>
      <GuidWorkspaceFootnote
        workspaceDir={workspaceDir}
        onSelectWorkspace={onSelectWorkspace}
        onClearWorkspace={onClearWorkspace}
      />
    </div>
  );
};

export default GuidInputCard;
