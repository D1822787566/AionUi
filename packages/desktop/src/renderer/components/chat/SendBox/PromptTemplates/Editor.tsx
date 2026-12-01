import { Alert, Button, Input, Modal } from '@arco-design/web-react';
import React, { useId, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { useTranslation } from 'react-i18next';
import { promptErrorCode, usePromptTemplates } from './data';
import type { PersonalPrompt, PromptChoice } from './types';
import styles from './PromptTemplates.module.css';

export default function PromptEditor({
  original,
  copy,
  onClose,
}: {
  original?: PersonalPrompt;
  copy?: PromptChoice;
  onClose: () => void;
}): React.ReactElement {
  const { t } = useTranslation();
  const data = usePromptTemplates();
  const initial = original ?? copy;
  const [name, setName] = useState(initial?.name ?? '');
  const [tags, setTags] = useState(initial?.tags.join(', ') ?? '');
  const [body, setBody] = useState(initial?.body ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [base, setBase] = useState(original);
  const [pane, setPane] = useState<'edit' | 'preview'>('edit');
  const [discard, setDiscard] = useState(false);
  const id = useId();
  const size = new TextEncoder().encode(body).length;
  const cancel = (): void => {
    const current = base ?? copy;
    if (name === (current?.name ?? '') && tags === (current?.tags.join(', ') ?? '') && body === (current?.body ?? '')) {
      onClose();
      return;
    }
    setDiscard(true);
  };
  const save = async (): Promise<void> => {
    if (!data || saving || uncertain) return;
    const parsedTags = tags.trim() ? tags.split(/[,，]/).map((tag) => tag.trim()) : [];
    if (
      ![...name.trim()].length ||
      [...name.trim()].length > 120 ||
      !body.trim() ||
      size > 65536 ||
      parsedTags.length > 8 ||
      parsedTags.some((tag) => !tag || [...tag].length > 32) ||
      new Set(parsedTags).size !== parsedTags.length
    ) {
      setError('INVALID_PROMPT_TEMPLATE');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const origin =
        copy?.kind === 'public' && copy.sourceUrl
          ? { sourceUrl: copy.sourceUrl, templateId: copy.id, publishedRevision: copy.revision }
          : (copy?.personal?.origin ?? undefined);
      await data.save({ name: name.trim(), tags: parsedTags, body }, base, origin);
      onClose();
    } catch (failure) {
      const code = promptErrorCode(failure);
      setError(code);
      if (!base && code === 'PROMPT_STORAGE_UNAVAILABLE') setUncertain(true);
    } finally {
      setSaving(false);
    }
  };
  const reload = async (): Promise<void> => {
    if (!original || !data || saving) return;
    setSaving(true);
    try {
      const latest = await data.reload(original);
      setBase(latest);
      setName(latest.name);
      setTags(latest.tags.join(', '));
      setBody(latest.body);
      setError('');
    } catch (failure) {
      setError(promptErrorCode(failure));
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <Modal
        visible
        title={t(
          base
            ? 'conversation.promptTemplates.edit'
            : copy
              ? 'conversation.promptTemplates.copyPersonal'
              : 'conversation.promptTemplates.create'
        )}
        className={`${styles.editorModal} ${styles.roundedModal}`}
        style={{ width: 'min(1000px, calc(100vw - 32px))' }}
        maskClosable={false}
        focusLock
        autoFocus
        escToExit={!saving && !discard}
        closable={!saving}
        onCancel={cancel}
        footer={
          <div className={styles.editorFooter}>
            <span>{t('conversation.promptTemplates.personalHint')}</span>
            <Button disabled={saving} onClick={cancel}>
              {t('common.cancel')}
            </Button>
            <Button type='primary' loading={saving} disabled={uncertain} onClick={() => void save()}>
              {t('common.save')}
            </Button>
          </div>
        }
      >
        {(error || uncertain) && (
          <div className={styles.editorAlerts}>
            {error && (
              <Alert
                type='error'
                content={t(
                  `conversation.promptTemplates.errors.${error}` as 'conversation.promptTemplates.errors.INVALID_PROMPT_TEMPLATE',
                  {
                    defaultValue: t('conversation.promptTemplates.saveFailed'),
                  }
                )}
                action={
                  error === 'PROMPT_REVISION_CONFLICT' ? (
                    <Button size='mini' disabled={saving} onClick={() => void reload()}>
                      {t('conversation.promptTemplates.reload')}
                    </Button>
                  ) : undefined
                }
              />
            )}
            {uncertain && <Alert type='warning' content={t('conversation.promptTemplates.uncertainCreate')} />}
          </div>
        )}
        <div className={styles.editorSwitch}>
          <Button
            size='small'
            type={pane === 'edit' ? 'primary' : 'secondary'}
            aria-pressed={pane === 'edit'}
            onClick={() => setPane('edit')}
          >
            {t('common.edit')}
          </Button>
          <Button
            size='small'
            type={pane === 'preview' ? 'primary' : 'secondary'}
            aria-pressed={pane === 'preview'}
            onClick={() => setPane('preview')}
          >
            {t('preview.preview')}
          </Button>
        </div>
        <div className={styles.editorGrid} data-pane={pane}>
          <div className={styles.editorFields}>
            <label htmlFor={`${id}-name`}>
              {t('conversation.promptTemplates.name')} <span aria-hidden='true'>*</span>
            </label>
            <Input id={`${id}-name`} aria-required autoFocus value={name} disabled={saving} onChange={setName} />
            <label htmlFor={`${id}-tags`}>{t('conversation.promptTemplates.tags')}</label>
            <Input
              id={`${id}-tags`}
              aria-describedby={`${id}-tags-hint`}
              value={tags}
              disabled={saving}
              onChange={setTags}
            />
            <small id={`${id}-tags-hint`} className={styles.muted}>
              {t('conversation.promptTemplates.tagsHint')}
            </small>
            <label htmlFor={`${id}-body`}>
              {t('conversation.promptTemplates.body')} <span aria-hidden='true'>*</span>
            </label>
            <Input.TextArea
              id={`${id}-body`}
              aria-required
              aria-describedby={`${id}-size`}
              value={body}
              disabled={saving}
              onChange={setBody}
              rows={9}
            />
            <small id={`${id}-size`} className={styles.editorSize}>{`${size.toLocaleString()} / 65,536 B`}</small>
          </div>
          <section className={styles.editorPreview} aria-label={t('conversation.promptTemplates.preview')}>
            <div className={styles.muted}>{t('conversation.promptTemplates.preview')}</div>
            {name.trim() && <h2>{name}</h2>}
            {body.trim() ? (
              <div className={styles.markdown}>
                <ReactMarkdown skipHtml>{body}</ReactMarkdown>
              </div>
            ) : (
              <p className={styles.muted}>{t('conversation.promptTemplates.previewEmpty')}</p>
            )}
          </section>
        </div>
      </Modal>
      <Modal
        visible={discard}
        className={styles.roundedModal}
        title={t('preview.unsavedChangesTitle')}
        okText={t('common.confirm')}
        cancelText={t('common.cancel')}
        maskClosable={false}
        autoFocus
        focusLock
        onCancel={() => setDiscard(false)}
        onOk={onClose}
      >
        {t('preview.unsavedChangesMessage')}
      </Modal>
    </>
  );
}
