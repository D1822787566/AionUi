/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { IConversationMcpStatus } from '@/common/config/storage';
import { Button, Dropdown, Menu, Message } from '@arco-design/web-react';
import { Lightning, Plus, Shield, UploadOne } from '@icon-park/react';
import { useConversationContextSafe } from '@/renderer/hooks/context/ConversationContext';
import { iconColors } from '@/renderer/styles/colors';
import { isElectronDesktop } from '@/renderer/utils/platform';
import { FileService } from '@/renderer/services/FileService';
import type { FileMetadata } from '@/renderer/services/FileService';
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
  const directory = useCapabilityDirectory(conversationContext?.conversation_id);

  const handleOpenMcpSettings = useCallback(() => {
    setOpen(false);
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

  const closeMenu = () => setOpen(false);
  const menu = (
    <Menu
      className='min-w-200px'
      onClickMenuItem={(key) => {
        if (key === 'file') {
          closeMenu();
          openFileSelector();
        } else if (key === 'device') {
          closeMenu();
          fileInputRef.current?.click();
        } else if (key === 'mcp-settings') handleOpenMcpSettings();
        else return false; // Keep capability checkboxes open; Arco otherwise closes the dropdown after every item.
      }}
    >
      <Menu.Item key='file'>
        <div className='flex items-center gap-8px'>
          <UploadOne theme='outline' size='16' fill={iconColors.secondary} style={{ lineHeight: 0 }} />
          <span>{t('common.fileAttach.addFiles')}</span>
        </div>
      </Menu.Item>
      {!isDesktop && (
        <Menu.Item key='device'>
          <div className='flex items-center gap-8px'>
            <UploadOne theme='outline' size='16' fill={iconColors.secondary} style={{ lineHeight: 0 }} />
            <span>{t('common.fileAttach.myDevice')}</span>
          </div>
        </Menu.Item>
      )}
      {(['skill', 'mcp'] as const).map((kind) => {
        const count =
          kind === 'skill' ? directory.capabilities?.skill_ids.length : directory.capabilities?.mcp_ids.length;
        const total = directory.commands.filter((command) => command.capability?.kind === kind).length;
        return (
          <Menu.SubMenu
            key={kind}
            title={
              <div className='flex items-center gap-8px'>
                {kind === 'skill' ? (
                  <Lightning theme='filled' size='16' fill={iconColors.primary} />
                ) : (
                  <Shield theme='outline' size='16' fill={iconColors.primary} />
                )}
                <span>
                  {t(kind === 'skill' ? 'settings.capabilitiesTab.skills' : 'mcp.label')} ({count ?? 0}/{total})
                </span>
              </div>
            }
            triggerProps={{ popupStyle: { overflowX: 'hidden' } }}
          >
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
            {kind === 'mcp' && <Menu.Item key='mcp-settings'>{t('conversation.mcp.openSettings')}</Menu.Item>}
          </Menu.SubMenu>
        );
      })}
    </Menu>
  );

  return (
    <>
      <Dropdown droplist={menu} trigger='click' popupVisible={open} onVisibleChange={setOpen}>
        <Button
          type='secondary'
          shape='circle'
          icon={plusIcon}
          loading={uploading}
          disabled={uploading}
          data-testid='aionrs-attach-folder-btn'
        />
      </Dropdown>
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
