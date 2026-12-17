import { useEffect } from 'react';
import useSWR from 'swr';
import { extensions } from '@/common/adapter/ipcBridge';
import { httpGet } from '@/common/adapter/httpBridge';
import type { CatalogState, Example } from './types';

export const exampleCatalog = httpGet<CatalogState, void>('/api/example-center/client-catalog');
export function useExampleCenterEnabled(): boolean {
  const { data, mutate } = useSWR(
    'example-center.enabled',
    async () => (await extensions.getLoadedExtensions.invoke()).some((p) => p.name === 'example-center' && p.enabled),
    { revalidateOnFocus: false, revalidateOnReconnect: false }
  );
  useEffect(
    () =>
      extensions.stateChanged.on(() => {
        void mutate();
      }),
    [mutate]
  );
  return data === true;
}
export function resourceUrl(source: string, item: Example, action: 'media' | 'document'): string {
  const base = new URL(source);
  if (
    !['http:', 'https:'].includes(base.protocol) ||
    base.username ||
    base.password ||
    !/^[0-9a-f-]{36}$/.test(item.resourceId)
  )
    throw new Error('INVALID_RESOURCE');
  return `${base.href.replace(/\/$/, '')}/api/example-center/resources/${item.resourceId}/${action}`;
}
