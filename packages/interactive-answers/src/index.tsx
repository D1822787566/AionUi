import React, { useRef } from 'react';
import { createRoot } from 'react-dom/client';
import '@arco-design/web-react/dist/css/arco.css';
import './style.css';
import { GenuiBlock } from './vendor/GenuiBlock.tsx';
import { GenuiActionContext } from './vendor/action-context.ts';
import type { GenuiSpec } from './vendor/spec.ts';
import type { BlockInteractionState } from './vendor/state/interaction-store.ts';
import { initialInteractionState } from './initialState';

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
  if (event.source !== parent || event.data?.token !== boot.token || !['theme', 'busy'].includes(event.data?.type))
    return;
  if (event.data.type === 'busy') {
    const root = document.getElementById('root');
    if (root && typeof event.data.payload === 'boolean') root.inert = event.data.payload || !boot.interactive;
    return;
  }
  const { dark, font } = event.data.payload ?? {};
  if (typeof dark === 'boolean') document.body.setAttribute('arco-theme', dark ? 'dark' : 'light');
  if (typeof font === 'number' && font >= 12 && font <= 24) document.body.style.fontSize = `${font}px`;
});
window.addEventListener('error', () => post('error', boot.labels.error));
window.addEventListener('unhandledrejection', () => post('error', boot.labels.error));
function App() {
  const state = useRef<BlockInteractionState>(initialState);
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
  createRoot(document.getElementById('root')!).render(<App />);
  const resize = () => post('height', Math.ceil(document.documentElement.scrollHeight));
  new ResizeObserver(resize).observe(document.body);
  post('ready', null);
} catch {
  post('error', boot.labels.error);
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
