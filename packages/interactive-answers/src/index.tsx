import React, { useLayoutEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import '@arco-design/web-react/dist/css/arco.css';
import './style.css';
import { GenuiBlock } from './vendor/GenuiBlock.tsx';
import { GenuiActionContext } from './vendor/action-context.ts';
import type { GenuiSpec } from './vendor/spec.ts';
import type { BlockInteractionState } from './vendor/state/interaction-store.ts';
import { initialInteractionState } from './initialState';
import { applyBundledFont } from './font';
import { isResizeObserverNotification, observeFrameHeight } from './runtime';

declare global {
  interface Window {
    __AIONUI_PLUGIN__: {
      token: string;
      spec: GenuiSpec;
      state?: BlockInteractionState;
      interactive: boolean;
      labels: { submit: string; error: string };
    };
  }
}
const boot = window.__AIONUI_PLUGIN__;
const initialState = initialInteractionState(boot.spec, boot.state);
const post = (type: string, payload: unknown) => parent.postMessage({ type, token: boot.token, payload }, '*');
window.addEventListener('message', (event) => {
  if (
    event.source !== parent ||
    event.data?.token !== boot.token ||
    !['theme', 'busy', 'font'].includes(event.data?.type)
  )
    return;
  if (event.data.type === 'font') {
    void applyBundledFont(event.data.payload);
    return;
  }
  if (event.data.type === 'busy') {
    const root = document.getElementById('root');
    if (root && typeof event.data.payload === 'boolean') root.inert = event.data.payload || !boot.interactive;
    return;
  }
  const { dark, font, family } = event.data.payload ?? {};
  if (typeof family === 'string' && family.length <= 1024)
    document.documentElement.style.setProperty('--answer-font-family', family);
  if (typeof dark === 'boolean') document.body.setAttribute('arco-theme', dark ? 'dark' : 'light');
  if (typeof font === 'number' && font >= 12 && font <= 24) document.body.style.fontSize = `${font}px`;
});
window.addEventListener('error', (event) => {
  if (isResizeObserverNotification(event.message)) return;
  post('error', { code: 'runtime' });
});
window.addEventListener('unhandledrejection', () => post('error', { code: 'unhandled-rejection' }));
function App() {
  const state = useRef<BlockInteractionState>(initialState);
  useLayoutEffect(() => {
    const stop = observeFrameHeight((height) => post('height', height));
    post('ready', null);
    return stop;
  }, []);
  return (
    <GenuiActionContext.Provider
      value={(action) => {
        if (boot.interactive && action === 'submit') post('action', state.current);
      }}
    >
      <div inert={!boot.interactive}>
        <GenuiBlock
          spec={boot.spec}
          stateKey={boot.token}
          initialState={initialState}
          animateEntrance={false}
          onStateSnapshot={(value) => {
            state.current = value;
          }}
          onStateChange={(value) => {
            state.current = value;
            if (boot.interactive) post('state', value);
          }}
        />
      </div>
    </GenuiActionContext.Provider>
  );
}
try {
  createRoot(document.getElementById('root')!, { onUncaughtError: () => post('error', { code: 'render' }) }).render(
    <App />
  );
} catch {
  post('error', { code: 'startup' });
}
// User gestures cannot turn package text into navigation or external form requests.
document.addEventListener(
  'click',
  (event) => {
    const target = event.target;
    if (target instanceof Element && target.closest('a')) event.preventDefault();
  },
  true
);
document.addEventListener('submit', (event) => event.preventDefault(), true);
