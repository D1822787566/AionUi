import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, Empty, Space, Spin, Tag, Typography } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import type { LocalPackage } from '@/common/chat/interactive/types';
import { pluginCenterApi, type CatalogPlugin, type PluginCatalogState } from './pluginCenterApi';
import styles from './PluginManagement.module.css';

export default function PluginCatalog({
  packages,
  busy,
  onInstall,
}: {
  packages: LocalPackage[];
  busy: boolean;
  onInstall: (item: CatalogPlugin) => void;
}) {
  const { t } = useTranslation();
  const [state, setState] = useState<PluginCatalogState | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    try {
      const value = await pluginCenterApi.catalog.invoke();
      if (generation.current === current) {
        setState(value);
        setFailed(false);
      }
    } catch {
      if (generation.current === current) setFailed(true);
    } finally {
      if (generation.current === current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    return () => {
      generation.current++;
    };
  }, [refresh]);
  return (
    <section className='flex flex-col gap-12px'>
      <div className='flex items-center justify-between gap-12px'>
        <Typography.Title heading={5}>{t('settings.plugins.catalogTitle')}</Typography.Title>
        <Button loading={loading} disabled={busy || loading} onClick={() => void refresh()}>
          {t('settings.plugins.catalogRefresh')}
        </Button>
      </div>
      <Typography.Paragraph type='secondary'>{t('settings.plugins.catalogDescription')}</Typography.Paragraph>
      {(failed || state?.error) && (
        <Alert
          type='warning'
          content={t(
            state?.error === 'PLUGIN_SOURCE_NOT_CONFIGURED'
              ? 'settings.plugins.catalogConnect'
              : 'settings.plugins.catalogFailed'
          )}
        />
      )}
      <Spin loading={loading}>
        {!state?.catalog?.items.length ? (
          <Empty description={t('settings.plugins.catalogEmpty')} />
        ) : (
          <div className='flex flex-col gap-12px'>
            {state.catalog.items.map((item) => {
              const installed = packages.find((p) => p.name === item.name);
              const same = installed?.sha256 === item.sha256;
              return (
                <Card
                  className={styles.card}
                  key={item.name}
                  title={item.displayName}
                  extra={
                    <Button type='primary' disabled={busy || loading || same} onClick={() => onInstall(item)}>
                      {t(
                        same
                          ? 'settings.plugins.catalogInstalled'
                          : installed
                            ? 'settings.plugins.catalogReplace'
                            : 'settings.plugins.catalogInstall'
                      )}
                    </Button>
                  }
                >
                  <Space>
                    <Tag>{item.version}</Tag>
                    {installed && installed.version !== item.version && (
                      <Tag>
                        {t('settings.plugins.catalogInstalled')} {installed.version}
                      </Tag>
                    )}
                  </Space>
                  <Typography.Paragraph>{item.description}</Typography.Paragraph>
                </Card>
              );
            })}
          </div>
        )}
      </Spin>
    </section>
  );
}
