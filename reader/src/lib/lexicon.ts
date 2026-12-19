import { queryOptions, type QueryClient } from "@tanstack/svelte-query";
import { LEXICON_CONCURRENCY, langOf, type Lang, type LemmaId } from "@skolia/shared/api";
import type { Token } from "@skolia/shared/schema";
import { LemmaId as LemmaIdSchema } from "@skolia/shared/schemas";
import { getEntry, getFormAudio, getLexiconInfo, LexiconVersionChanged, searchLexicon } from "./api.ts";
import { configQuery } from "./queries.ts";
import type { ReadingSource } from "@skolia/lexicon/app";

const VERSION_CHECK_INTERVAL = 60 * 60 * 1000;

type Found = Awaited<ReturnType<typeof getEntry>>;

export function tokenLemma(token: Token): LemmaId | undefined {
  return LemmaIdSchema.safeParse(token.lemma_id).data;
}

type Job = { readonly key: string; readonly run: () => Promise<void> };

/** Lookups from the lexicon, a few at a time, by their query keys: entries and forms. */
class LookupQueue {
  private pending: Job[] = [];
  private active = 0;
  /** How many run at once: the deployment's (/api/config), once the reader has it. */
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

const queues = new WeakMap<QueryClient, LookupQueue>();

function queueOf(client: QueryClient): LookupQueue {
  const existing = queues.get(client);
  if (existing !== undefined) return existing;
  const queue = new LookupQueue(() => client.getQueryData(configQuery.queryKey)?.reader.lexiconConcurrency ?? LEXICON_CONCURRENCY.default);
  queues.set(client, queue);
  return queue;
}

function versionError(client: QueryClient, lang: Lang, error: unknown): never {
  if (error instanceof LexiconVersionChanged) void client.invalidateQueries({ queryKey: lexiconInfoQuery(lang).queryKey });
  throw error;
}

const entryKey = (id: LemmaId, version: string | null | undefined) => ["lexicon", "entry", id, version ?? null] as const;

export function entryQuery(client: QueryClient, id: LemmaId, version: string | null | undefined) {
  const queryKey = entryKey(id, version);
  return queryOptions({
    queryKey,
    queryFn: () =>
      queueOf(client)
        .run(queryKey, () => getEntry(id, version ?? null))
        .catch((error: unknown) => versionError(client, langOf(id), error)),
    enabled: version !== undefined,
    staleTime: version == null ? VERSION_CHECK_INTERVAL : Infinity,
    gcTime: Infinity,
  });
}

export function prefetchEntry(client: QueryClient, id: LemmaId, version: string | null, priority = false): void {
  void client.prefetchQuery(entryQuery(client, id, version));
  if (priority) queueOf(client).promote(entryKey(id, version));
}

export function formAudioQuery(client: QueryClient, lang: Lang, token: Token, version: string | null | undefined, enabled: boolean) {
  const queryKey = ["lexicon", "form", lang, version ?? null, token.text, token.upos] as const;
  return queryOptions({
    queryKey,
    queryFn: () =>
      queueOf(client)
        .run(queryKey, () => getFormAudio(lang, token.text, token.upos, version ?? null))
        .catch((error: unknown) => versionError(client, lang, error)),
    enabled: enabled && version !== undefined,
    staleTime: version == null ? VERSION_CHECK_INTERVAL : Infinity,
    gcTime: Infinity,
  });
}

/** Moves the token's form lookup, if it's waiting, to the front of the queue. */
export function promoteForm(client: QueryClient, lang: Lang, token: Token, version: string | null): void {
  queueOf(client).promote(formAudioQuery(client, lang, token, version, true).queryKey);
}

/** Cześć at the start of a sentence is still the lemma cześć */
export function sameWord(a: string, b: string): boolean {
  return a.toLocaleLowerCase() === b.toLocaleLowerCase();
}

/** Whether the token's pronunciation comes from a lookup of its form (formAudioQuery)
 * rather than from its entry, found: it has no entry, or it's another form of the lemma. */
export function formNeeded(token: Token, found: Found | undefined): boolean {
  const lemma = found?.entries[0]?.lemma;
  return lemma === undefined || !sameWord(lemma, token.text);
}

/** Prefetches what the token's readings come from: its entry, then its form's lookup if
 * formNeeded. */
export async function prefetchReadings(client: QueryClient, lang: Lang, token: Token, version: string | null): Promise<void> {
  const id = tokenLemma(token);
  const found = id === undefined ? undefined : await client.fetchQuery(entryQuery(client, id, version)).catch(() => undefined);
  if (formNeeded(token, found)) await client.prefetchQuery(formAudioQuery(client, lang, token, version, true));
}

export function searchQuery(client: QueryClient, lang: Lang, q: string, version: string | null | undefined) {
  return queryOptions({
    queryKey: ["lexicon", "search", lang, version ?? null, q] as const,
    queryFn: () => searchLexicon(lang, q, version ?? null).catch((error: unknown) => versionError(client, lang, error)),
    enabled: version !== undefined && q.trim() !== "",
    staleTime: version == null ? VERSION_CHECK_INTERVAL : Infinity,
  });
}

export function lexiconInfoQuery(lang: Lang | undefined) {
  return queryOptions({
    queryKey: ["lexicon", "info", lang] as const,
    queryFn: () => (lang === undefined ? null : getLexiconInfo(lang)),
    enabled: lang !== undefined,
    gcTime: VERSION_CHECK_INTERVAL,
    staleTime: VERSION_CHECK_INTERVAL,
    refetchInterval: VERSION_CHECK_INTERVAL,
  });
}

/** What to tell a reader of where a word's readings come from: nothing for the
 * dictionary's own; for its characters', that they're each one's usual reading. */
export function readingsNote(source: ReadingSource): string | null {
  switch (source) {
    case "word":
      return null;
    case "characters":
      return "Each character's usual reading; this word isn't in the dictionary";
    default: {
      const unknown: never = source;
      return unknown;
    }
  }
}
