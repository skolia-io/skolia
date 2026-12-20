// The lexicon's lookups as TanStack Query options, on an API (api.ts). A version's rows don't
// change, so what's looked up in one is kept; without a version, it's checked hourly.
import { queryOptions, type QueryClient } from "@tanstack/svelte-query";
import { langOf, type Lang, type LemmaId } from "@skolia/shared/api";
import type { Token } from "@skolia/shared/schema";
import { LexiconVersionChanged, type LexiconApi } from "./api.ts";

const VERSION_CHECK_INTERVAL = 60 * 60 * 1000;

type Job = { readonly key: string; readonly run: () => Promise<void> };

/** Lookups from the lexicon, a few at a time, by their query keys: entries and forms. */
class LookupQueue {
  private pending: Job[] = [];
  private active = 0;
  private readonly concurrency: () => number;

  constructor(concurrency: () => number) {
    this.concurrency = concurrency;
  }

  run<T>(queryKey: readonly unknown[], lookup: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.pending.push({ key: JSON.stringify(queryKey), run: () => lookup().then(resolve, reject) });
      this.drain();
    });
  }

  promote(queryKey: readonly unknown[]): void {
    const key = JSON.stringify(queryKey);
    const index = this.pending.findIndex((job) => job.key === key);
    const job = this.pending[index];
    if (index > 0 && job) {
      this.pending.splice(index, 1);
      this.pending.unshift(job);
    }
  }

  private drain(): void {
    while (this.active < this.concurrency()) {
      const job = this.pending.shift();
      if (job === undefined) return;
      this.active++;
      void job.run().finally(() => {
        this.active--;
        this.drain();
      });
    }
  }
}

export type LexiconQueries = ReturnType<typeof lexiconQueries>;

/** concurrency: how many entries and forms are looked up at once, for a query client. */
export function lexiconQueries(api: LexiconApi, concurrency: (client: QueryClient) => number) {
  const queues = new WeakMap<QueryClient, LookupQueue>();

  function queueOf(client: QueryClient): LookupQueue {
    const existing = queues.get(client);
    if (existing !== undefined) return existing;
    const queue = new LookupQueue(() => concurrency(client));
    queues.set(client, queue);
    return queue;
  }

  function lexiconInfoQuery(lang: Lang | undefined) {
    return queryOptions({
      queryKey: ["lexicon", "info", lang] as const,
      queryFn: () => (lang === undefined ? null : api.info(lang)),
      enabled: lang !== undefined,
      gcTime: VERSION_CHECK_INTERVAL,
      staleTime: VERSION_CHECK_INTERVAL,
      refetchInterval: VERSION_CHECK_INTERVAL,
    });
  }

  function versionError(client: QueryClient, lang: Lang, error: unknown): never {
    if (error instanceof LexiconVersionChanged) void client.invalidateQueries({ queryKey: lexiconInfoQuery(lang).queryKey });
    throw error;
  }

  const entryKey = (id: LemmaId, version: string | null | undefined) => ["lexicon", "entry", id, version ?? null] as const;

  function entryQuery(client: QueryClient, id: LemmaId, version: string | null | undefined) {
    const queryKey = entryKey(id, version);
    return queryOptions({
      queryKey,
      queryFn: () =>
        queueOf(client)
          .run(queryKey, () => api.entry(id, version ?? null))
          .catch((error: unknown) => versionError(client, langOf(id), error)),
      enabled: version !== undefined,
      staleTime: version == null ? VERSION_CHECK_INTERVAL : Infinity,
      gcTime: Infinity,
    });
  }

  function prefetchEntry(client: QueryClient, id: LemmaId, version: string | null, priority = false): void {
    void client.prefetchQuery(entryQuery(client, id, version));
    if (priority) queueOf(client).promote(entryKey(id, version));
  }

  function formAudioQuery(client: QueryClient, lang: Lang, token: Token, version: string | null | undefined, enabled: boolean) {
    const queryKey = ["lexicon", "form", lang, version ?? null, token.text, token.upos] as const;
    return queryOptions({
      queryKey,
      queryFn: () =>
        queueOf(client)
          .run(queryKey, () => api.formAudio(lang, token.text, token.upos, version ?? null))
          .catch((error: unknown) => versionError(client, lang, error)),
      enabled: enabled && version !== undefined,
      staleTime: version == null ? VERSION_CHECK_INTERVAL : Infinity,
      gcTime: Infinity,
    });
  }

  /** Moves the token's form lookup, if it's waiting, to the front of the queue. */
  function promoteForm(client: QueryClient, lang: Lang, token: Token, version: string | null): void {
    queueOf(client).promote(formAudioQuery(client, lang, token, version, true).queryKey);
  }

  function searchQuery(client: QueryClient, lang: Lang, q: string, version: string | null | undefined) {
    return queryOptions({
      queryKey: ["lexicon", "search", lang, version ?? null, q] as const,
      queryFn: () => api.search(lang, q, version ?? null).catch((error: unknown) => versionError(client, lang, error)),
      enabled: version !== undefined && q.trim() !== "",
      staleTime: version == null ? VERSION_CHECK_INTERVAL : Infinity,
    });
  }

  return { lexiconInfoQuery, entryQuery, prefetchEntry, formAudioQuery, promoteForm, searchQuery };
}
