/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { Button, Modal, Typography } from '@arco-design/web-react';
import { ipcBridge } from '@/common';
import type { IMessagePermission } from '@/common/chat/chatLib';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PermissionRequestPanel } from './PermissionRequestPanel';
import {
  classifyLegacyPermission,
  normalizePermissionOperationKind,
  type PermissionPanelOption,
} from './permissionOptions';

type MessagePermissionProps = {
  message: IMessagePermission;
};

const MessagePermission: React.FC<MessagePermissionProps> = React.memo(({ message }) => {
  const { t } = useTranslation();
  const content = message.content || ({} as IMessagePermission['content']);
  const { description, title, action, call_id, command_type } = content;
  const options = Array.isArray(content.options) ? content.options : [];
  const displayTitle = title || description || t('messages.permissionRequest');

  const allowExternalDirectory = options.find((option) => String(option?.value) === 'authorize_external_directory');
  if (command_type === 'external_directory' && allowExternalDirectory) {
    return <ExternalDirectoryPermission message={message} title={displayTitle} description={description} />;
  }

  const panelOptions = useMemo<PermissionPanelOption[]>(
    () =>
      options.map((option, index) => {
        const value = option ? String(option.value) : '';
        const fallbackId = `option_${index}`;
        const label = option?.label || `${t('messages.option')} ${index + 1}`;
        return {
          id: `${value || fallbackId}:${index}`,
          value,
          label: t(label, { ...option?.params, defaultValue: label }),
          intent: classifyLegacyPermission(value),
          testId: `message-permission-option-${value || fallbackId}`,
        };
      }),
    [options, t]
  );

  const handleConfirm = useCallback(
    async (selectedValue: string) => {
      await ipcBridge.conversation.confirmation.confirm.invoke({
        conversation_id: message.conversation_id,
        call_id,
        msg_id: message.msg_id || '',
        data: { value: selectedValue },
        always_allow: selectedValue === 'proceed_always',
      });
    },
    [call_id, message.conversation_id, message.msg_id]
  );

  return (
    <PermissionRequestPanel
      requestKey={`${message.id}:${call_id}`}
      testIdPrefix='message-permission'
      title={displayTitle}
      description={description && description !== displayTitle ? description : undefined}
      operationKind={normalizePermissionOperationKind(action)}
      detail={command_type}
      options={panelOptions}
      onConfirm={handleConfirm}
    />
  );
});

const ExternalDirectoryPermission: React.FC<{
  message: IMessagePermission;
  title: string;
  description?: string;
}> = ({ message, title, description }) => {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const content = message.content || ({} as IMessagePermission['content']);
  const allowOption = content.options.find((option) => String(option?.value) === 'authorize_external_directory');
  const directories = useMemo(() => {
    const raw = allowOption?.params?.external_dirs;
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
    } catch {
      return [];
    }
  }, [allowOption?.params]);

  const respond = useCallback(
    async (value: string) => {
      if (submitting) return;
      setSubmitting(true);
      try {
        await ipcBridge.conversation.confirmation.confirm.invoke({
          conversation_id: message.conversation_id,
          call_id: content.call_id,
          msg_id: message.msg_id || '',
          data: { value },
          always_allow: false,
        });
        setVisible(false);
      } finally {
        setSubmitting(false);
      }
    },
    [content.call_id, message.conversation_id, message.msg_id, submitting]
  );

  return (
    <Modal
      visible={visible}
      title={t('messages.confirmation.externalDirectoryTitle', { defaultValue: title })}
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button disabled={submitting} onClick={() => void respond('cancel')}>
            {t('messages.confirmation.no')}
          </Button>
          <Button type='primary' loading={submitting} onClick={() => void respond('authorize_external_directory')}>
            {t('messages.confirmation.allowExternalDirectory')}
          </Button>
        </div>
      }
      closable={false}
      maskClosable={false}
    >
      <Typography.Paragraph>
        {t('messages.confirmation.externalDirectoryDescription', {
          defaultValue: description || 'The agent requests access to an external directory.',
        })}
      </Typography.Paragraph>
      {directories.map((directory) => (
        <Typography.Text key={directory} code style={{ display: 'block', marginBottom: 6 }}>
          {directory}
        </Typography.Text>
      ))}
    </Modal>
  );
};

export { PermissionRequestPanel } from './PermissionRequestPanel';
export {
  classifyAcpPermission,
  classifyLegacyPermission,
  getPermissionOptionsIdentity,
  getSafePermissionOptionId,
  normalizePermissionOperationKind,
} from './permissionOptions';
export type { PermissionIntent, PermissionOperationKind, PermissionPanelOption } from './permissionOptions';
export default MessagePermission;
