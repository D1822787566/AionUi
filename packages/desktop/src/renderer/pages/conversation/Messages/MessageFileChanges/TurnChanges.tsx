import { ipcBridge } from '@/common';
import type { TurnFileChanges, TurnFileDiff, TurnFileEntry } from '@/common/types/platform/turnFileChanges';
import { usePreviewLauncher } from '@/renderer/hooks/file/usePreviewLauncher';
import { getFileTypeInfo } from '@/renderer/utils/file/fileType';
import { Alert, Button, Spin } from '@arco-design/web-react';
import { FileCode, Down, Right } from '@icon-park/react';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styles from './TurnChanges.module.css';

/** One terminal result per server turn. Diff content is immutable server history. */
export default function TurnChanges({ summary }: { summary: TurnFileChanges }) {
  const { t } = useTranslation();
  const { launchPreview, errorKind } = usePreviewLauncher();
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<TurnFileEntry>();
  const [diff, setDiff] = useState<TurnFileDiff>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);
  useEffect(
    () => () => {
      request.current++;
    },
    []
  );
  const files = summary.files;
  const net = files.filter((file) => file.diff_state !== 'no_net_change');
  if (summary.phase === 'collecting' || (!files.length && summary.completeness === 'complete')) return null;
  const title = net.length
    ? t('conversation.fileChanges.title', { count: net.length })
    : t(files.length ? 'conversation.fileChanges.noNet' : 'conversation.fileChanges.noneConfirmed');
  const view = async (file: TurnFileEntry) => {
    const token = ++request.current;
    setExpanded(true);
    setSelected(file);
    setDiff(undefined);
    setLoading(true);
    setFailed(false);
    try {
      const result = await ipcBridge.conversation.getTurnFileDiff.invoke({
        conversation_id: summary.conversation_id,
        turn_id: summary.turn_id,
        file_id: file.file_id,
      });
      if (token !== request.current) return;
      setDiff(result);
      if (result.diff_state === 'available' && result.patch !== null)
        void launchPreview({
          file_name: file.path,
          title: t('conversation.fileChanges.history'),
          contentType: 'diff',
          editable: false,
          language: 'diff',
          diffContent: result.patch,
        });
    } catch {
      if (token === request.current) setFailed(true);
    } finally {
      if (token === request.current) setLoading(false);
    }
  };
  const reason = (file: TurnFileEntry) =>
    t(`conversation.fileChanges.states.${file.diff_state}` as 'conversation.fileChanges.states.incomplete');
  return (
    <section className={styles.card} data-testid='turn-file-changes' data-turn-id={summary.turn_id} aria-label={title}>
      <div className={styles.header}>
        <FileCode aria-hidden size={16} />
        <strong className={styles.title}>{title}</strong>
        <span className={styles.meta}>
          {t('conversation.fileChanges.knownText')} <span className={styles.added}>+{summary.added}</span>{' '}
          <span className={styles.removed}>−{summary.removed}</span>
        </span>
        <button
          type='button'
          className={styles.viewButton}
          disabled={!files.length}
          onClick={() => void view(files.find((file) => file.diff_state === 'available') ?? files[0])}
        >
          {t('conversation.fileChanges.view')}
        </button>
      </div>
      {summary.phase !== 'completed' && (
        <div className={styles.phase}>
          {t(`conversation.fileChanges.phases.${summary.phase}` as 'conversation.fileChanges.phases.completed')}
        </div>
      )}
      {summary.completeness !== 'complete' && (
        <Alert className='mt-8px' type='warning' content={t('conversation.fileChanges.partial')} />
      )}
      <div className={styles.fileList}>
        {(expanded ? files : files.slice(0, 3)).map((file) => (
          <div key={file.file_id} className={styles.fileRow}>
            <button
              type='button'
              className={styles.pathButton}
              data-testid='turn-file-path'
              title={file.path}
              onClick={() => void view(file)}
            >
              <span className={styles.path}>{file.path}</span>
            </button>
            <span className={styles.changeType} data-change={file.change_type}>
              {t(`conversation.fileChanges.types.${file.change_type}` as 'conversation.fileChanges.types.modified')}
            </span>
            {file.added !== null && file.removed !== null ? (
              <span className={styles.stats}>
                <span className={styles.added}>+{file.added}</span>{' '}
                <span className={styles.removed}>−{file.removed}</span>
              </span>
            ) : (
              <span className={styles.stats}>{reason(file)}</span>
            )}
          </div>
        ))}
      </div>
      {files.length > 3 && (
        <button
          type='button'
          className={styles.expandButton}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <Down /> : <Right />}
          <span>
            {t(expanded ? 'conversation.fileChanges.collapse' : 'conversation.fileChanges.expand', {
              count: files.length,
            })}
          </span>
        </button>
      )}
      {selected && (
        <div className='mt-6px' aria-live='polite'>
          {loading ? (
            <Spin />
          ) : failed ? (
            <Alert
              type='error'
              content={
                <>
                  {t('conversation.fileChanges.readFailed')}{' '}
                  <Button onClick={() => selected && void view(selected)}>{t('common.retry')}</Button>
                </>
              }
            />
          ) : (
            diff && (
              <div className={styles.resultRow}>
                {diff.diff_state === 'available'
                  ? t('conversation.fileChanges.openedHistory')
                  : selected && reason({ ...selected, diff_state: diff.diff_state })}
                {selected && (
                  <button
                    type='button'
                    className={styles.actionButton}
                    onClick={() => {
                      const info = getFileTypeInfo(selected.path);
                      const absolute = /^(?:[a-z]:[\\/]|\/)/i.test(selected.path);
                      void launchPreview({
                        ...(absolute ? { originalPath: selected.path } : { relativePath: selected.path }),
                        file_name: selected.path.split(/[\\/]/).pop(),
                        contentType: info.contentType,
                        editable: info.editable,
                        language: info.language,
                      });
                    }}
                  >
                    {t('conversation.fileChanges.current')}
                  </button>
                )}
              </div>
            )
          )}
          {errorKind && <Alert type='error' content={t('conversation.fileChanges.currentFailed')} />}
        </div>
      )}
    </section>
  );
}
