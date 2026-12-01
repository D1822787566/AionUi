import { httpRequest, isBackendHttpError, wsEmitter } from '@/common/adapter/httpBridge';
import { configService } from '@/common/config/configService';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  PersonalPrompt,
  PromptChoice,
  PromptContent,
  PromptFavorite,
  PromptOrigin,
  PublicPromptState,
} from './types';

type Snapshot = {
  userId?: string;
  publicState?: PublicPromptState;
  personal: PersonalPrompt[];
  favorites: PromptFavorite[];
  loading: boolean;
  error?: string;
  sourceEpoch: number;
  newCount: number;
};
const EMPTY: Snapshot = { personal: [], favorites: [], loading: false, sourceEpoch: 0, newCount: 0 };
const sourceListeners = new Set<() => void>();
/** Call after the existing platform setting has actually been persisted. */
export function notifyPromptSourceChanged(): void {
  sourceListeners.forEach((listener) => listener());
}
export function promptErrorCode(error: unknown): string {
  return isBackendHttpError(error) ? error.code || 'PROMPT_STORAGE_UNAVAILABLE' : 'PROMPT_STORAGE_UNAVAILABLE';
}
type PromptData = Snapshot & {
  load: (check?: boolean, force?: boolean) => Promise<void>;
  save: (content: PromptContent, original?: PersonalPrompt, origin?: PromptOrigin) => Promise<PersonalPrompt>;
  reload: (template: PersonalPrompt) => Promise<PersonalPrompt>;
  remove: (template: PersonalPrompt) => Promise<void>;
  favorite: (choice: PromptChoice) => Promise<void>;
  choices: (tab: string) => PromptChoice[];
  usable: (choice: PromptChoice) => boolean;
  verifyUser: (userId: string) => Promise<boolean>;
};
const Context = createContext<PromptData | null>(null);
export const usePromptTemplates = (): PromptData | null => useContext(Context);
const currentUser = async (signal?: AbortSignal): Promise<string> => {
  const user = await httpRequest<{ id: string }>('GET', '/api/system/current-user', undefined, { signal });
  if (!user?.id) throw new Error('PROMPT_USER_CHANGED');
  return user.id;
};

