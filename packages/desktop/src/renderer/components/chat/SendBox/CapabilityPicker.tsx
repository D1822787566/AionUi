import { ipcBridge } from '@/common';
import type { ConversationCapabilities } from '@/common/adapter/ipcBridge';
import type { SlashCommandItem } from '@/common/chat/slash/types';
import { Alert, Button, Checkbox, Input, Menu, Modal, Spin } from '@arco-design/web-react';
import { Lightning, Shield } from '@icon-park/react';
import styles from './Capabilities/capabilities.module.css';
import CapabilityMenuList from './Capabilities/CapabilityMenuList';
import CapabilityDescription from './Capabilities/CapabilityDescription';
import { DROPDOWN_SEARCH_THRESHOLD } from '@/renderer/components/agent/runtimeSelectorOptions';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export type CapabilityPickerScope = 'session' | 'message' | 'skill' | 'mcp';
type Props = {
  scope: CapabilityPickerScope | null;
  inline?: boolean;
  onRetry?: () => void;
  onRefresh?: () => Promise<ConversationCapabilities | undefined>;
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
  capabilities: receivedCapabilities,
  commands,
  error,
  loading,
  busy,
  onClose,
  onSelect,
  onSaved,
  inline,
  onRetry,
  onRefresh,
}: Props) {
  const { t } = useTranslation();
  const [confirmed, setConfirmed] = useState<{ conversationId?: string; value: ConversationCapabilities }>();
  const capabilities =
    confirmed?.conversationId === conversationId &&
    confirmed &&
    confirmed.value.revision > (receivedCapabilities?.revision ?? -1)
      ? confirmed.value
      : receivedCapabilities;
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string>();
  const submitting = useRef(false);
  const append = scope === 'skill' || scope === 'mcp';
  const session = scope !== 'message';
  const savedKeys = [
    ...(capabilities?.skill_ids ?? []).map((key) => `skill:${key}`),
    ...(capabilities?.mcp_ids ?? []).map((key) => `mcp:${key}`),
  ];
  const pending = selected.filter((key) => !savedKeys.includes(key));
  const supported = session ? capabilities?.supports_session_update : capabilities?.supports_turn_selection;
  const unavailable = session
    ? (append ? savedKeys : selected).filter(
        (key) => !commands.some((item) => `${item.capability?.kind}:${item.capability?.key}` === key)
      )
    : [];
  const previous = useRef({ scope, conversationId });
  useEffect(() => {
    const changed = previous.current.scope !== scope || previous.current.conversationId !== conversationId;
    previous.current = { scope, conversationId };
    if (changed) {
      setQuery('');
      setFailure(undefined);
    }
    if (changed || !append) setSelected(append ? [] : savedKeys);
    else setSelected((keys) => keys.filter((key) => !savedKeys.includes(key)));
  }, [scope, conversationId, capabilities]);

  const persist = async (nextKeys: string[], closeAfterSave: boolean) => {
    if (!conversationId || !capabilities || !supported || busy || error || loading || submitting.current) return;
    submitting.current = true;
    setFailure(undefined);
    setSaving(true);
    try {
      const result = await ipcBridge.conversation.updateCapabilities.invoke({
        conversation_id: conversationId,
        expected_revision: capabilities.revision,
        skill_ids: nextKeys.filter((key) => key.startsWith('skill:')).map((key) => key.slice(6)),
        mcp_ids: nextKeys.filter((key) => key.startsWith('mcp:')).map((key) => key.slice(4)),
      });
      setConfirmed({ conversationId, value: result });
      onSaved(result);
      if (closeAfterSave) onClose();
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : t('conversation.capabilities.saveFailed');
      if (reason.includes('CAPABILITY_REVISION_CONFLICT') && onRefresh) {
        try {
          const refreshed = await onRefresh();
          if (refreshed) setConfirmed({ conversationId, value: refreshed });
          if (append)
            setSelected((keys) =>
              keys.filter((key) => commands.some((item) => `${item.capability?.kind}:${item.capability?.key}` === key))
            );
          setFailure(t('conversation.capabilities.revisionConflict'));
        } catch {
          setFailure(t('conversation.capabilities.directoryFailed'));
        }
      } else setFailure(reason);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  const save = async () => {
    if (append && !pending.length) return;
    await persist(append ? [...new Set([...savedKeys, ...pending])] : selected, true);
  };
  const blocked = !supported || busy || Boolean(error) || loading || saving;
  const footer = session ? (
    <div className='flex items-center justify-end gap-8px mt-8px'>
      {append && (
        <span className='text-12px text-t-secondary'>
          {t('conversation.capabilities.pending', { count: pending.length })}
        </span>
      )}
      <Button disabled={saving} onClick={onClose}>
        {t('common.cancel')}
      </Button>
      <Button
        type='primary'
        loading={saving}
        disabled={!supported || busy || Boolean(error) || loading || saving || (append && !pending.length)}
        onClick={() => void save()}
      >
        {t(append ? 'conversation.capabilities.addSelected' : 'common.save')}
      </Button>
    </div>
  ) : null;
  if (inline && append) {
    const choices = commands.filter((item) => item.capability?.kind === scope);
    const missing = unavailable.filter((key) => key.startsWith(`${scope}:`));
    const rows = [
      ...choices.map((item) => ({
        key: `${scope}:${item.capability!.key}`,
        name: item.name,
        description: item.description,
        missing: false,
      })),
      ...missing.map((key) => ({
        key,
        name: key.slice(key.indexOf(':') + 1),
        description: t('conversation.capabilities.notInCatalog'),
        missing: true,
      })),
    ].filter((item) =>
      `${item.name} ${item.description ?? ''}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())
    );
    return (
      <div
        className='min-w-240px max-w-[calc(100vw-48px)]'
        aria-busy={saving}
        onClick={(event) => event.stopPropagation()}
      >
        {failure && <Alert type='error' content={failure} className='mb-8px' />}
        {error ? (
          <Alert
            type='error'
            content={
              <>
                {t('conversation.capabilities.directoryFailed')} <Button onClick={onRetry}>{t('common.retry')}</Button>
              </>
            }
          />
        ) : !capabilities || loading ? (
          <Spin />
        ) : (
          <>
            {!supported && (
              <Alert
                type='warning'
                content={capabilities.unsupported_reason || t('conversation.capabilities.unsupported')}
              />
            )}
            {busy && <Alert type='info' content={t('conversation.capabilities.busy')} />}
            {!choices.length && missing.length > 0 && (
              <div className='px-12px py-10px text-12px text-t-secondary'>{t('conversation.capabilities.empty')}</div>
            )}
            <CapabilityMenuList
              showSearch={choices.length + missing.length > DROPDOWN_SEARCH_THRESHOLD}
              query={query}
              onQueryChange={setQuery}
              placeholder={t(scope === 'skill' ? 'settings.skillsHub.searchPlaceholder' : 'mcp.searchServers')}
              searchTestId={`conversation-${scope}-search`}
              emptyText={t('conversation.capabilities.empty')}
              isEmpty={!rows.length}
            >
              {rows.map((item) => {
                const saved = savedKeys.includes(item.key);
                const toggle = () => {
                  if (!blocked)
                    void persist(saved ? savedKeys.filter((key) => key !== item.key) : [...savedKeys, item.key], false);
                };
                return (
                  <Menu.Item
                    key={item.key}
                    className='h-auto! py-6px! leading-normal!'
                    onClick={(event) => {
                      event.stopPropagation();
                      toggle();
                    }}
                  >
                    <CapabilityDescription description={item.missing ? undefined : item.description} disabled={blocked}>
                      <div className={`flex items-center gap-8px ${styles.pickerRow}`}>
                        <Checkbox
                          checked={saved}
                          disabled={blocked}
                          onClick={(event) => event.stopPropagation()}
                          onChange={toggle}
                        >
                          <span className='text-13px' title={item.name}>
                            {item.name}
                          </span>
                        </Checkbox>
                      </div>
                    </CapabilityDescription>
                    {item.missing && <div className='text-12px text-t-secondary mt-4px'>{item.description}</div>}
                    {scope === 'mcp' &&
                      capabilities.mcp_statuses
                        .filter((status) => `mcp:${status.id}` === item.key && status.status !== 'loaded')
                        .map((status) => (
                          <div key={status.id} className='text-12px text-t-secondary'>
                            {t(`conversation.mcp.status.${status.status}`)}
                            {status.reason ? ` · ${status.reason}` : ''}
                          </div>
                        ))}
                  </Menu.Item>
                );
              })}
            </CapabilityMenuList>
          </>
        )}
      </div>
    );
  }
  const body = (
    <>
      {failure && <Alert type='error' content={failure} className='mb-8px' />}
      {error ? (
        <Alert
          type='error'
          content={
            <>
              {t('conversation.capabilities.directoryFailed')} <Button onClick={onRetry}>{t('common.retry')}</Button>
            </>
          }
        />
      ) : !capabilities || loading ? (
        <Spin />
      ) : (
        <>
          {!supported && (
            <Alert
              type='warning'
              content={capabilities.unsupported_reason || t('conversation.capabilities.unsupported')}
            />
          )}
          <Input value={query} onChange={setQuery} placeholder={t('conversation.capabilities.search')} allowClear />
          {busy && session && <Alert className='mt-8px' type='info' content={t('conversation.capabilities.busy')} />}
          <div className='max-h-360px overflow-auto mt-12px'>
            {unavailable
              .filter((key) => !append || key.startsWith(`${scope}:`))
              .map((key) => (
                <div key={key} className='py-6px'>
                  <Checkbox
                    checked={append || selected.includes(key)}
                    disabled={!supported || busy || saving || append}
                    onChange={() => setSelected((prev) => prev.filter((value) => value !== key))}
                  >
                    {key.startsWith('skill:') ? 'Skill' : 'MCP'} · {key.slice(key.indexOf(':') + 1)}
                  </Checkbox>
                  <div className='text-12px text-t-secondary'>{t('conversation.capabilities.unavailable')}</div>
                </div>
              ))}
            {(['skill', 'mcp'] as const)
              .filter((kind) => !append || kind === scope)
              .map((kind) => (
                <div key={kind} className='mb-12px'>
                  <div className='text-12px font-semibold text-t-secondary mb-4px'>
                    {kind === 'skill' ? 'Skill' : 'MCP'}
                  </div>
                  {!commands.some(
                    (item) =>
                      item.capability?.kind === kind &&
                      `${item.name} ${item.description}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())
                  ) && <div className='text-12px text-t-secondary py-12px'>{t('conversation.capabilities.empty')}</div>}
                  {commands
                    .filter(
                      (item) =>
                        item.capability?.kind === kind &&
                        `${item.name} ${item.description}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())
                    )
                    .map((item) => {
                      const key = `${kind}:${item.capability?.key}`;
                      return (
                        <div key={key} className={`py-6px ${styles.pickerRow}`}>
                          <CapabilityDescription
                            description={item.description}
                            disabled={
                              session ? !supported || busy || saving || (append && savedKeys.includes(key)) : !supported
                            }
                          >
                            {session ? (
                              <Checkbox
                                checked={(append && savedKeys.includes(key)) || selected.includes(key)}
                                disabled={!supported || busy || saving || (append && savedKeys.includes(key))}
                                onChange={(checked) =>
                                  setSelected((prev) =>
                                    checked ? [...prev, key] : prev.filter((value) => value !== key)
                                  )
                                }
                              >
                                <span className={styles.pickerName}>
                                  {kind === 'skill' ? <Lightning size={15} /> : <Shield size={15} />}
                                  {item.name}
                                </span>
                              </Checkbox>
                            ) : (
                              <Button
                                disabled={!supported}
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
                          </CapabilityDescription>
                          {append && savedKeys.includes(key) && (
                            <div className='text-12px text-t-secondary'>
                              {t('conversation.capabilities.alreadyAdded')}
                            </div>
                          )}
                          {kind === 'mcp' &&
                            capabilities.mcp_statuses
                              .filter((status) => status.id === item.capability?.key && status.status !== 'loaded')
                              .map((status) => (
                                <div key={status.id} className='text-12px text-t-secondary'>
                                  {t(`conversation.mcp.status.${status.status}`)}
                                  {status.reason ? ` · ${status.reason}` : ''}
                                </div>
                              ))}
                        </div>
                      );
                    })}
                </div>
              ))}
          </div>
        </>
      )}
    </>
  );
  if (scope === null) return null;
  if (inline)
    return (
      <div className='p-12px w-300px max-w-[calc(100vw-48px)]' onClick={(event) => event.stopPropagation()}>
        {body}
        {footer}
      </div>
    );
  return (
    <Modal
      visible
      title={t(session ? 'conversation.capabilities.manage' : 'conversation.capabilities.message')}
      onCancel={() => {
        if (!saving) onClose();
      }}
      footer={footer}
      autoFocus={false}
      style={{ width: 'min(520px, calc(100vw - 32px))' }}
    >
      {body}
    </Modal>
  );
}
