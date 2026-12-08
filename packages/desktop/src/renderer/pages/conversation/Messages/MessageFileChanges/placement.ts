import type { TMessage } from '@/common/chat/chatLib';
/** Locate by real backend turn identities, never by user-message ordinal or time. */
export function fileChangePlacements(rows: Array<{ sourceMessageIds?: string[]; id: string }>, messages: TMessage[]) {
  const messageTurns = new Map(
    messages
      .filter((message) => !message.hidden && message.backend_turn_id)
      .map((message) => [message.id, message.backend_turn_id!])
  );
  const last = new Map<string, number>();
  rows.forEach((row, index) => {
    for (const id of row.sourceMessageIds ?? [row.id]) {
      const turn = messageTurns.get(id);
      if (turn) last.set(turn, index);
    }
  });
  const result = new Map<number, string[]>();
  for (const [turn, index] of last) result.set(index, [...(result.get(index) ?? []), turn]);
  return result;
}
