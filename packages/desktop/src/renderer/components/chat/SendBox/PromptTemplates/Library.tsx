import { Alert, Button, Input, Message, Modal, Spin, Tabs, Tag, Tooltip } from '@arco-design/web-react';
import { ArrowLeft, Copy, Delete, Edit, FileText, Plus, Refresh, Search, Star } from '@icon-park/react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { promptErrorCode, usePromptTemplates } from './data';
import PromptEditor from './Editor';
import { promptMatches, type PersonalPrompt, type PromptChoice, type PromptTab } from './types';
import styles from './PromptTemplates.module.css';

export function PromptSyncStatus(): React.ReactElement {
  const data = usePromptTemplates();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const state = data?.publicState;
  const unconfigured = !state?.sourceUrl && !data?.error;
  const failed = state?.lastErrorCode || data?.error;
  const text = state?.syncing
    ? 'syncing'
    : unconfigured
      ? 'unconfigured'
      : failed
        ? state?.cacheAvailable
          ? 'cached'
          : 'syncFailed'
        : 'autoSync';
  return (
    <div
      className={styles.sync}
      role='status'
      title={
        failed
          ? t(
              `conversation.promptTemplates.errors.${failed}` as 'conversation.promptTemplates.errors.INVALID_PROMPT_TEMPLATE',
              { defaultValue: t('conversation.promptTemplates.syncFailed') }
            )
          : t('conversation.promptTemplates.syncHint')
      }
    >
      <span className={failed || unconfigured ? styles.warningDot : styles.dot} />
      <span>{t(`conversation.promptTemplates.${text}`)}</span>
      {Boolean(data?.newCount) && !failed && (
        <Tag size='small' color='arcoblue'>
          {t('conversation.promptTemplates.newContent', { count: data?.newCount })}
        </Tag>
      )}
      {state?.lastSuccessAt && (
        <time dateTime={state.lastSuccessAt}>{new Date(state.lastSuccessAt).toLocaleString(i18n.language)}</time>
      )}
      {unconfigured ? (
        <Button type='text' size='mini' onClick={() => void navigate('/settings/factory')}>
          {t('conversation.promptTemplates.configure')}
        </Button>
      ) : (
        <Button type='text' size='mini' disabled={state?.syncing} onClick={() => void data?.load(false, true)}>
          {t('conversation.promptTemplates.sync')}
        </Button>
      )}
    </div>
  );
}
export function PromptRow({
  item,
  selected,
  showSummary,
  onClick,
}: {
  item: PromptChoice;
  selected: boolean;
  showSummary: boolean;
  onClick: () => void;
}): React.ReactElement {
  const { t } = useTranslation();
  return (
    <Button
      type='text'
      className={`${styles.row} ${selected ? styles.selected : ''}`}
      onClick={onClick}
      aria-pressed={selected}
    >
      <span className={styles.rowTitle}>
        <strong>{item.name}</strong>
        {item.unavailable && (
          <Tag size='small'>
            {t(
              item.unavailable === 'source_unavailable'
                ? 'conversation.promptTemplates.otherSource'
                : item.unavailable === 'unknown'
                  ? 'conversation.promptTemplates.loadFailed'
                  : 'conversation.promptTemplates.unpublished'
            )}
          </Tag>
        )}
        {item.favoriteId && !item.unavailable && <Star size={14} />}
      </span>
      {showSummary && <span className={styles.summary}>{item.body.replace(/\s+/g, ' ').slice(0, 160)}</span>}
      <span className={styles.rowMeta}>
        {t(item.kind === 'personal' ? 'conversation.promptTemplates.personal' : 'conversation.promptTemplates.public')}
        {item.tags.length ? ` · ${item.tags.slice(0, 2).join(' / ')}` : ''}
      </span>
    </Button>
  );
}

