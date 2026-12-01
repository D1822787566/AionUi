export type PromptContent = { name: string; tags: string[]; body: string };
export type PromptOrigin = { sourceUrl: string; templateId: string; publishedRevision: number };
export type PublicPrompt = PromptContent & { id: string; publishedRevision: number; publishedAt: string };
export type PersonalPrompt = PromptContent & {
  id: string;
  revision: number;
  origin: PromptOrigin | null;
  createdAt: string;
  updatedAt: string;
};
export type PromptFavorite = {
  favoriteId: string;
  sourceUrl: string;
  templateId: string;
  lastKnownName: string;
  availability: 'available' | 'unpublished' | 'source_unavailable' | 'unknown';
  template: PublicPrompt | null;
};
export type PublicPromptState = {
  sourceUrl: string | null;
  schemaVersion: number;
  catalogRevision: number;
  items: PublicPrompt[];
  cacheAvailable: boolean;
  stale: boolean;
  syncing: boolean;
  refreshRecommended: boolean;
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  lastErrorCode: string | null;
};
export type PromptChoice = PromptContent & {
  key: string;
  id: string;
  kind: 'public' | 'personal';
  revision: number;
  sourceUrl?: string;
  favoriteId?: string;
  unavailable?: string;
  personal?: PersonalPrompt;
};
export type PromptTab = 'all' | 'public' | 'personal' | 'favorites';
export function promptMatches(item: PromptChoice, query: string, tag: string): boolean {
  return (
    (!tag || item.tags.includes(tag)) &&
    [item.name, ...item.tags, item.body].join('\n').toLocaleLowerCase().includes(query.toLocaleLowerCase())
  );
}
