import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Collapse, Typography } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import { interactiveApi } from '@/common/chat/interactive/api';
import type { BlockResponse, InteractionState } from '@/common/chat/interactive/types';
import { conversation as conversationIpc } from '@/common/adapter/ipcBridge';
import { useInteractiveRuntime } from './useInteractiveRuntime';
import { buildFrameDocument, validFrameMessage } from './frame';
import { loadBundledAnswerFont, answerFontFamily } from './font';
import { summarizeSpec } from '@/common/chat/interactive/summary';
import collapseStyle from '@arco-design/web-react/es/Collapse/style/index.css?inline';
import alertStyle from '@arco-design/web-react/es/Alert/style/index.css?inline';
import buttonStyle from '@arco-design/web-react/es/Button/style/index.css?inline';
import typographyStyle from '@arco-design/web-react/es/Typography/style/index.css?inline';
import appearance from './InteractiveAnswer.module.css';
import iconStyle from './InteractiveAnswer.module.css?inline';

const shadowStyle = [collapseStyle, alertStyle, buttonStyle, typographyStyle, iconStyle].join('\n');

type Props = { conversation: string; message: string; line: number; raw: string; settled: boolean };
export default function InteractiveAnswer({ conversation, message, line, raw, settled }: Props) {
  const { t } = useTranslation();
  const { runtime, available, runtimeKey } = useInteractiveRuntime();
  const identity = useMemo(() => ({ conversation, message, line }), [conversation, message, line]);
  const [attempt, setAttempt] = useState(0);
  const completionRetry = useRef(false);
  const loadKey = JSON.stringify([identity, raw, settled, runtimeKey, !!runtime, attempt]);
  const [record, setRecord] = useState<{ key: string; data: BlockResponse }>();
  const [loadError, setLoadError] = useState(false);
  const block = record?.key === loadKey ? record.data : undefined;
  useEffect(() => {
    if (settled) return;
    completionRetry.current = false;
    return conversationIpc.turnCompleted.on((event) => {
      if (event.session_id !== conversation || completionRetry.current) return;
      completionRetry.current = true;
      setAttempt((value) => value + 1);
    });
  }, [settled, conversation, identity]);
  useEffect(() => {
    let disposed = false;
    setLoadError(false);
    void interactiveApi.block
      .invoke(identity)
      .then((data) => {
        if (!disposed) setRecord({ key: loadKey, data });
      })
      .catch(() => {
        if (!disposed) setLoadError(true);
      });
    return () => {
      disposed = true;
    };
  }, [loadKey, identity]);
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(180);
  const [error, setError] = useState<'' | 'failed' | 'unsaved' | 'actionFailed'>('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [diagnostic, setDiagnostic] = useState('');
  const [token, setToken] = useState(() => crypto.randomUUID());
  const pending = useRef(false);
  const state = useRef<InteractionState>({});
  const saves = useRef(Promise.resolve());
  const lastState = useRef('');
  const labels = useRef({ submit: t('messages.interactive.submit'), error: t('messages.interactive.failed') });
  labels.current = { submit: t('messages.interactive.submit'), error: t('messages.interactive.failed') };
  const doc = useMemo(
    () =>
      runtime && block?.spec && !block.error ? buildFrameDocument(runtime, block, token, labels.current) : undefined,
    [runtimeKey, !!runtime, block?.fingerprint, block?.interactive, block?.error, token]
  );
  useLayoutEffect(() => {
    let disposed = false;
    let committed = false;
    state.current = block?.state ?? {};
    lastState.current = '';
    setError('');
    setDiagnostic('');
    setReady(false);
    const onMessage = (event: MessageEvent) => {
      if (!validFrameMessage(event, frame.current?.contentWindow ?? null, token)) return;
      const { type, payload } = event.data;
      if (type === 'ready') {
        committed = true;
        setReady(true);
        syncTheme();
        const target = frame.current?.contentWindow;
        void loadBundledAnswerFont()
          .catch((): ArrayBuffer | null => null)
          .then((bytes) => {
            if (disposed || frame.current?.contentWindow !== target) return;
            target?.postMessage({ type: 'font', token, payload: { bytes, family: answerFontFamily() } }, '*');
          });
        return;
      }
      if (type === 'height') {
        if (typeof payload === 'number' && Number.isFinite(payload)) setHeight(Math.max(100, Math.min(2400, payload)));
        return;
      }
      if (type === 'error') {
        const code = payload && typeof payload === 'object' && 'code' in payload ? payload.code : '';
        setDiagnostic(
          typeof code === 'string' && ['startup', 'render', 'runtime', 'unhandled-rejection'].includes(code)
            ? code
            : 'runtime'
        );
        setError('failed');
        return;
      }
      if (!block?.interactive || !available || !payload || typeof payload !== 'object' || Array.isArray(payload))
        return;
      state.current = payload as InteractionState;
      if (type === 'state') {
        const serialized = JSON.stringify(payload);
        if (serialized === lastState.current) return;
        lastState.current = serialized;
        const current = state.current;
        saves.current = saves.current
          .catch(() => {})
          .then(() => interactiveApi.save.invoke({ ...identity, fingerprint: block.fingerprint, state: current }))
          .then(() => {
            if (!disposed) setError((current) => (current === 'unsaved' ? '' : current));
          })
          .catch(() => {
            if (!disposed) setError('unsaved');
          });
      }
      if (type === 'action' && !pending.current) {
        pending.current = true;
        setBusy(true);
        const request_id = crypto.randomUUID();
        const submitted = state.current;
        frame.current?.contentWindow?.postMessage({ type: 'busy', token, payload: true }, '*');
        void saves.current
          .then(() =>
            interactiveApi.action.invoke({
              ...identity,
              fingerprint: block.fingerprint,
              state: submitted,
              request_id,
            })
          )
          .catch(() => {
            if (!disposed) setError('actionFailed');
          })
          .finally(() => {
            pending.current = false;
            if (!disposed) frame.current?.contentWindow?.postMessage({ type: 'busy', token, payload: false }, '*');
            if (!disposed) setBusy(false);
          });
      }
    };
    const syncTheme = () =>
      frame.current?.contentWindow?.postMessage(
        {
          type: 'theme',
          token,
          payload: {
            dark: document.documentElement.getAttribute('data-theme') === 'dark',
            family: answerFontFamily(),
            font: Math.max(12, Math.min(24, parseFloat(getComputedStyle(document.body).fontSize) || 14)),
          },
        },
        '*'
      );
    const theme = new MutationObserver(syncTheme);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] });
    window.addEventListener('message', onMessage);
    const timeout = doc
      ? window.setTimeout(() => {
          if (!disposed && !committed) {
            setDiagnostic('timeout');
            setError('failed');
          }
        }, 10000)
      : undefined;
    return () => {
      disposed = true;
      theme.disconnect();
      window.removeEventListener('message', onMessage);
      window.clearTimeout(timeout);
    };
  }, [identity, block?.fingerprint, block?.interactive, doc, available, token]);
  const summary = useMemo(() => {
    try {
      return summarizeSpec(block?.spec ?? JSON.parse(raw));
    } catch {
      return [];
    }
  }, [block?.spec, raw]);
  return (
    <section
      className={appearance.root}
      style={{ margin: '12px 0', minWidth: 0, fontFamily: 'var(--md-font-family, var(--app-font-family))' }}
      data-testid='interactive-answer'
    >
      <style>{shadowStyle}</style>
      {(!doc || error) && <Typography.Text type='secondary'>{t('messages.interactive.summary')}</Typography.Text>}
      {(!doc || error) && summary.length > 0 && (
        <div className='whitespace-pre-wrap text-13px mb-8px'>{summary.join('\n')}</div>
      )}
      {error && <Alert type='error' content={t(`messages.interactive.${error}`)} />}
      {error === 'failed' && (
        <div className={appearance.recovery}>
          <Typography.Text type='secondary'>{`OIA_${diagnostic.toUpperCase().replaceAll('-', '_')}`}</Typography.Text>
          <Button
            size='small'
            onClick={() => {
              setToken(crypto.randomUUID());
              setAttempt((value) => value + 1);
            }}
          >
            {t('common.retry')}
          </Button>
        </div>
      )}
      {block?.error && <Alert type='warning' title={t('messages.interactive.readOnly')} content={block.error} />}
      {doc && error !== 'failed' ? (
        <>
          <iframe
            key={token}
            ref={frame}
            title={t('conversation.interactive.title')}
            name={`aionui-plugin-${token}`}
            sandbox='allow-scripts'
            referrerPolicy='no-referrer'
            srcDoc={doc}
            className='w-full border-0'
            style={{ width: '100%', border: 0, display: 'block', height, pointerEvents: busy ? 'none' : undefined }}
          />
          {!ready && <Typography.Text type='secondary'>{t('messages.interactive.loading')}</Typography.Text>}
          {busy && <Typography.Text>{t('messages.interactive.sending')}</Typography.Text>}
        </>
      ) : (
        <Typography.Paragraph type='secondary'>
          {loadError ? t('messages.interactive.readOnly') : t('messages.interactive.fallback')}
        </Typography.Paragraph>
      )}
      {error === 'unsaved' && (
        <Button
          size='small'
          onClick={() => {
            void interactiveApi.save
              .invoke({ ...identity, fingerprint: block?.fingerprint ?? '', state: state.current })
              .then(() => setError(''))
              .catch(() => setError('unsaved'));
          }}
        >
          {t('messages.interactive.retrySave')}
        </Button>
      )}
      <Collapse bordered={false}>
        <Collapse.Item name='raw' header={t('messages.interactive.raw')}>
          <pre className='whitespace-pre-wrap break-all'>{raw}</pre>
        </Collapse.Item>
      </Collapse>
    </section>
  );
}
