import { ipcBridge } from '@/common';
import type { ConversationCapabilities } from '@/common/adapter/ipcBridge';
import type { SlashCommandItem } from '@/common/chat/slash/types';
import { Alert, Button, Checkbox, Input, Message, Modal, Spin } from '@arco-design/web-react';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

type Props = {
  scope: 'session' | 'message' | null;
  conversationId?: string;
  capabilities?: ConversationCapabilities;
  commands: SlashCommandItem[];
  error?: unknown;
  loading?: boolean;
  busy?: boolean;
  onClose: () => void;
  onSelect: (command: SlashCommandItem) => void;
  onSaved: (value: ConversationCapabilities) => void;
};

export default function CapabilityPicker({
  scope,
  conversationId,
  capabilities,
  commands,
  error,
  loading,
  busy,
  onClose,
  onSelect,
  onSaved,
}: Props) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const supported = scope === 'session' ? capabilities?.supports_session_update : capabilities?.supports_turn_selection;
  const unavailable =
    scope === 'session'
      ? selected.filter((key) => !commands.some((item) => `${item.capability?.kind}:${item.capability?.key}` === key))
      : [];
  useEffect(() => {
    setQuery('');
    setSelected([
      ...(capabilities?.skill_ids ?? []).map((key) => `skill:${key}`),
      ...(capabilities?.mcp_ids ?? []).map((key) => `mcp:${key}`),
    ]);
  }, [scope, capabilities]);

  const save = async () => {
    if (!conversationId || !capabilities || !supported || busy || error || loading) return;
    setSaving(true);
    try {
      const result = await ipcBridge.conversation.updateCapabilities.invoke({
        conversation_id: conversationId,
        expected_revision: capabilities.revision,
        skill_ids: selected.filter((key) => key.startsWith('skill:')).map((key) => key.slice(6)),
        mcp_ids: selected.filter((key) => key.startsWith('mcp:')).map((key) => key.slice(4)),
      });
      onSaved(result);
      onClose();
    } catch (cause) {
      Message.error(cause instanceof Error ? cause.message : t('conversation.capabilities.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={scope !== null}
      title={t(scope === 'session' ? 'conversation.capabilities.session' : 'conversation.capabilities.message')}
      onCancel={onClose}
      footer={
        scope === 'session' ? (
          <Button
            type='primary'
            loading={saving}
            disabled={!supported || busy || Boolean(error) || loading}
            onClick={() => void save()}
          >
            {t('common.save')}
          </Button>
        ) : null
      }
      autoFocus={false}
      style={{ width: 'min(520px, calc(100vw - 32px))' }}
    >
      {error ? (
        <Alert type='error' content={t('conversation.capabilities.directoryFailed')} />
      ) : !capabilities || loading ? (
        <Spin />
      ) : !supported ? (
        <Alert type='warning' content={t('conversation.capabilities.unsupported')} />
      ) : (
        <>
          <Input value={query} onChange={setQuery} placeholder={t('conversation.capabilities.search')} allowClear />
          {busy && scope === 'session' && (
            <Alert className='mt-8px' type='info' content={t('conversation.capabilities.busy')} />
          )}
          <div className='max-h-360px overflow-auto mt-12px'>
            {unavailable.map((key) => (
              <div key={key} className='py-6px'>
                <Checkbox
                  checked
                  disabled={busy || saving}
                  onChange={() => setSelected((prev) => prev.filter((value) => value !== key))}
                >
                  {key.startsWith('skill:') ? 'Skill' : 'MCP'} · {key.slice(key.indexOf(':') + 1)}
                </Checkbox>
                <div className='text-12px text-t-secondary'>{t('conversation.capabilities.unavailable')}</div>
              </div>
            ))}
            {(['skill', 'mcp'] as const).map((kind) => (
              <div key={kind} className='mb-12px'>
                <div className='text-12px font-semibold text-t-secondary mb-4px'>
                  {kind === 'skill' ? 'Skill' : 'MCP'}
                </div>
                {commands
                  .filter(
                    (item) =>
                      item.capability?.kind === kind &&
                      `${item.name} ${item.description}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())
                  )
                  .map((item) => {
                    const key = `${kind}:${item.capability?.key}`;
                    return (
                      <div key={key} className='py-6px'>
                        {scope === 'session' ? (
                          <Checkbox
                            checked={selected.includes(key)}
                            disabled={busy || saving}
                            onChange={(checked) =>
                              setSelected((prev) => (checked ? [...prev, key] : prev.filter((value) => value !== key)))
                            }
                          >
                            {item.name}
                          </Checkbox>
                        ) : (
                          <Button
                            type='text'
                            onClick={() => {
                              onSelect(item);
                              onClose();
                            }}
                          >
                            {item.name}
                            {item.capability?.temporary ? ` · ${t('conversation.capabilities.temporary')}` : ''}
                          </Button>
                        )}
                        <div className='text-12px text-t-secondary px-4px'>{item.description}</div>
                      </div>
                    );
                  })}
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