export default function PromptLibrary({
  picker = false,
  onUse,
  onClose,
}: {
  picker?: boolean;
  onUse?: (choice: PromptChoice) => Promise<boolean>;
  onClose?: () => void;
}): React.ReactElement {
  const data = usePromptTemplates();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [tab, setTab] = useState<PromptTab>(picker ? 'all' : 'public');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [selected, setSelected] = useState<PromptChoice>();
  const [mobileDetail, setMobileDetail] = useState(false);
  const [editor, setEditor] = useState<{ original?: PersonalPrompt; copy?: PromptChoice }>();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const composing = useRef(false);
  const boundUser = useRef(data?.userId);
  useEffect(() => {
    void data?.load(true);
  }, [data?.load]);
  useEffect(() => {
    if (boundUser.current !== data?.userId) {
      setSelected(undefined);
      setEditor(undefined);
      boundUser.current = data?.userId;
    }
  }, [data?.userId]);
  const base = data?.choices(tab) ?? [];
  const items = base.filter((item) => promptMatches(item, query, tag));
  const tags = useMemo(() => [...new Set(base.flatMap((item) => item.tags))].slice(0, 7), [base]);
  const current = selected && items.find((item) => item.key === selected.key);
  // A picker retains the visible body the user chose across background updates.
  const detail =
    picker && selected
      ? {
          ...selected,
          favoriteId: current?.favoriteId,
          unavailable: current
            ? current.unavailable
            : selected.sourceUrl !== data?.publicState?.sourceUrl
              ? 'source_unavailable'
              : 'unpublished',
        }
      : (current ?? items[0]);
  useEffect(() => {
    if (picker && !selected && items[0]) setSelected({ ...items[0], tags: [...items[0].tags] });
  }, [picker, selected, items]);
  const select = (item: PromptChoice): void => {
    setSelected({ ...item, tags: [...item.tags] });
    setMobileDetail(true);
    setActionError('');
  };
  const run = async (operation: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setActionError('');
    try {
      await operation();
    } catch (error) {
      setActionError(promptErrorCode(error));
    } finally {
      setBusy(false);
    }
  };
  const use = async (): Promise<void> => {
    if (composing.current) return;
    if (!detail || !data?.usable(detail)) {
      setActionError('PROMPT_TEMPLATE_NOT_FOUND');
      return;
    }
    if (onUse) {
      const inserted = await onUse(detail);
      if (inserted) onClose?.();
      else setActionError('PROMPT_TARGET_CHANGED');
    } else {
      if (!data.userId || !(await data.verifyUser(data.userId)) || !data.usable(detail)) {
        setActionError('PROMPT_TARGET_CHANGED');
        return;
      }
      void navigate('/guid', { state: { prefillPrompt: detail.body, preservePrefillDraft: true, focusPrefill: true } });
    }
  };
  const deleteTemplate = (template: PersonalPrompt): void => {
    Modal.confirm({
      className: styles.roundedModal,
      title: t('conversation.promptTemplates.delete'),
      content: t('conversation.promptTemplates.deleteConfirm', { name: template.name }),
      okButtonProps: { status: 'danger' },
      okText: t('common.delete'),
      cancelText: t('common.cancel'),
      onOk: async () => {
        try {
          await data?.remove(template);
          setSelected(undefined);
          setMobileDetail(false);
        } catch (error) {
          Message.error(t('conversation.promptTemplates.saveFailed'));
          throw error;
        }
      },
    });
  };
  const publicError = data?.publicState?.lastErrorCode || data?.error;
  const failed = publicError && !data?.publicState?.cacheAvailable;
  const emptyKey =
    query || tag
      ? 'noMatches'
      : tab === 'personal'
        ? 'emptyPersonal'
        : tab === 'favorites'
          ? 'emptyFavorites'
          : failed
            ? 'loadFailed'
            : !data?.publicState?.sourceUrl
              ? 'connectSource'
              : 'emptyPublic';
  const availableTabs: PromptTab[] = picker
    ? ['all', 'favorites', 'public', 'personal']
    : ['public', 'personal', 'favorites'];
  return (
    <section
      className={`${styles.library} ${picker ? styles.picker : ''}`}
      aria-label={t('conversation.promptTemplates.title')}
      onCompositionStartCapture={() => {
        composing.current = true;
      }}
      onCompositionEndCapture={() => {
        composing.current = false;
      }}
    >
      {!picker && (
        <div className={styles.heading}>
          <div className={styles.headingTitle}>
            <h1>{t('conversation.promptTemplates.title')}</h1>
            <PromptSyncStatus />
          </div>
          <Button type='primary' icon={<Plus />} onClick={() => setEditor({})}>
            {t('conversation.promptTemplates.create')}
          </Button>
        </div>
      )}
      {picker && <PromptSyncStatus />}
      {publicError && (
        <Alert
          type='warning'
          content={t(
            `conversation.promptTemplates.errors.${publicError}` as 'conversation.promptTemplates.errors.INVALID_PROMPT_TEMPLATE',
            {
              defaultValue: t('conversation.promptTemplates.loadFailed'),
            }
          )}
        />
      )}
      <Tabs
        activeTab={tab}
        onChange={(value) => {
          setTab(value as PromptTab);
          setSelected(undefined);
          setMobileDetail(false);
          setTag('');
        }}
      >
        {availableTabs.map((id) => (
          <Tabs.TabPane
            key={id}
            title={`${t(`conversation.promptTemplates.${id}`)}${picker ? '' : ` ${data?.choices(id).length ?? 0}`}`}
          />
        ))}
      </Tabs>
      <div className={`${styles.grid} ${mobileDetail ? styles.mobileDetail : ''}`}>
        <section className={styles.list} aria-label={t('conversation.promptTemplates.list')}>
          <div className={styles.filters}>
            <Input
              prefix={<Search />}
              allowClear
              maxLength={200}
              value={query}
              onChange={setQuery}
              placeholder={t('conversation.promptTemplates.search')}
              aria-label={t('conversation.promptTemplates.search')}
            />
            <div className={styles.tags}>
              {['', ...tags].map((value) => (
                <Button
                  key={value}
                  type={tag === value ? 'secondary' : 'text'}
                  size='mini'
                  onClick={() => setTag(value)}
                >
                  {value || t('conversation.promptTemplates.all')}
                </Button>
              ))}
            </div>
          </div>
          <div className={styles.scroll}>
            {data?.loading && !base.length ? (
              <div className={styles.empty}>
                <Spin />
              </div>
            ) : items.length ? (
              items.map((item) => (
                <PromptRow
                  key={item.key}
                  item={item}
                  selected={detail?.key === item.key}
                  showSummary={picker}
                  onClick={() => select(item)}
                />
              ))
            ) : (
              <div className={styles.empty}>
                <FileText size={30} />
                <h3>{t(`conversation.promptTemplates.${emptyKey}`)}</h3>
                {query || tag ? (
                  <Button
                    onClick={() => {
                      setQuery('');
                      setTag('');
                    }}
                  >
                    {t('conversation.promptTemplates.clearFilters')}
                  </Button>
                ) : tab === 'personal' ? (
                  <Button onClick={() => setEditor({})}>{t('conversation.promptTemplates.create')}</Button>
                ) : tab === 'favorites' ? (
                  <Button onClick={() => setTab('public')}>{t('conversation.promptTemplates.browsePublic')}</Button>
                ) : !data?.publicState?.sourceUrl ? (
                  <Button onClick={() => void navigate('/settings/factory')}>
                    {t('conversation.promptTemplates.configure')}
                  </Button>
                ) : (
                  <Button icon={<Refresh />} onClick={() => void data.load(false, true)}>
                    {t('conversation.promptTemplates.sync')}
                  </Button>
                )}
              </div>
            )}
          </div>
          <div className={styles.count}>{t('conversation.promptTemplates.count', { count: items.length })}</div>
        </section>
        <section className={styles.detail} aria-label={t('conversation.promptTemplates.detail')}>
          {detail ? (
            <>
              <header className={styles.detailHeader}>
                <Button
                  type='text'
                  icon={<ArrowLeft />}
                  className={styles.mobileBack}
                  onClick={() => setMobileDetail(false)}
                >
                  {t('conversation.promptTemplates.backList')}
                </Button>
                <div className={styles.rowMeta}>
                  {t(
                    detail.kind === 'personal'
                      ? 'conversation.promptTemplates.personal'
                      : 'conversation.promptTemplates.public'
                  )}
                  {detail.revision ? ` · r${detail.revision}` : ''}
                </div>
                <div className={styles.titleRow}>
                  <h2>{detail.name}</h2>
                  {detail.kind === 'public' && !detail.unavailable && (
                    <Tooltip
                      content={t(
                        detail.favoriteId
                          ? 'conversation.promptTemplates.unfavorite'
                          : 'conversation.promptTemplates.favorite'
                      )}
                    >
                      <Button
                        type='text'
                        disabled={busy}
                        aria-label={t(
                          detail.favoriteId
                            ? 'conversation.promptTemplates.unfavorite'
                            : 'conversation.promptTemplates.favorite'
                        )}
                        icon={<Star theme={detail.favoriteId ? 'filled' : 'outline'} />}
                        onClick={() =>
                          void run(async () => {
                            await data?.favorite(detail);
                          })
                        }
                      />
                    </Tooltip>
                  )}
                </div>
                <div className={styles.tags}>
                  {detail.tags.map((value) => (
                    <Tag key={value} size='small'>
                      {value}
                    </Tag>
                  ))}
                </div>
                <div className={styles.origin}>
                  {t(
                    detail.kind === 'personal'
                      ? detail.personal?.origin
                        ? 'conversation.promptTemplates.copyIndependent'
                        : 'conversation.promptTemplates.personalHint'
                      : 'conversation.promptTemplates.publicHint'
                  )}
                </div>
                <div className={styles.actions}>
                  {detail.unavailable ? (
                    <Button
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await data?.favorite(detail);
                        })
                      }
                    >
                      {t('conversation.promptTemplates.removeFavorite')}
                    </Button>
                  ) : (
                    <>
                      <Button type='primary' loading={busy} onClick={() => void run(use)}>
                        {t(onUse ? 'conversation.promptTemplates.insert' : 'conversation.promptTemplates.useNew')}
                      </Button>
                      {!picker &&
                        (detail.personal ? (
                          <>
                            <Button icon={<Edit />} onClick={() => setEditor({ original: detail.personal })}>
                              {t('conversation.promptTemplates.edit')}
                            </Button>
                            <Button
                              icon={<Copy />}
                              aria-label={t('conversation.promptTemplates.copy')}
                              onClick={() => setEditor({ copy: detail })}
                            />
                            <Button
                              status='danger'
                              icon={<Delete />}
                              aria-label={t('conversation.promptTemplates.delete')}
                              onClick={() => deleteTemplate(detail.personal!)}
                            />
                          </>
                        ) : (
                          <Button icon={<Copy />} onClick={() => setEditor({ copy: detail })}>
                            {t('conversation.promptTemplates.copyPersonal')}
                          </Button>
                        ))}
                    </>
                  )}
                </div>
              </header>
              <article className={`${styles.body} ${styles.markdown}`}>
                {detail.unavailable ? (
                  <Alert
                    type='warning'
                    content={t(
                      detail.unavailable === 'source_unavailable'
                        ? 'conversation.promptTemplates.otherSourceHint'
                        : detail.unavailable === 'unknown'
                          ? 'conversation.promptTemplates.loadFailed'
                          : 'conversation.promptTemplates.unpublishedHint'
                    )}
                  />
                ) : (
                  <>
                    <div className={styles.muted}>{t('conversation.promptTemplates.body')}</div>
                    <ReactMarkdown skipHtml>{detail.body}</ReactMarkdown>
                  </>
                )}
              </article>
              {actionError && (
                <Alert
                  type='error'
                  content={t(
                    `conversation.promptTemplates.errors.${actionError}` as 'conversation.promptTemplates.errors.INVALID_PROMPT_TEMPLATE',
                    { defaultValue: t('conversation.promptTemplates.saveFailed') }
                  )}
                />
              )}
            </>
          ) : (
            <div className={styles.empty}>
              <FileText size={30} />
              <p>{t('conversation.promptTemplates.select')}</p>
            </div>
          )}
        </section>
      </div>
      {editor && (
        <PromptEditor
          key={`${data?.userId}:${editor.original?.id ?? 'new'}`}
          {...editor}
          onClose={() => setEditor(undefined)}
        />
      )}
    </section>
  );
}
