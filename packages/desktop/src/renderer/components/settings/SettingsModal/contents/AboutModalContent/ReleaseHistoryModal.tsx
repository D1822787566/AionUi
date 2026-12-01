/**
 * @license
 * Copyright 2026 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import type { UpdateReleaseNotes } from '@/common/update/updateTypes';
import MarkdownView from '@/renderer/components/Markdown';
import { formatDateTime } from '@/renderer/services/i18n/format';
import { Button, Modal, Tag, Timeline, Typography } from '@arco-design/web-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

type Props = {
  visible: boolean;
  currentVersion: string;
  onCancel: () => void;
};

const ReleaseHistoryModal: React.FC<Props> = ({ visible, currentVersion, onCancel }) => {
  const { t, i18n } = useTranslation();
  const [releases, setReleases] = useState<UpdateReleaseNotes[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const requestId = useRef(0);
  const requestedPage = useRef(1);

  const loadReleases = useCallback(async (page: number) => {
    const id = ++requestId.current;
    requestedPage.current = page;
    setLoading(true);
    setFailed(false);
    if (page === 1) {
      setReleases([]);
      setHasMore(false);
    }
    try {
      const response = await ipcBridge.update.getReleaseHistory.invoke({ page });
      if (id !== requestId.current) return;
      if (!response?.success || !response.data) throw new Error('Release history request failed');
      const data = response.data;
      setReleases((previous) =>
        page === 1
          ? data.releases
          : [
              ...previous,
              ...data.releases.filter((release) => !previous.some((item) => item.version === release.version)),
            ]
      );
      setHasMore(data.hasMore);
    } catch {
      if (id === requestId.current) setFailed(true);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) void loadReleases(1);
    return () => {
      requestId.current += 1;
    };
  }, [visible, loadReleases]);

  return (
    <Modal
      title={t('update.releaseLog')}
      visible={visible}
      onCancel={onCancel}
      footer={null}
      unmountOnExit
      className='!w-720px max-w-[calc(100vw-32px)]'
    >
      <div data-testid='release-history' className='max-h-65vh overflow-y-auto custom-scrollbar px-8px'>
        <Timeline>
          {releases.map((release) => {
            const timestamp = release.publishedAt ? Date.parse(release.publishedAt) : Number.NaN;
            return (
              <Timeline.Item key={release.version}>
                <div className='flex flex-wrap items-center gap-8px mb-6px'>
                  <Typography.Text className='!text-18px font-600 text-t-primary'>v{release.version}</Typography.Text>
                  {release.version === currentVersion && (
                    <Tag color='arcoblue' size='small'>
                      {t('update.installedVersionLabel')}
                    </Tag>
                  )}
                  {release.status === 'paused' && <Tag size='small'>{t('update.releasePaused')}</Tag>}
                  {release.status === 'rolled_back' && <Tag size='small'>{t('update.releaseRolledBack')}</Tag>}
                </div>
                {Number.isFinite(timestamp) && (
                  <div className='text-12px text-t-tertiary mb-12px'>
                    {formatDateTime(timestamp, i18n?.language, {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                )}
                <div className='text-13px text-t-secondary leading-relaxed pb-20px break-words'>
                  {release.body ? <MarkdownView>{release.body}</MarkdownView> : t('update.noReleaseNotes')}
                </div>
              </Timeline.Item>
            );
          })}
        </Timeline>
        {loading && <Typography.Text type='secondary'>{t('update.releaseNotesLoading')}</Typography.Text>}
        {!loading && !failed && releases.length === 0 && (
          <Typography.Text type='secondary'>{t('update.historyEmpty')}</Typography.Text>
        )}
        {failed ? (
          <div className='flex items-center justify-between gap-8px pb-8px'>
            <Typography.Text type='secondary'>{t('update.historyLoadFailed')}</Typography.Text>
            <Button size='small' onClick={() => void loadReleases(requestedPage.current)}>
              {t('common.retry')}
            </Button>
          </div>
        ) : hasMore ? (
          <Button
            long
            loading={loading}
            className='mb-8px'
            onClick={() => void loadReleases(requestedPage.current + 1)}
          >
            {t('update.historyLoadMore')}
          </Button>
        ) : null}
      </div>
    </Modal>
  );
};

export default ReleaseHistoryModal;
