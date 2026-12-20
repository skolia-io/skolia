import type { QueryClient } from "@tanstack/svelte-query";
import { LEXICON_CONCURRENCY, type Lang, type LemmaId } from "@skolia/shared/api";
import type { Token } from "@skolia/shared/schema";
import { LemmaId as LemmaIdSchema } from "@skolia/shared/schemas";
import type { EntriesBody } from "@skolia/lexicon/app";
import { lexiconApi } from "@skolia/lexicon-ui/api";
import { lexiconQueries } from "@skolia/lexicon-ui/queries";
import { dictionaryRoutes } from "@skolia/lexicon-ui/routes";
import { configQuery } from "./queries.ts";

export { readingsNote } from "@skolia/lexicon-ui/readings";

/** The lexicon, which the API passes through at /api/lexicon, a few lookups at a time: the
 * deployment's number (/api/config), once the reader has it. */
export const lexicon = lexiconQueries(
  lexiconApi("/api/lexicon"),
  (client) => client.getQueryData(configQuery.queryKey)?.reader.lexiconConcurrency ?? LEXICON_CONCURRENCY.default,
);

export const { lexiconInfoQuery, entryQuery, prefetchEntry, formAudioQuery, promoteForm, searchQuery } = lexicon;

/** The dictionary's pages, under #/dictionary. */
export const dictionary = dictionaryRoutes("#/dictionary");

type Found = EntriesBody | null;

export function tokenLemma(token: Token): LemmaId | undefined {
  return LemmaIdSchema.safeParse(token.lemma_id).data;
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