export function PromptTemplatesProvider({
  children,
  identityKey,
}: {
  children: React.ReactNode;
  identityKey: string;
}): React.ReactElement {
  const [state, setState] = useState<Snapshot>(EMPTY);
  const live = useRef(state);
  live.current = state;
  const generation = useRef(0);
  const controller = useRef(new AbortController());
  const pending = useRef<Promise<void> | null>(null);
  const pendingKind = useRef({ check: false, force: false });
  const used = useRef(false);
  const previousIdentity = useRef(identityKey);
  const loadRef = useRef<PromptData['load']>(async () => {});
  const invalidate = useCallback((sourceOnly: boolean) => {
    generation.current++;
    controller.current.abort();
    controller.current = new AbortController();
    pending.current = null;
    setState((old) =>
      sourceOnly
        ? {
            ...old,
            publicState: undefined,
            favorites: [],
            sourceEpoch: old.sourceEpoch + 1,
            newCount: 0,
            loading: false,
          }
        : { ...EMPTY, sourceEpoch: old.sourceEpoch + 1 }
    );
  }, []);
  const load = useCallback(async (check = false, force = false) => {
    used.current = true;
    if (pending.current) {
      if ((force && !pendingKind.current.force) || (check && !pendingKind.current.check)) {
        await pending.current;
        return loadRef.current(check, force);
      }
      return pending.current;
    }
    pendingKind.current = { check, force };
    const epoch = generation.current;
    const signal = controller.current.signal;
    const request = async (): Promise<void> => {
      setState((old) => ({ ...old, loading: true }));
      try {
        const userId = await currentUser(signal);
        if (epoch !== generation.current) return;
        if (live.current.userId && live.current.userId !== userId) {
          setState({ ...EMPTY, userId, sourceEpoch: live.current.sourceEpoch + 1, loading: true });
        }
        const results = await Promise.allSettled([
          httpRequest<PublicPromptState>('GET', '/api/prompt-templates/public', undefined, { signal }),
          httpRequest<{ templates: PersonalPrompt[] }>('GET', '/api/prompt-templates/personal', undefined, { signal }),
          httpRequest<{ favorites: PromptFavorite[] }>('GET', '/api/prompt-templates/favorites', undefined, { signal }),
        ]);
        const confirmedUser = await currentUser(signal);
        if (epoch !== generation.current) return;
        if (userId !== confirmedUser) {
          invalidate(false);
          void loadRef.current();
          return;
        }
        let publicState = results[0].status === 'fulfilled' ? results[0].value : undefined;
        const configured = configService.get('capabilityFactory.url');
        if (typeof configured === 'string') {
          let expected = '';
          if (configured.trim()) {
            try {
              const url = new URL(configured.trim());
              url.search = '';
              url.hash = '';
              expected = url.toString().replace(/\/+$/, '');
            } catch {
              expected = 'invalid-source';
            }
          }
          if ((publicState?.sourceUrl ?? '') !== expected) publicState = undefined;
        }
        const oldPublic = live.current.userId === userId ? live.current.publicState : undefined;
        const oldById = new Map(oldPublic?.items.map((item) => [item.id, item.publishedRevision]));
        const newCount =
          oldPublic && publicState && oldPublic.sourceUrl === publicState.sourceUrl
            ? publicState.items.filter((item) => oldById.get(item.id) !== item.publishedRevision).length
            : 0;
        const failure = results.find((result) => result.status === 'rejected');
        setState((old) => ({
          ...old,
          userId,
          publicState,
          loading: false,
          personal:
            results[1].status === 'fulfilled' ? results[1].value.templates : old.userId === userId ? old.personal : [],
          favorites: results[2].status === 'fulfilled' ? results[2].value.favorites : [],
          error: failure?.status === 'rejected' ? promptErrorCode(failure.reason) : undefined,
          newCount: newCount || old.newCount,
        }));
        if ((force || (check && publicState?.refreshRecommended)) && publicState?.sourceUrl) {
          setState((old) => ({
            ...old,
            newCount: 0,
            publicState: old.publicState && { ...old.publicState, syncing: true },
          }));
          try {
            await httpRequest(
              'POST',
              '/api/prompt-templates/sync',
              {},
              { signal, silentStatuses: [409, 502, 503, 504] }
            );
          } catch (error) {
            if (force && epoch === generation.current && !signal.aborted) {
              setState((old) => ({ ...old, error: promptErrorCode(error) }));
            }
          }
          if (epoch === generation.current) {
            pending.current = null;
            await loadRef.current(false);
          }
        }
      } catch (error) {
        if (!signal.aborted && epoch === generation.current)
          setState((old) => ({ ...old, loading: false, error: promptErrorCode(error) }));
      }
    };
    const task = request().finally(() => {
      if (pending.current === task) pending.current = null;
    });
    pending.current = task;
    return task;
  }, []);
  loadRef.current = load;
  useEffect(() => {
    if (previousIdentity.current !== identityKey) {
      previousIdentity.current = identityKey;
      invalidate(false);
    }
  }, [identityKey, invalidate]);
  useEffect(() => {
    if (controller.current.signal.aborted) controller.current = new AbortController();
    const unsubscribe = configService.subscribe('capabilityFactory.url', () => invalidate(true));
    const saved = (): void => {
      invalidate(true);
      if (used.current) void loadRef.current(true);
    };
    sourceListeners.add(saved);
    const focus = (): void => {
      if (used.current && document.visibilityState !== 'hidden') void loadRef.current(true);
    };
    const changed = wsEmitter<{ user_id: string; scope: string; sourceUrl?: string }>('promptTemplates.changed').on(
      (event) => {
        if (!used.current || event.user_id !== live.current.userId) return;
        if (event.scope === 'public' && event.sourceUrl !== live.current.publicState?.sourceUrl) return;
        void loadRef.current(false);
      }
    );
    const reconnect = wsEmitter('realtime.reconnected').on(focus);
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', focus);
    return () => {
      unsubscribe();
      sourceListeners.delete(saved);
      changed();
      reconnect();
      window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', focus);
      generation.current++;
      controller.current.abort();
    };
  }, [invalidate]);
  const verifyUser = async (userId: string): Promise<boolean> => {
    try {
      const actual = await currentUser();
      if (actual === userId && actual === live.current.userId) return true;
      invalidate(false);
      void loadRef.current();
    } catch {
      /* Preserve the draft when identity cannot be verified. */
    }
    return false;
  };
  const mutate = async <T,>(method: string, path: string, body?: unknown): Promise<T> => {
    const userId = live.current.userId;
    const epoch = generation.current;
    if (!userId || !(await verifyUser(userId)) || epoch !== generation.current) throw new Error('PROMPT_USER_CHANGED');
    const result = await httpRequest<T>(method, path, body, {
      signal: controller.current.signal,
      silentStatuses: [409],
    });
    if (!(await verifyUser(userId)) || epoch !== generation.current) throw new Error('PROMPT_USER_CHANGED');
    await pending.current;
    await load(false);
    return result;
  };
  const choices = (tab: string): PromptChoice[] => {
    const source = state.publicState?.sourceUrl ?? undefined;
    const publicItems: PromptChoice[] = (state.publicState?.items ?? []).map((item) => ({
      ...item,
      key: `public:${source}:${item.id}`,
      kind: 'public',
      sourceUrl: source,
      revision: item.publishedRevision,
      favoriteId: state.favorites.find((favorite) => favorite.sourceUrl === source && favorite.templateId === item.id)
        ?.favoriteId,
    }));
    const personal: PromptChoice[] = state.personal.map((item) => ({
      ...item,
      key: `personal:${item.id}`,
      kind: 'personal',
      personal: item,
    }));
    if (tab === 'personal') return personal;
    if (tab === 'public') return publicItems;
    if (tab === 'favorites')
      return state.favorites.map((item) => ({
        ...(item.template ?? { name: item.lastKnownName, body: '', tags: [] }),
        id: item.templateId,
        key: `public:${item.sourceUrl}:${item.templateId}`,
        kind: 'public',
        sourceUrl: item.sourceUrl,
        revision: item.template?.publishedRevision ?? 0,
        favoriteId: item.favoriteId,
        unavailable: item.availability === 'available' ? undefined : item.availability,
      }));
    return [...publicItems, ...personal];
  };
  const value: PromptData = {
    ...state,
    load,
    choices,
    verifyUser,
    reload: async (template) => {
      const userId = live.current.userId;
      const epoch = generation.current;
      if (!userId || !(await verifyUser(userId)) || epoch !== generation.current)
        throw new Error('PROMPT_USER_CHANGED');
      const result = await httpRequest<{ template: PersonalPrompt }>(
        'GET',
        `/api/prompt-templates/personal/${template.id}`,
        undefined,
        { signal: controller.current.signal }
      );
      if (!(await verifyUser(userId)) || epoch !== generation.current) throw new Error('PROMPT_USER_CHANGED');
      return result.template;
    },
    usable: (choice) =>
      !choice.unavailable &&
      (choice.kind === 'personal'
        ? live.current.personal.some((item) => item.id === choice.id && item.revision === choice.revision)
        : choice.sourceUrl === live.current.publicState?.sourceUrl &&
          Boolean(live.current.publicState.items.some((item) => item.id === choice.id))),
    save: async (content, original, origin) => {
      const result = await mutate<{ template: PersonalPrompt }>(
        original ? 'PUT' : 'POST',
        `/api/prompt-templates/personal${original ? `/${original.id}` : ''}`,
        { ...content, ...(original ? { expectedRevision: original.revision } : origin ? { origin } : {}) }
      );
      return result.template;
    },
    remove: async (template) => {
      await mutate('DELETE', `/api/prompt-templates/personal/${template.id}`, { expectedRevision: template.revision });
    },
    favorite: async (choice) => {
      if (choice.favoriteId) await mutate('DELETE', `/api/prompt-templates/favorites/${choice.favoriteId}`);
      else {
        if (choice.sourceUrl !== live.current.publicState?.sourceUrl) throw new Error('PROMPT_SOURCE_CHANGED');
        await mutate('POST', '/api/prompt-templates/favorites', { templateId: choice.id });
      }
    },
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
