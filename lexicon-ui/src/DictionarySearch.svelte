<script lang="ts">
  import { getLexicon } from "./context.ts";
  import LanguagePicker from "@skolia/controls/LanguagePicker.svelte";
  import WordSearch from "./WordSearch.svelte";

  /** The languages to pick from, or a picked one's search. A new language is a new location, and
   * the page that holds this starts it again. */
  const { routes } = getLexicon();
  const start = routes.parse(location.hash);
  const asked = start?.page === "dictionary" ? start : { lang: null, q: "" };
</script>

{#if asked.lang === null}
  <LanguagePicker href={(code) => routes.searchHref(code, "")} />
{:else}
  <WordSearch lang={asked.lang} q={asked.q} />
{/if}
