import { useEffect } from 'react';
import useSWR from 'swr';
import { extensions } from '@/common/adapter/ipcBridge';
import { interactiveApi } from '@/common/chat/interactive/api';
import { INTERACTIVE_PLUGIN, INTERACTIVE_AVAILABILITY_KEY } from '@/common/chat/interactive/types';
export function useInteractiveRuntime() {
  const availability = useSWR(
    INTERACTIVE_AVAILABILITY_KEY,
    async () => {
      const [list, packages] = await Promise.all([
        extensions.getLoadedExtensions.invoke(),
        interactiveApi.packages.invoke(),
      ]);
      const local = packages.find((p) => p.name === INTERACTIVE_PLUGIN && p.runnable);
      return list.some((p) => p.name === INTERACTIVE_PLUGIN && p.enabled) && local ? local.sha256 : null;
    },
    { revalidateOnFocus: true, revalidateOnMount: true, dedupingInterval: 0, shouldRetryOnError: false }
  );
  useEffect(() => {
    const off = extensions.stateChanged.on((event) => {
      if (event.name === INTERACTIVE_PLUGIN) {
        if (!event.enabled) void availability.mutate(null, false);
        else void availability.mutate();
      }
    });
    const local = interactiveApi.changed.on((event) => {
      if (event.name === INTERACTIVE_PLUGIN) {
        void availability.mutate(null, false).then(() => availability.mutate());
      }
    });
    return () => {
      off();
      local();
    };
  }, [availability.mutate]);
  const runtime = useSWR(
    availability.data ? ['interactive-plugin-runtime', availability.data] : null,
    () => interactiveApi.runtime.invoke(),
    { shouldRetryOnError: false, revalidateOnFocus: true }
  );
  return {
    available: !!availability.data,
    runtimeKey: availability.data ?? null,
    runtime: availability.data ? runtime.data : undefined,
    refresh: availability.mutate,
  };
}
