<script lang="ts">
  import { createQueries, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import type { Lang } from "@skolia/shared/api";
  import type { Token } from "@skolia/shared/schema";
  import { entryQuery, formAudioQuery, formNeeded, tokenLemma } from "../../lib/lexicon.ts";

  /** A word's text with its reading over each character, once the lookups prefetchReadings
   * starts have come (this only watches them), or the text alone while there's none. tag is
   * the reading's language (Language.rubyTag). */
  let { token, lang, version, tag }: { token: Token; lang: Lang; version: string | null; tag: string } = $props();

  const client = useQueryClient();
  const id = $derived(tokenLemma(token));
  const entry = createQueries(() => ({
    queries: (id === undefined ? [] : [id]).map((id) => ({ ...entryQuery(client, id, version), enabled: false })),
  }));
  const form = createQuery(() => formAudioQuery(client, lang, token, version, false));

  const readings = $derived.by(() => {
    const lookup = entry[0];
    if (lookup?.isPending) return null;
    if (!formNeeded(token, lookup?.data)) return lookup?.data?.entries[0]?.readings ?? null;
    return form.data?.readings ?? null;
  });
</script>

{#if readings}{#each readings.parts as part, i (i)}{#if part.pinyin}<ruby
        >{part.text}<rt lang={tag} class:noted={readings.source === "characters"}>{part.pinyin}</rt></ruby
      >{:else}{part.text}{/if}{/each}{:else}{token.text}{/if}

<style>
  rt {
    font-family: var(--ui);
    font-size: 0.5em;
    letter-spacing: -0.03em;
    color: var(--muted);
    user-select: none;
  }

  rt.noted {
    font-style: italic;
  }
</style>
