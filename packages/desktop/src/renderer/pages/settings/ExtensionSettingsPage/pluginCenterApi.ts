import { httpGet, httpPost } from '@/common/adapter/httpBridge';
import type { LocalPackage } from '@/common/chat/interactive/types';

export type CatalogPlugin = {
  name: string;
  displayName: string;
  description: string;
  version: string;
  sha256: string;
  size: number;
  engine: string | null;
};
export type PluginCatalogState = {
  sourceUrl: string | null;
  catalog: { schemaVersion: number; items: CatalogPlugin[] } | null;
  error: string | null;
  lastUpdated: string | null;
};
export const pluginCenterApi = {
  catalog: httpGet<PluginCatalogState, void>('/api/plugin-center/client-catalog'),
  install: httpPost<LocalPackage, { name: string; version: string; sha256: string; replace: boolean }>(
    '/api/plugin-center/install'
  ),
};
