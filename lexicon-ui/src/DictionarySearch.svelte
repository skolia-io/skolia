<script lang="ts">
  import { createQuery, keepPreviousData, useQueryClient } from "@tanstack/svelte-query";
  import { LANGS, LANGUAGE_INFO, type Lang } from "@skolia/shared/api";
  import { langTag } from "@skolia/shared/lang";
  import { pinyinText } from "@skolia/shared/lexicon";
  import { UPOS_LABEL } from "@skolia/shared/ud";
  import { getLexicon } from "./context.ts";
  import { browserStorage } from "./storage.ts";
  import SearchField from "./SearchField.svelte";

  const LAST_LANG = "dictionary-lang";
  const SEARCH_DELAY_MS = 150;

  function remembered(): Lang {
    const stored = browserStorage()?.getItem(LAST_LANG);
    return LANGS.find((code) => code === stored) ?? LANGS[0];
  }

  /** A language's words that start with what's typed, folded, as links to their entries; Enter
   * opens the first. The language and query start from the location and are kept in it. */
  const { queries, routes } = getLexicon();
  const start = routes.parse(location.hash);
  const asked = start?.page === "dictionary" ? start : { lang: null, q: "" };
  let lang = $state<Lang>(asked.lang ?? remembered());
  let query = $state(asked.q);
  let searched = $state(asked.q.trim());

  $effect(() => {
    const typed = query.trim();
    const timer = setTimeout(() => (searched = typed), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    browserStorage()?.setItem(LAST_LANG, lang);
    const hash = routes.searchHref(lang, searched);
    if (location.hash !== hash) history.replaceState(history.state, "", hash);
  });

  const client = useQueryClient();
  const info = createQuery(() => queries.lexiconInfoQuery(lang));
  const version = $derived(info.isSuccess ? (info.data?.version ?? null) : undefined);
  const results = createQuery(() => ({ ...queries.searchQuery(client, lang, searched, version), placeholderData: keepPreviousData }));
  const shown = $derived(searched === "" ? [] : (results.data?.results ?? []));

  /** A link to the search, such as the nav's, starts it again from what the link says. */
  function onhashchange(): void {
    const next = routes.parse(location.hash);
    if (next?.page !== "dictionary") return;
    lang = next.lang ?? lang;
    query = next.q;
    searched = next.q.trim();
  }

  /** Only once the results are the query's own, not the last query's while it's typed. */
  function onkeydown(event: KeyboardEvent): void {
    const first = query.trim() === searched && !results.isPlaceholderData ? shown[0] : undefined;
    if (event.key === "Enter" && first) location.assign(routes.entryHref(first.lemmaId));
  }
</script>

<svelte:window onhashchange={onhashchange} />

<div class="bar">
  <select bind:value={lang} aria-label="Language">
    {#each LANGS as code (code)}
      <option value={code} lang={langTag(code)}>{LANGUAGE_INFO[code].flag} {LANGUAGE_INFO[code].endonym}</option>
    {/each}
  </select>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="field" onkeydown={onkeydown}>
    <SearchField bind:value={query} label="Search {LANGUAGE_INFO[lang].name} words" />
  </div>
</div>

{#if info.error}
  <p class="error">{info.error.message}</p>
{:else if results.error}
  <p class="error">{results.error.message}</p>
{:else if searched !== "" && results.isSuccess && shown.length === 0}
  <p class="muted">No words start with “{searched}”.</p>
{/if}

<ul class="results" class:stale={results.isPlaceholderData}>
  {#each shown as result (result.lemmaId)}
    <li>
      <a href={routes.entryHref(result.lemmaId)}>
        <span class="word" lang={langTag(lang)}>{result.canonical ?? result.lemma}</span>
        {#if result.pronunciation?.pinyin}
          <span class="said" lang="zh-Latn-pinyin">{pinyinText(result.pronunciation.pinyin)}</span>
        {/if}
        <span class="pos">{UPOS_LABEL[result.upos]}</span>
        {#if result.gloss}
          <span class="gloss">{result.gloss}</span>
        {/if}
      </a>
    </li>
  {/each}
</ul>

<style>
  .bar {
    display: flex;
    gap: 0.5rem;
    align-items: flex-start;
  }

  .field {
    flex: 1;
  }

  select {
    height: 2.5rem;
  }

  .results {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .results.stale {
    opacity: 0.6;
  }

  .results a {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.2rem 0.6rem;
    padding: 0.6rem 0.25rem;
    border-bottom: 1px solid var(--line);
    color: inherit;
    text-decoration: none;
  }

  .results a:hover,
  .results a:focus-visible {
    background: color-mix(in srgb, var(--accent) 6%, transparent);
  }

  .word {
    font-size: 1.1rem;
    font-weight: 600;
  }

  .said,
  .pos {
    color: var(--muted);
    font-size: 0.85rem;
  }

  .gloss {
    flex-basis: 100%;
    font-size: 0.95rem;
  }

  .muted {
    color: var(--muted);
  }

  .error {
    color: var(--error);
  }
</style>
