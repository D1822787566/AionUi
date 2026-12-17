export type Topic = { id: string; name: string; description: string; sortOrder: number; revision: number };
export type Example = {
  id: string;
  topicId: string;
  title: string;
  summary: string;
  introduction: string;
  format: 'video' | 'web';
  resourceId: string;
  publishedRevision: number;
  publishedAt: string;
};
export type CatalogState = {
  sourceUrl: string | null;
  catalog: { schemaVersion: number; catalogRevision: number; topics: Topic[]; items: Example[] } | null;
  lastUpdated: string | null;
  error: string | null;
};
