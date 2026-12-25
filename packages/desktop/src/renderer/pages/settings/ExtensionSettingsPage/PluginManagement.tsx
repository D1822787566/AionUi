import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Message,
  Modal,
  Space,
  Spin,
  Switch,
  Tag,
  Tabs,
  Typography,
  Upload,
} from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useSWRConfig } from 'swr';
import { extensions, type IExtensionInfo } from '@/common/adapter/ipcBridge';
import { interactiveApi } from '@/common/chat/interactive/api';
import { INTERACTIVE_AVAILABILITY_KEY, type LocalPackage } from '@/common/chat/interactive/types';
import { useExtensionSettingsTabs } from '@/renderer/hooks/system/useExtensionSettingsTabs';
import styles from './PluginManagement.module.css';
import PluginCatalog from './PluginCatalog';
import { pluginCenterApi, type CatalogPlugin } from './pluginCenterApi';
import SettingsPageWrapper from '../components/SettingsPageWrapper';

export default function PluginManagement({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { mutate } = useSWRConfig();
  const tabs = useExtensionSettingsTabs();
  const [plugins, setPlugins] = useState<IExtensionInfo[]>([]);
  const [packages, setPackages] = useState<LocalPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('catalog');
  const [refreshToken, setRefreshToken] = useState(0);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const busyRef = useRef(false);
  const reload = useCallback(async () => {
    const [list, local] = await Promise.all([
      extensions.getLoadedExtensions.invoke(),
      interactiveApi.packages.invoke(),
    ]);
    setPlugins([
      ...list,
      ...local
        .filter((p) => !list.some((item) => item.name === p.name))
        .map((p) => ({ name: p.name, display_name: p.name, version: p.version, source: 'local', enabled: false })),
    ]);
    setPackages(local);
  }, []);
  useEffect(() => {
    void reload()
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
    const changed = () => {
      void reload().catch((e) => setError(String(e)));
    };
    const off = extensions.stateChanged.on(changed);
    const offLocal = interactiveApi.changed.on(changed);
    return () => {
      off();
      offLocal();
    };
  }, [reload]);
  const run = async (name: string, operation: () => Promise<unknown>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(name);
    setError('');
    try {
      await operation();
      // Management can be the only mounted view: invalidate even when no runtime hook hears the event.
      await mutate(INTERACTIVE_AVAILABILITY_KEY, null, false);
      await mutate(INTERACTIVE_AVAILABILITY_KEY);
      await reload();
      Message.success(t('settings.plugins.saved'));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };
  const install = async (file: File) => {
    if (file.size > 16 * 1024 * 1024) {
      setError(t('settings.plugins.tooLarge'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setError(t('settings.plugins.failed'));
    reader.onload = () => {
      const archive = String(reader.result).split(',')[1];
      if (!archive) {
        setError(t('settings.plugins.failed'));
        return;
      }
      Modal.confirm({
        className: styles.dialog,
        title: t('settings.plugins.installTitle'),
        content: t('settings.plugins.replaceConfirm'),
        onOk: () => run('install', () => interactiveApi.install.invoke({ archive, replace: true })),
      });
    };
    reader.readAsDataURL(file);
  };
  const installFromCenter = (item: CatalogPlugin) => {
    const replace = packages.some((p) => p.name === item.name);
    Modal.confirm({
      className: styles.dialog,
      title: t('settings.plugins.installTitle'),
      content: t('settings.plugins.catalogConfirm', { name: item.displayName, version: item.version }),
      onOk: () =>
        run(item.name, () =>
          pluginCenterApi.install.invoke({ name: item.name, version: item.version, sha256: item.sha256, replace })
        ),
    });
  };
  const content = (
    <div className={`${styles.root} flex flex-col gap-16px`}>
      <div className={styles.header}>
        <div className={`${styles.heading} flex flex-col gap-8px`}>
          <Typography.Title heading={5}>{t('settings.plugins.title')}</Typography.Title>
          <Typography.Paragraph type='secondary'>{t('settings.plugins.managementDescription')}</Typography.Paragraph>
        </div>
        <div className={styles.actions}>
          {activeTab === 'catalog' && (
            <Button
              loading={catalogLoading}
              disabled={busy !== null || catalogLoading}
              onClick={() => setRefreshToken((value) => value + 1)}
            >
              {t('settings.plugins.catalogRefresh')}
            </Button>
          )}
          <Upload
            accept='.zip'
            showUploadList={false}
            beforeUpload={(file) => {
              void install(file);
              return false;
            }}
            disabled={busy !== null}
          >
            <Button loading={busy === 'install'}>{t('settings.plugins.install')}</Button>
          </Upload>
        </div>
      </div>
      {error && <Alert type='error' title={t('settings.plugins.failed')} content={error} />}
      <Tabs activeTab={activeTab} onChange={setActiveTab} headerPadding={false} destroyOnHide={false}>
        <Tabs.TabPane key='catalog' title={t('settings.plugins.catalogTitle')}>
          <PluginCatalog
            packages={packages}
            busy={busy !== null}
            onInstall={installFromCenter}
            refreshToken={refreshToken}
            onLoadingChange={setCatalogLoading}
          />
        </Tabs.TabPane>
        <Tabs.TabPane key='installed' title={t('settings.plugins.catalogInstalled')}>
          <Spin loading={loading} className='w-full'>
            {plugins.length === 0 ? (
              <Empty description={t('settings.plugins.empty')} />
            ) : (
              <div className='flex flex-col gap-12px'>
                {plugins.map((plugin) => {
                  const local = packages.find((p) => p.name === plugin.name);
                  const setting = tabs.find((tab) => tab.extensionName === plugin.name);
                  return (
                    <Card
                      key={plugin.name}
                      className={styles.card}
                      title={plugin.display_name || plugin.name}
                      extra={
                        <Switch
                          aria-label={`${plugin.name} ${t('settings.plugins.enabled')}`}
                          checked={plugin.enabled}
                          disabled={busy !== null || (local?.runnable === false && !plugin.enabled)}
                          loading={busy === plugin.name}
                          onChange={(checked) =>
                            void run(plugin.name, () =>
                              checked
                                ? extensions.enableExtension.invoke({ name: plugin.name })
                                : extensions.disableExtension.invoke({ name: plugin.name })
                            )
                          }
                        />
                      }
                    >
                      <Space wrap>
                        <Tag>{plugin.version}</Tag>
                        <Tag>{plugin.source}</Tag>
                        <Tag>{plugin.enabled ? t('settings.plugins.enabled') : t('settings.plugins.disabled')}</Tag>
                        <Tag>
                          {local
                            ? local.runnable
                              ? t('settings.plugins.ready')
                              : t('settings.plugins.invalid')
                            : t('settings.plugins.legacy')}
                        </Tag>
                      </Space>
                      <Typography.Paragraph>{plugin.description}</Typography.Paragraph>
                      {local?.error && <Alert type='error' content={local.error} />}
                      {local && (
                        <Typography.Paragraph type='secondary' className='break-all'>
                          {t('settings.plugins.payload')}: {local.sha256}
                        </Typography.Paragraph>
                      )}
                      <Space>
                        <Button
                          onClick={() =>
                            setting
                              ? navigate(`/settings/ext/${encodeURIComponent(setting.id)}`)
                              : Modal.info({
                                  className: styles.dialog,
                                  title: plugin.display_name || plugin.name,
                                  content: (
                                    <div>
                                      {plugin.description}
                                      <br />
                                      {plugin.version}
                                      <br />
                                      {t('settings.plugins.noSettings')}
                                    </div>
                                  ),
                                })
                          }
                        >
                          {t('settings.plugins.settings')}
                        </Button>
                        {local && (
                          <Button
                            status='danger'
                            disabled={busy !== null}
                            onClick={() =>
                              Modal.confirm({
                                className: styles.dialog,
                                title: t('settings.plugins.uninstall'),
                                content: t('settings.plugins.uninstallConfirm'),
                                onOk: () =>
                                  run(plugin.name, () => interactiveApi.uninstall.invoke({ name: plugin.name })),
                              })
                            }
                          >
                            {t('settings.plugins.uninstall')}
                          </Button>
                        )}
                      </Space>
                    </Card>
                  );
                })}
              </div>
            )}
          </Spin>
        </Tabs.TabPane>
      </Tabs>
    </div>
  );
  return embedded ? content : <SettingsPageWrapper>{content}</SettingsPageWrapper>;
}
