import { ipcBridge } from '@/common';
import type { TurnFileChanges, TurnFileDiff, TurnFileEntry } from '@/common/types/platform/turnFileChanges';
import { usePreviewLauncher } from '@/renderer/hooks/file/usePreviewLauncher';
import { getFileTypeInfo } from '@/renderer/utils/file/fileType';
import { Alert, Button, Spin } from '@arco-design/web-react';
import { FileCode, Down, Right } from '@icon-park/react';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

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
    <section
      className='border-1 border-solid border-base rd-12px p-12px text-13px'
      data-testid='turn-file-changes'
      data-turn-id={summary.turn_id}
      aria-label={title}
    >
      <div className='flex items-center flex-wrap gap-8px'>
        <FileCode aria-hidden size={16} />
        <strong>{title}</strong>
        <span className='text-t-secondary'>
          {t('conversation.fileChanges.knownText')} +{summary.added} −{summary.removed}
        </span>
        <Button
          type='text'
          size='mini'
          disabled={!files.length}
          onClick={() => void view(files.find((file) => file.diff_state === 'available') ?? files[0])}
        >
          {t('conversation.fileChanges.view')}
        </Button>
      </div>
      <div className='text-t-secondary mt-4px'>
        {t(`conversation.fileChanges.phases.${summary.phase}` as 'conversation.fileChanges.phases.completed')}
      </div>
      {summary.completeness !== 'complete' && (
        <Alert className='mt-8px' type='warning' content={t('conversation.fileChanges.partial')} />
      )}
      {(expanded ? files : files.slice(0, 3)).map((file) => (
        <div key={file.file_id} className='flex items-center min-w-0 gap-8px mt-4px'>
          <Button type='text' className='min-w-0 flex-1 text-left!' title={file.path} onClick={() => void view(file)}>
            <span className='truncate block'>{file.path}</span>
          </Button>
          <span>
            {t(`conversation.fileChanges.types.${file.change_type}` as 'conversation.fileChanges.types.modified')}
          </span>
          <span className='text-t-secondary'>
            {file.added !== null && file.removed !== null ? `+${file.added} −${file.removed}` : reason(file)}
          </span>
        </div>
      ))}
      {files.length > 3 && (
        <Button
          type='text'
          size='mini'
          aria-expanded={expanded}
          icon={expanded ? <Down /> : <Right />}
          onClick={() => setExpanded(!expanded)}
        >
          {t(expanded ? 'conversation.fileChanges.collapse' : 'conversation.fileChanges.expand', {
            count: files.length,
          })}
        </Button>
      )}
      {selected && (
        <div className='mt-8px' aria-live='polite'>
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
              <div>
                {diff.diff_state === 'available'
                  ? t('conversation.fileChanges.openedHistory')
                  : selected && reason({ ...selected, diff_state: diff.diff_state })}
              </div>
            )
          )}
          {selected && (
            <Button
              className='mt-12px'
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
            </Button>
          )}
          {errorKind && <Alert type='error' content={t('conversation.fileChanges.currentFailed')} />}
        </div>
      )}
    </section>
  );
}
