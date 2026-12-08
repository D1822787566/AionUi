/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { IConversationMcpStatus } from '@/common/config/storage';
import { ipcBridge } from '@/common';
import { Button, Message, Trigger } from '@arco-design/web-react';
import { FolderOpen, Lightning, Paperclip, Plus, Right, Shield } from '@icon-park/react';
import { useConversationContextSafe } from '@/renderer/hooks/context/ConversationContext';
import { iconColors } from '@/renderer/styles/colors';
import { isElectronDesktop } from '@/renderer/utils/platform';
import { FileService } from '@/renderer/services/FileService';
import type { FileMetadata } from '@/renderer/services/FileService';
import { emitter } from '@/renderer/utils/emitter';
import React, { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import CapabilityPicker from '../chat/SendBox/CapabilityPicker';
import { useCapabilityDirectory } from '../chat/SendBox/Capabilities/directory';

interface FileAttachButtonProps {
  openFileSelector: () => void;
  onLocalFilesAdded?: (files: FileMetadata[]) => void;
  busy?: boolean;
  isTeamConversation?: boolean;
  loadedSkills?: string[];
  loadedMcpStatuses?: IConversationMcpStatus[];
}

const MenuItem: React.FC<{
  icon: React.ReactNode;
  label: React.ReactNode;
  description?: React.ReactNode;
  suffix?: React.ReactNode;
  onClick?: () => void;
  className?: string;
  title?: string;
}> = ({ icon, label, description, suffix, onClick, className = '', title }) => (
  <div
    className={`flex items-center gap-10px px-12px py-9px rounded-8px cursor-pointer hover:bg-fill-2 transition-colors text-14px text-t-primary select-none ${className}`}
    onClick={onClick}
    title={title}
  >
    <span className='flex-shrink-0 inline-flex items-center justify-center text-t-tertiary w-18px leading-none'>
      {icon}
    </span>
    <span className='min-w-0 flex-1'>
      <span className='block leading-none'>{label}</span>
      {description ? <span className='mt-4px block text-12px leading-16px text-t-secondary'>{description}</span> : null}
    </span>
    {suffix}
  </div>
);

const FileAttachButton: React.FC<FileAttachButtonProps> = ({
  openFileSelector,
  onLocalFilesAdded,
  busy,
  isTeamConversation,
}) => {
  const conversationContext = useConversationContextSafe();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [open, setOpen] = useState(false);
  const [submenu, setSubmenu] = useState<'skill' | 'mcp' | null>(null);
  const directory = useCapabilityDirectory(conversationContext?.conversation_id);

  const handleOpenMcpSettings = useCallback(() => {
    setOpen(false);
    setSubmenu(null);
    void navigate('/settings/tools');
  }, [navigate]);

  const handleLocalFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const fileList = e.target.files;
      if (!fileList || fileList.length === 0 || !onLocalFilesAdded) return;
      setUploading(true);
      try {
        const processed = await FileService.processDroppedFiles(fileList, conversationContext?.conversation_id);
        if (processed.length > 0) onLocalFilesAdded(processed);
      } catch {
        Message.error(t('common.fileAttach.failed'));
      } finally {
        setUploading(false);
      }
      e.target.value = '';
    },
    [conversationContext?.conversation_id, onLocalFilesAdded, t]
  );

  const isDesktop = isElectronDesktop();
  const plusIcon = <Plus theme='outline' size='14' strokeWidth={2} fill={iconColors.primary} />;

  const cardStyle: React.CSSProperties = {
    backgroundColor: 'var(--color-bg-2, #fff)',
    borderRadius: 12,
    boxShadow: '0 4px 24px rgba(0,0,0,0.13)',
    border: '1px solid var(--color-border-1, #e5e6eb)',
    padding: '6px 0',
    minWidth: 220,
    zIndex: 1050,
  };

  const closeMenu = () => {
    setSubmenu(null);
    setOpen(false);
  };
  const menu = (
    <div style={cardStyle} onClick={(event) => event.stopPropagation()}>
      {(['skill', 'mcp'] as const).map((kind) => (
        <Trigger
          key={kind}
          trigger='click'
          position='right'
          popupVisible={submenu === kind}
          onVisibleChange={(visible) => setSubmenu(visible ? kind : null)}
          popup={() => (
            <div style={cardStyle}>
              <CapabilityPicker
                inline
                scope={kind}
                conversationId={conversationContext?.conversation_id}
                capabilities={
                  isTeamConversation && directory.capabilities
                    ? { ...directory.capabilities, supports_session_update: false, supports_turn_selection: false }
                    : directory.capabilities
                }
                commands={directory.commands}
                error={directory.error}
                loading={directory.loading}
                busy={busy}
                onClose={closeMenu}
                onSaved={(value) => void directory.saved(value)}
                onSelect={() => undefined}
                onRetry={() => void directory.refresh()}
                onRefresh={directory.refreshState}
              />
            </div>
          )}
        >
          <Button
            type='text'
            long
            className='text-left!'
            aria-expanded={submenu === kind}
            icon={kind === 'skill' ? <Lightning size={15} /> : <Shield size={15} />}
          >
            {kind === 'skill' ? 'Skill' : 'MCP'} <Right size={12} />
          </Button>
        </Trigger>
      ))}
      {(['message', 'session'] as const).map((scope) => (
        <Button
          key={scope}
          type='text'
          long
          className='text-left!'
          onClick={() => {
            closeMenu();
            if (conversationContext?.conversation_id)
              emitter.emit('sendbox.capabilities.open', scope, conversationContext.conversation_id);
          }}
        >
          {t(scope === 'session' ? 'conversation.capabilities.manage' : 'conversation.capabilities.message')}
        </Button>
      ))}
      <Button type='text' long className='text-left!' onClick={handleOpenMcpSettings}>
        {t('conversation.mcp.openSettings')}
      </Button>
      {/* 文件操作最常用，在最下（离 + 最近） */}
      <div className='px-6px'>
        {!isDesktop && (
          <MenuItem
            icon={<FolderOpen theme='outline' size={15} strokeWidth={2.5} />}
            label={t('common.fileAttach.myDevice', { defaultValue: 'Upload from device' })}
            onClick={() => {
              fileInputRef.current?.click();
              setOpen(false);
            }}
          />
        )}
        <MenuItem
          icon={<Paperclip theme='outline' size={15} strokeWidth={2.5} />}
          label={t('common.fileAttach.addFiles', { defaultValue: 'Add files' })}
          onClick={() => {
            openFileSelector();
            setOpen(false);
          }}
        />
      </div>
    </div>
  );

  return (
    <>
      <Trigger
        popup={() => menu}
        trigger='click'
        position='tl'
        popupVisible={open}
        onVisibleChange={(visible) => {
          setOpen(visible);
          if (!visible) setSubmenu(null);
        }}
        clickToClose
        popupAlign={{ bottom: 8 }}
      >
        <Button
          type='secondary'
          shape='circle'
          icon={plusIcon}
          loading={uploading}
          disabled={uploading}
          data-testid='aionrs-attach-folder-btn'
        />
      </Trigger>
      <input
        ref={fileInputRef}
        type='file'
        multiple
        style={{ display: 'none' }}
        onChange={handleLocalFileChange}
        data-testid='aionrs-file-upload-input'
      />
    </>
  );
};

export default FileAttachButton;
