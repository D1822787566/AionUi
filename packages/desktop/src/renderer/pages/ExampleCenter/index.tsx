import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Empty, Spin, Tag } from '@arco-design/web-react';
import { ArrowLeft, Play, Refresh, WebPage } from '@icon-park/react';
import { useTranslation } from 'react-i18next';
import { exampleCatalog, resourceUrl, useExampleCenterEnabled } from './useExampleCenter';
import type { CatalogState, Example } from './types';
import styles from './example-center.module.css';
import Thumbnail from './Thumbnail';
import { useThemeContext } from '@/renderer/hooks/context/ThemeContext';

export default function ExampleCenter() {
  const { t } = useTranslation();
  const { theme } = useThemeContext();
  const enabled = useExampleCenterEnabled();
  const [state, setState] = useState<CatalogState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [topic, setTopic] = useState('');
  const [detail, setDetail] = useState<Example | null>(null);
  const [document, setDocument] = useState('');
  const [media, setMedia] = useState('');
  const request = useRef(0);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const syncFrameTheme = useCallback(() => {
    frameRef.current?.contentWindow?.postMessage(
      { type: 'example-center-theme', appearance: theme, embedded: true },
      '*'
    );
  }, [theme]);
  useEffect(() => {
    const report = (event: MessageEvent) => {
      if (
        frameRef.current &&
        event.source === frameRef.current.contentWindow &&
        event.data?.type === 'example-center-error' &&
        ['script', 'resource'].includes(event.data.stage)
      )
        setError('EXAMPLE_WEB_FAILED');
    };
    window.addEventListener('message', report);
    return () => window.removeEventListener('message', report);
  }, []);
  useEffect(() => {
    if (document) syncFrameTheme();
  }, [document, syncFrameTheme]);
  const mounted = useRef(true);
  const clear = useCallback(() => {
    request.current++;
    setDocument('');
    setMedia('');
    setError('');
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current++;
    };
  }, []);
  const refresh = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const next = await exampleCatalog.invoke();
      if (!mounted.current) return;
      setState(next);
      if (next.error) setError(next.error);
      setTopic((old) => (next.catalog?.topics.some((p) => p.id === old) ? old : (next.catalog?.topics[0]?.id ?? '')));
    } catch {
      if (mounted.current) {
        setState(null);
        setError('EXAMPLE_CONNECTION_FAILED');
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, []);
  useEffect(() => {
    if (enabled) void refresh();
    else {
      setState(null);
      setDetail(null);
      clear();
    }
  }, [enabled, refresh, clear]);
  const open = async (item: Example) => {
    clear();
    setDetail(item);
    const serial = request.current;
    setBusy(true);
    try {
      const next = await exampleCatalog.invoke();
      const current = next.catalog?.items.find((p) => p.id === item.id);
      if (next.error || !current || !next.sourceUrl) throw new Error(next.error ?? 'CONTENT_UNAVAILABLE');
      if (!mounted.current || serial !== request.current) return;
      setState(next);
      setDetail(current);
      if (current.format === 'video') setMedia(resourceUrl(next.sourceUrl, current, 'media'));
      else {
        const response = await fetch(resourceUrl(next.sourceUrl, current, 'document'), {
          credentials: 'omit',
          redirect: 'error',
        });
        if (!response.ok)
          throw new Error(response.status === 404 ? 'CONTENT_UNAVAILABLE' : 'EXAMPLE_CONNECTION_FAILED');
        const result = (await response.json()) as { document?: string };
        if (!result.document || result.document.length > 20 * 1024 * 1024) throw new Error('INVALID_RESOURCE');
        if (mounted.current && serial === request.current) setDocument(result.document);
      }
    } catch (e) {
      if (mounted.current && serial === request.current)
        setError(e instanceof Error ? e.message : 'EXAMPLE_CONNECTION_FAILED');
    } finally {
      if (mounted.current && serial === request.current) setBusy(false);
    }
  };
  const back = () => {
    clear();
    setDetail(null);
    setBusy(false);
  };
  if (!enabled) return <Empty description={t('settings.exampleCenter.disabled')} />;
  const selected = state?.catalog?.topics.find((p) => p.id === topic);
  const items = state?.catalog?.items.filter((p) => p.topicId === topic) ?? [];
  return (
    <div
      className={`${styles.root} ${detail?.format === 'web' ? styles.webDetailRoot : ''}`}
      data-example-detail={detail?.format ?? 'list'}
    >
      <header className={styles.header}>
        <div>
          <h1>{t('settings.exampleCenter.title')}</h1>
          <p>{t('settings.exampleCenter.subtitle')}</p>
        </div>
        <Button
          loading={busy}
          icon={<Refresh />}
          onClick={() => {
            void refresh();
          }}
        >
          {t('settings.exampleCenter.refresh')}
        </Button>
      </header>
      {error && (
        <Alert
          type='warning'
          title={t('settings.exampleCenter.failed')}
          content={
            <span>
              {error === 'CONTENT_UNAVAILABLE'
                ? t('settings.exampleCenter.unavailable')
                : t('settings.exampleCenter.connect')}{' '}
              <code>{error}</code>
              {detail && (
                <Button type='text' onClick={() => void open(detail)}>
                  {t('settings.exampleCenter.retry')}
                </Button>
              )}
            </span>
          }
        />
      )}
      {state?.lastUpdated && (
        <p className={styles.updated}>
          {t('settings.exampleCenter.updated')} {new Date(state.lastUpdated).toLocaleString()}
        </p>
      )}
      <Spin loading={busy} className={styles.body}>
        {detail ? (
          <section className={styles.detail}>
            <Button type='text' icon={<ArrowLeft />} onClick={back}>
              {t('settings.exampleCenter.back')}
            </Button>
            <h2>{detail.title}</h2>
            <p>{detail.summary}</p>
            <div className={styles.viewer}>
              {media && (
                <video
                  key={media}
                  src={media}
                  controls
                  preload='metadata'
                  onError={() => setError('EXAMPLE_MEDIA_FAILED')}
                />
              )}
              {document && (
                <iframe
                  ref={frameRef}
                  title={detail.title}
                  sandbox='allow-scripts'
                  referrerPolicy='no-referrer'
                  srcDoc={document}
                  onLoad={syncFrameTheme}
                />
              )}
              {!media && !document && !busy && <Empty description={t('settings.exampleCenter.connect')} />}
            </div>
            <p className={styles.introduction}>{detail.introduction}</p>
          </section>
        ) : (
          <div className={styles.columns}>
            <nav className={styles.topics} aria-label={t('settings.exampleCenter.topics')}>
              {state?.catalog?.topics.map((p) => (
                <Button
                  key={p.id}
                  type='text'
                  className={topic === p.id ? styles.topicActive : undefined}
                  long
                  onClick={() => setTopic(p.id)}
                >
                  {p.name}
                </Button>
              ))}
            </nav>
            <section className={styles.content}>
              <h2>{selected?.name ?? t('settings.exampleCenter.topics')}</h2>
              <p>{selected?.description}</p>
              {!items.length ? (
                <Empty description={t('settings.exampleCenter.preparing')} />
              ) : (
                <div className={styles.cards}>
                  {items.map((item) => (
                    <article key={item.id} className={styles.card}>
                      <div className={styles.art}>
                        <Thumbnail web={item.format === 'web'} />
                        <span className={styles.typeIcon}>
                          {item.format === 'video' ? <Play size={18} /> : <WebPage size={18} />}
                        </span>
                      </div>
                      <div className={styles.cardBody}>
                        <Tag>{t(`settings.exampleCenter.${item.format}`)}</Tag>
                        <h3>{item.title}</h3>
                        <p>{item.summary}</p>
                        <Button type='text' onClick={() => void open(item)}>
                          {t(
                            item.format === 'video' ? 'settings.exampleCenter.watch' : 'settings.exampleCenter.browse'
                          )}
                        </Button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </Spin>
    </div>
  );
}
