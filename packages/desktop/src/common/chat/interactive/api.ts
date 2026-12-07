import { httpGet, httpPost, httpPut, wsEmitter } from '@/common/adapter/httpBridge';
import type { BlockIdentity, BlockResponse, InteractiveMode, LocalPackage, Runtime, InteractionState } from './types';
const modePath = (p: { conversation: string }) =>
  `/api/conversations/${encodeURIComponent(p.conversation)}/interactive-mode`;
const blockPath = (p: BlockIdentity) =>
  `/api/conversations/${encodeURIComponent(p.conversation)}/messages/${encodeURIComponent(p.message)}/interactive/${p.line}`;
export const interactiveApi = {
  packages: httpGet<LocalPackage[], void>('/api/extensions/local-packages'),
  install: httpPost<LocalPackage, { archive: string; replace: boolean }>('/api/extensions/local-packages/install'),
  uninstall: httpPost<void, { name: string }>('/api/extensions/local-packages/uninstall'),
  runtime: httpGet<Runtime, void>('/api/extensions/interactive-answers/answer-runtime'),
  mode: httpGet<InteractiveMode, { conversation: string }>(modePath),
  setMode: httpPut<InteractiveMode, { conversation: string; enabled: boolean }>(modePath, (p) => ({
    enabled: p.enabled,
  })),
  block: httpGet<BlockResponse, BlockIdentity>(blockPath),
  save: httpPut<void, BlockIdentity & { fingerprint: string; state: InteractionState }>(blockPath, (p) => ({
    fingerprint: p.fingerprint,
    state: p.state,
  })),
  action: httpPost<unknown, BlockIdentity & { fingerprint: string; state: InteractionState; request_id: string }>(
    (p) => `${blockPath(p)}/action`,
    (p) => ({ fingerprint: p.fingerprint, state: p.state, request_id: p.request_id })
  ),
  changed: wsEmitter<{ name: string }>('extensions.localPackagesChanged'),
};
