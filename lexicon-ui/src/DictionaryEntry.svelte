<script lang="ts">
  import { createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { langOf, type LemmaId } from "@skolia/shared/api";
  import type { Recording, Relation } from "@skolia/shared/schema";
  import { LANGUAGES, langTag } from "@skolia/shared/lang";
  import { mainPronunciations, written } from "@skolia/shared/lexicon";
  import { formTables } from "@skolia/shared/paradigm";
  import { UPOS_LABEL, featureWords } from "@skolia/shared/ud";
  import * as schemas from "@skolia/shared/schemas";
  import { getLexicon } from "./context.ts";
  import EntryDetails from "./EntryDetails.svelte";
  import Pronunciations from "./Pronunciations.svelte";

  /** An entry in full, as the dictionary shows it, with its sources. */
  let { id }: { id: LemmaId } = $props();

  const { queries, routes } = getLexicon();

  const lang = $derived(langOf(id));
  const language = $derived(LANGUAGES[lang]);
  const client = useQueryClient();
  const info = createQuery(() => queries.lexiconInfoQuery(lang));
  const version = $derived(info.isSuccess ? (info.data?.version ?? null) : undefined);
  const found = createQuery(() => queries.entryQuery(client, id, version));
  const entry = $derived(found.data?.entries[0]);
  const tables = $derived(
    entry
      ? formTables(
          (set) => found.data?.featureSets[lang]?.[set],
          entry,
          { text: entry.lemma, feats: entry.grammar },
          language.paradigm,
          language.mergeLabels,
        )
      : [],
  );
  const formsOpen = $state<Record<string, boolean>>({});
  let allSenses = $state(false);

  function relationHref(relation: Relation): string | null {
    const target = schemas.LemmaId.safeParse(relation.lemma_id);
    return target.success ? routes.entryHref(target.data) : null;
  }

  let playing: HTMLAudioElement | null = null;
  function play(recording: Recording): void {
    playing?.pause();
    playing = new Audio(recording.mp3_url);
    void playing.play();
  }
</script>

<a class="back" href={routes.searchHref(lang, "")}>← Dictionary</a>
{#if info.error}
  <p class="error">{info.error.message}</p>
{:else if found.isPending}
  <p class="muted" role="status">Loading…</p>
{:else if found.error}
  <p class="error">{found.error.message}</p>
{:else if !entry}
  <p class="muted">The dictionary has no such word.</p>
{:else}
  <article>
    <h2>
      <span lang={langTag(lang)}>{written(entry)}</span>
      {#each entry.recordings.slice(0, 1) as r (r.audio)}
        <button type="button" class="speaker" aria-label="Play {entry.lemma}" onclick={() => play(r)}>🔊</button>
      {/each}
    </h2>
    {#if entry.pronunciations.length > 0}
      <Pronunciations said={mainPronunciations(entry.pronunciations)} />
    {/if}
    <p class="grammar">{[UPOS_LABEL[entry.upos], ...featureWords(entry.grammar)].join(" · ")}</p>
    <EntryDetails
      lang={lang}
      senses={entry.senses.map((sense) => ({ sense, fits: true }))}
      relations={entry.relations}
      tables={tables}
      formsOpen={formsOpen}
      allSenses={allSenses}
      ontoggleSenses={() => (allSenses = !allSenses)}
      shownSenses={8}
      relationHref={relationHref}
    >
      {#snippet empty()}
        <p class="muted">No dictionary meaning yet.</p>
      {/snippet}
    </EntryDetails>
    <ul class="sources">
      {#each entry.attribution as source, i (i)}
        <li>
          {source.provides[0]?.toUpperCase()}{source.provides.slice(1)} from <a href={source.url}>{source.title}</a> by
          {source.author}, {source.license}
        </li>
      {/each}
      <li>This entry: <a href={entry.license.url} rel="license">{entry.license.type}</a></li>
    </ul>
  </article>
{/if}

<style>
  .back {
    display: inline-block;
    margin-bottom: 0.75rem;
    color: var(--muted);
    text-decoration: none;
    font-size: 0.9rem;
  }

  h2 {
    margin: 0 0 0.25rem;
    font-size: 1.8rem;
  }

  .speaker {
    border: none;
    background: none;
    cursor: pointer;
    font-size: 1rem;
  }

  .grammar {
    color: var(--muted);
    font-size: 0.9rem;
    margin: 0.25rem 0 0.5rem;
  }

  .sources {
    margin-top: 1.5rem;
    padding: 0;
    list-style: none;
    color: var(--muted);
    font-size: 0.8rem;
  }

  .sources a {
    color: inherit;
  }

  .muted {
    color: var(--muted);
  }

  .error {
    color: var(--error);
  }
</style>
