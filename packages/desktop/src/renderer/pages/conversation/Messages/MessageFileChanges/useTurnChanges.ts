import { ipcBridge } from '@/common';
import type { TurnFileChanges } from '@/common/types/platform/turnFileChanges';
import { useEffect, useState } from 'react';

/** Scoped cache accepts only newer server revisions, including after reconnect. */
export function useTurnChanges(conversation: string | undefined, ids: string[]) {
  const key = [...new Set(ids)].sort().join(',');
  const [state, setState] = useState<{
    conversation?: string;
    turns: Record<string, TurnFileChanges>;
    error: boolean;
    unknown: string[];
  }>({ turns: {}, error: false, unknown: [] });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    if (!conversation || !key) return;
    setState((previous) =>
      previous.conversation === conversation ? previous : { conversation, turns: {}, error: false, unknown: [] }
    );
    const merge = (items: TurnFileChanges[], unknown: string[] = []) => {
      if (!alive) return;
      setState((previous) => {
        const turns = { ...previous.turns };
        for (const item of items)
          if (
            item.conversation_id === conversation &&
            (!turns[item.turn_id] || turns[item.turn_id].revision < item.revision)
          )
            turns[item.turn_id] = item;
        return { conversation, turns, error: false, unknown: unknown.filter((id) => !turns[id]) };
      });
    };
    const load = async () => {
      try {
        const turns = key.split(',');
        for (let i = 0; i < turns.length; i += 100) {
          const result = await ipcBridge.conversation.listTurnFileChanges.invoke({
            conversation_id: conversation,
            turn_ids: turns.slice(i, i + 100),
          });
          merge(result.turns, result.uncollected_turn_ids);
        }
      } catch (error) {
        if (alive)
          setState((previous) =>
            typeof error === 'object' && error !== null && 'status' in error && error.status === 404
              ? { ...previous, unknown: key.split(','), error: false }
              : { ...previous, error: true }
          );
      }
    };
    void load();
    const off = ipcBridge.conversation.fileChanges.on((event) => {
      if (event.summary?.conversation_id === conversation) merge([event.summary]);
      if (event.conversation_id === conversation && event.storage_error)
        setState((previous) => ({ ...previous, error: true }));
    });
    const reconnect = ipcBridge.conversation.realtimeReconnected.on(() => void load());
    return () => {
      alive = false;
      off();
      reconnect();
    };
  }, [conversation, key, retry]);
  return {
    turns: state.conversation === conversation ? state.turns : {},
    error: state.conversation === conversation && state.error,
    unknown: state.conversation === conversation ? state.unknown : [],
    retry: () => setRetry((value) => value + 1),
  };
}
