export type CapabilityKind = 'skill' | 'mcp';

/** A capability reference attached to the text in a send box. */
export type CapabilityMention = {
  kind: CapabilityKind;
  key: string;
  name: string;
  start: number;
  end: number;
  temporary?: boolean;
};

export type CapabilityCommand = {
  kind: CapabilityKind;
  key: string;
  name: string;
  description?: string;
  temporary?: boolean;
};

export type ActiveCapabilityQuery = {
  start: number;
  end: number;
  query: string;
};

/**
 * Finds the slash fragment immediately before the caret. The boundary check
 * keeps URLs, drive paths and dates as ordinary text.
 */
export function findCapabilityQueryAtCaret(value: string, caret: number): ActiveCapabilityQuery | null {
  const safeCaret = Math.max(0, Math.min(caret, value.length));
  const beforeCaret = value.slice(0, safeCaret);
  const slash = beforeCaret.lastIndexOf('/');
  if (slash < 0) return null;

  const preceding = slash > 0 ? value[slash - 1] : '';
  if (preceding && !/\s|[([{;,，。！？：:]/u.test(preceding)) return null;

  const prefix = value.slice(0, slash);
  // Neither fenced code nor inline code is a command context.
  if ((prefix.match(/```|~~~/g)?.length ?? 0) % 2 || (prefix.split('\n').pop()?.match(/`/g)?.length ?? 0) % 2)
    return null;
  const query = beforeCaret.slice(slash + 1);
  if (!/^[\p{L}\p{N}_.-]*$/u.test(query)) return null;
  if (query.includes('://')) return null;

  return { start: slash, end: safeCaret, query };
}

export function capabilityToken(mention: Pick<CapabilityMention, 'name' | 'kind'>): string {
  return `[${mention.kind === 'skill' ? 'Skill' : 'MCP'} · ${mention.name} ×]`;
}

export function capabilityMentionMatchesText(value: string, mention: CapabilityMention): boolean {
  return value.slice(mention.start, mention.end) === capabilityToken(mention);
}

/** Replace a slash fragment and shift existing ranges around the replacement. */
export function insertCapabilityMention(
  value: string,
  query: ActiveCapabilityQuery,
  command: CapabilityCommand,
  mentions: CapabilityMention[]
): { value: string; caret: number; mentions: CapabilityMention[] } {
  const token = capabilityToken(command);
  const nextValue = `${value.slice(0, query.start)}${token}${value.slice(query.end)}`;
  const delta = token.length - (query.end - query.start);
  const nextMentions = mentions
    .filter((mention) => !(mention.start < query.end && mention.end > query.start))
    .map((mention) => {
      if (mention.start >= query.end) {
        return { ...mention, start: mention.start + delta, end: mention.end + delta };
      }
      return mention;
    });
  const nextMention: CapabilityMention = {
    kind: command.kind,
    key: command.key,
    name: command.name,
    start: query.start,
    end: query.start + token.length,
    temporary: command.temporary,
  };

  return {
    value: nextValue,
    caret: query.start + token.length,
    mentions: [...nextMentions, nextMention].sort((a, b) => a.start - b.start),
  };
}

export function removeCapabilityMention(
  value: string,
  target: CapabilityMention,
  mentions: CapabilityMention[]
): { value: string; caret: number; mentions: CapabilityMention[] } {
  const nextValue = `${value.slice(0, target.start)}${value.slice(target.end)}`;
  const delta = target.end - target.start;
  return {
    value: nextValue,
    caret: target.start,
    mentions: mentions
      .filter((mention) => mention !== target && !(mention.start >= target.start && mention.end <= target.end))
      .map((mention) =>
        mention.start >= target.end ? { ...mention, start: mention.start - delta, end: mention.end - delta } : mention
      ),
  };
}

/**
 * Rebase ranges after ordinary text editing. Overlapping edits invalidate only
 * the affected capability; edits before/after a token keep it attached.
 */
export function reconcileCapabilityMentions(
  previousValue: string,
  nextValue: string,
  mentions: CapabilityMention[]
): CapabilityMention[] {
  if (previousValue === nextValue) return mentions;

  let prefix = 0;
  while (prefix < previousValue.length && prefix < nextValue.length && previousValue[prefix] === nextValue[prefix]) {
    prefix += 1;
  }
  let previousSuffix = previousValue.length;
  let nextSuffix = nextValue.length;
  while (
    previousSuffix > prefix &&
    nextSuffix > prefix &&
    previousValue[previousSuffix - 1] === nextValue[nextSuffix - 1]
  ) {
    previousSuffix -= 1;
    nextSuffix -= 1;
  }
  const delta = nextSuffix - previousSuffix;

  return mentions.flatMap((mention) => {
    if (mention.end <= prefix) {
      return capabilityMentionMatchesText(nextValue, mention) ? [mention] : [];
    }
    if (mention.start >= previousSuffix) {
      const shifted = { ...mention, start: mention.start + delta, end: mention.end + delta };
      return capabilityMentionMatchesText(nextValue, shifted) ? [shifted] : [];
    }
    return [];
  });
}

export function toApiCapabilityMentions(mentions: CapabilityMention[]) {
  if (!isCapabilityMentionArray(mentions))
    throw new Error('CAPABILITY_INVALID: select the saved capability labels again');
  return mentions.map(({ kind, key, start, end }) => ({ kind, key, start, end }));
}

/** Validate persisted drafts without inferring identities from their text. */
export function isCapabilityMentionArray(value: unknown): value is CapabilityMention[] {
  return (
    Array.isArray(value) &&
    value.every((item: unknown) => {
      if (!item || typeof item !== 'object') return false;
      const mention = item as Record<string, unknown>;
      return (
        (mention.kind === 'skill' || mention.kind === 'mcp') &&
        typeof mention.key === 'string' &&
        !!mention.key &&
        typeof mention.name === 'string' &&
        typeof mention.start === 'number' &&
        Number.isInteger(mention.start) &&
        mention.start >= 0 &&
        typeof mention.end === 'number' &&
        Number.isInteger(mention.end) &&
        mention.end > mention.start
      );
    })
  );
}

export type CapabilityReceipt = CapabilityMention & {
  status: 'prepared' | 'loaded' | 'used' | 'not_used' | 'failed';
  tool?: string;
  reason?: string;
  calls?: Array<{ tool: string; status: 'used' | 'failed' }>;
};

/** Old or malformed history metadata must not make the text message unreadable. */
export function isCapabilityReceipt(value: unknown): value is CapabilityReceipt {
  if (!value || typeof value !== 'object') return false;
  const receipt = value as Record<string, unknown>;
  return (
    (receipt.kind === 'skill' || receipt.kind === 'mcp') &&
    typeof receipt.key === 'string' &&
    typeof receipt.name === 'string' &&
    typeof receipt.status === 'string' &&
    ['prepared', 'loaded', 'used', 'not_used', 'failed'].includes(receipt.status) &&
    (receipt.calls === undefined ||
      (Array.isArray(receipt.calls) &&
        receipt.calls.every((call: unknown) => {
          if (!call || typeof call !== 'object') return false;
          const item = call as Record<string, unknown>;
          return typeof item.tool === 'string' && (item.status === 'used' || item.status === 'failed');
        })))
  );
}
