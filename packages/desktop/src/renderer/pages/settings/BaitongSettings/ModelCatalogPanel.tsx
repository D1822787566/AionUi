import { baitong } from '@/common/adapter/ipcBridge';
import type { BaitongCatalogStatus, BaitongModelDefinition, BaitongPersonalModel } from '@/common/types/baitong';
import { useBaitongCatalogStatus } from '@renderer/hooks/agent/useModelProviderList';
import {
  Alert,
  Button,
  Form,
  Input,
  Message,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from '@arco-design/web-react';
import { Plus, Refresh } from '@icon-park/react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const blank: BaitongModelDefinition = { modelId: '', displayName: '', kind: 'chat', thinking: false, description: '' };

const ModelCatalogPanel: React.FC<{ onApplied?: () => Promise<void> }> = ({ onApplied }) => {
  const { t } = useTranslation();
  const { data: state, error, mutate } = useBaitongCatalogStatus();
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<{ id: string | null; revision: number } | null>(null);
  const [draft, setDraft] = useState<BaitongModelDefinition>(blank);
  const [saveError, setSaveError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const observedApplied = useRef<number | null>(null);
  useEffect(() => {
    if (state && state.appliedRevision > 0 && observedApplied.current !== state.appliedRevision) {
      observedApplied.current = state.appliedRevision;
      void onApplied?.().catch(() => Message.warning(t('settings.baitong.errors.providerRefresh')));
    }
  }, [state?.appliedRevision, onApplied, t]);

  const accept = async (next: BaitongCatalogStatus) => {
    await mutate(next, { revalidate: false });
  };
  const sync = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await baitong.syncCatalog.invoke();
      await accept(next);
      if (next.appliedRevision > 0 && next.appliedRevision === state?.appliedRevision) {
        try {
          await onApplied?.();
        } catch {
          Message.warning(t('settings.baitong.errors.providerRefresh'));
        }
      }
    } catch {
      Message.error(t('settings.baitong.catalog.syncFailed'));
    } finally {
      setBusy(false);
    }
  };
  const open = (model?: BaitongPersonalModel) => {
    if (!state) return;
    setEditor({ id: model?.id ?? null, revision: state.personalRevision });
    setDraft(
      model
        ? {
            modelId: model.modelId,
            displayName: model.displayName,
            kind: model.kind,
            thinking: model.thinking,
            description: model.description,
          }
        : blank
    );
    setSaveError('');
  };
  const save = async () => {
    if (!editor || busy) return;
    setBusy(true);
    setSaveError('');
    try {
      const body = { ...draft, modelId: draft.modelId.trim(), expectedPersonalRevision: editor.revision };
      const next = editor.id
        ? await baitong.updatePersonalModel.invoke({ ...body, id: editor.id })
        : await baitong.createPersonalModel.invoke(body);
      await accept(next);
      setEditor(null);
    } catch {
      setSaveError(t('settings.baitong.catalog.saveFailed'));
    } finally {
      setBusy(false);
    }
  };
  const remove = (id: string) => {
    if (!state) return;
    const revision = state.personalRevision;
    const record = state.personal.find((m) => m.id === id);
    if (!record) return;
    const hasPublic = state.effective.some((m) => m.modelId === record.modelId && m.source === 'both');
    Modal.confirm({
      title: t('settings.baitong.catalog.deleteTitle'),
      content: t(
        state.hasPending
          ? 'settings.baitong.catalog.deletePending'
          : hasPublic
            ? 'settings.baitong.catalog.deleteFallback'
            : 'settings.baitong.catalog.deleteLast'
      ),
      onOk: async () => {
        setBusy(true);
        try {
          await accept(await baitong.deletePersonalModel.invoke({ id, expectedPersonalRevision: revision }));
        } catch {
          Message.error(t('settings.baitong.catalog.saveFailed'));
          throw new Error('personal model deletion failed');
        } finally {
          setBusy(false);
        }
      },
    });
  };
  const rows = useMemo(
    () =>
      (state?.effective ?? []).filter(
        (m) =>
          (filter === 'all' || m.source === filter || m.source === 'both') &&
          `${m.modelId} ${m.displayName}`.toLowerCase().includes(search.toLowerCase())
      ),
    [state?.effective, filter, search]
  );
  const phase = state?.phase ?? 'idle';
  const disabled = busy || !state || phase === 'checking' || phase === 'applying';
  return (
    <section className='mt-24px' aria-label={t('settings.baitong.catalog.title')}>
      <div className='rounded-12px border border-solid border-b-base bg-base p-16px'>
        <div className='flex items-center justify-between gap-12px flex-wrap'>
          <div>
            <Typography.Title heading={6} className='!m-0'>
              {t('settings.baitong.catalog.title')}
            </Typography.Title>
            <div className='text-12px text-t-secondary'>{t('settings.baitong.catalog.startup')}</div>
          </div>
          <Space>
            <Tag>{t(`settings.baitong.catalog.phase.${phase}`)}</Tag>
            <Button type='primary' icon={<Refresh />} loading={busy} disabled={disabled} onClick={() => void sync()}>
              {t('settings.baitong.catalog.sync')}
            </Button>
          </Space>
        </div>
        <div className='mt-12px flex flex-wrap gap-16px text-12px text-t-secondary'>
          <span>
            {t('settings.baitong.catalog.applied')}{' '}
            {state?.appliedCatalogRevision == null ? '—' : `v${state.appliedCatalogRevision}`}
          </span>
          <span>
            {t('settings.baitong.catalog.fetched')}{' '}
            {state?.fetchedCatalogRevision == null ? '—' : `v${state.fetchedCatalogRevision}`}
          </span>
        </div>
        {state?.hasPending && (
          <Alert className='mt-12px' type='warning' content={t('settings.baitong.catalog.pending')} />
        )}
        {(error || phase === 'failed') && (
          <Alert
            className='mt-12px'
            type='error'
            content={t('settings.baitong.catalog.syncFailed')}
            action={
              <Button size='mini' onClick={() => void sync()}>
                {t('common.retry')}
              </Button>
            }
          />
        )}
      </div>
      <div className='flex items-center justify-between gap-12px mt-20px mb-12px flex-wrap'>
        <div>
          <Typography.Title heading={6} className='!m-0'>
            {t('settings.baitong.catalog.available')}
          </Typography.Title>
          <div className='text-12px text-t-secondary'>{t('settings.baitong.catalog.mergeHint')}</div>
        </div>
        <Button icon={<Plus />} disabled={disabled} onClick={() => open()}>
          {t('settings.baitong.catalog.add')}
        </Button>
      </div>
      <div className='flex gap-12px mb-12px flex-wrap'>
        <Select
          className='w-160px'
          value={filter}
          onChange={setFilter}
          options={['all', 'public', 'personal'].map((value) => ({
            value,
            label: t(`settings.baitong.catalog.source.${value}`),
          }))}
        />
        <Input.Search
          className='max-w-320px'
          value={search}
          onChange={setSearch}
          placeholder={t('settings.baitong.catalog.search')}
        />
      </div>
      <Table
        rowKey='modelId'
        scroll={{ x: 640 }}
        data={rows}
        pagination={false}
        noDataElement={t('settings.baitong.catalog.empty')}
        columns={[
          {
            title: t('settings.baitong.catalog.name'),
            dataIndex: 'displayName',
            render: (_value, m) => (
              <div>
                <div>{m.displayName || m.modelId}</div>
                <div className='text-12px text-t-tertiary break-all'>{m.modelId}</div>
              </div>
            ),
          },
          {
            title: t('settings.baitong.catalog.origin'),
            dataIndex: 'source',
            render: (_value, m) => <Tag>{t(`settings.baitong.catalog.source.${m.source}`)}</Tag>,
          },
          {
            title: t('settings.baitong.catalog.kind'),
            dataIndex: 'kind',
            render: (_value, m) => (
              <span>
                {t(`settings.baitong.catalog.kindValue.${m.kind}`)}
                {m.thinking ? ` · ${t('settings.baitong.catalog.thinking')}` : ''}
              </span>
            ),
          },
          {
            title: t('settings.baitong.catalog.actions'),
            render: (_value, m) =>
              m.personalId ? (
                <Space size={4} wrap>
                  <Button
                    size='mini'
                    type='text'
                    disabled={disabled || !state?.personal.some((p) => p.id === m.personalId)}
                    onClick={() => open(state?.personal.find((p) => p.id === m.personalId))}
                  >
                    {t('common.edit')}
                  </Button>
                  <Button
                    size='mini'
                    type='text'
                    status='danger'
                    disabled={disabled || !state?.personal.some((p) => p.id === m.personalId)}
                    onClick={() => remove(m.personalId!)}
                  >
                    {t('common.delete')}
                  </Button>
                </Space>
              ) : (
                <span className='text-12px text-t-tertiary'>{t('settings.baitong.catalog.readonly')}</span>
              ),
          },
        ]}
      />
      <p className='text-12px text-t-secondary'>{t('settings.baitong.catalog.personalHint')}</p>
      <Modal
        title={t(editor?.id ? 'settings.baitong.catalog.edit' : 'settings.baitong.catalog.add')}
        visible={!!editor}
        onCancel={() => {
          if (!busy) setEditor(null);
        }}
        onOk={() => void save()}
        confirmLoading={busy}
        maskClosable={!busy}
        escToExit={!busy}
      >
        <Form layout='vertical'>
          <Form.Item label={t('settings.baitong.catalog.modelId')} required>
            <Input
              aria-label={t('settings.baitong.catalog.modelId')}
              value={draft.modelId}
              disabled={!!editor?.id || busy}
              maxLength={120}
              onChange={(modelId) => setDraft((p) => ({ ...p, modelId }))}
            />
          </Form.Item>
          <Form.Item label={t('settings.baitong.catalog.name')}>
            <Input
              aria-label={t('settings.baitong.catalog.name')}
              value={draft.displayName}
              disabled={busy}
              maxLength={60}
              onChange={(displayName) => setDraft((p) => ({ ...p, displayName }))}
            />
          </Form.Item>
          <Form.Item label={t('settings.baitong.catalog.kind')}>
            <Select
              value={draft.kind}
              disabled={busy}
              onChange={(kind: 'chat' | 'vision') => setDraft((p) => ({ ...p, kind }))}
              options={['chat', 'vision'].map((value) => ({
                value,
                label: t(`settings.baitong.catalog.kindValue.${value}`),
              }))}
            />
          </Form.Item>
          <Form.Item label={t('settings.baitong.catalog.thinking')}>
            <Switch
              aria-label={t('settings.baitong.catalog.thinking')}
              checked={draft.thinking}
              disabled={busy}
              onChange={(thinking) => setDraft((p) => ({ ...p, thinking }))}
            />
          </Form.Item>
          <Form.Item label={t('settings.baitong.catalog.description')}>
            <Input.TextArea
              aria-label={t('settings.baitong.catalog.description')}
              value={draft.description}
              disabled={busy}
              maxLength={120}
              onChange={(description) => setDraft((p) => ({ ...p, description }))}
            />
          </Form.Item>
          {saveError && <Alert type='error' content={saveError} />}
        </Form>
      </Modal>
    </section>
  );
};

export default ModelCatalogPanel;
