<script lang="ts">
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { LEXICON_CONCURRENCY } from "@skolia/shared/api";
  import { lexiconApi } from "@skolia/lexicon-ui/api";
  import { setLexicon } from "@skolia/lexicon-ui/context";
  import { lexiconQueries } from "@skolia/lexicon-ui/queries";
  import { dictionaryRoutes, type DictionaryRoute } from "@skolia/lexicon-ui/routes";
  import DictionaryEntry from "@skolia/lexicon-ui/DictionaryEntry.svelte";
  import DictionarySearch from "@skolia/lexicon-ui/DictionarySearch.svelte";

  /** The lexicon's own app: its search and its entries, under # where its page is, with the
   * API beside the page (/ on the lexicon's hostname, /api/lexicon/ through a preview's skolia). */
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  const routes = dictionaryRoutes("#");
  setLexicon({
    queries: lexiconQueries(lexiconApi(location.pathname.replace(/\/[^/]*$/, "")), () => LEXICON_CONCURRENCY.default),
    routes,
  });

  let hash = $state(location.hash);
  const route: DictionaryRoute = $derived(routes.parse(hash) ?? { page: "dictionary", lang: null, q: "" });
</script>

<svelte:window onhashchange={() => (hash = location.hash)} />

<QueryClientProvider client={client}>
  <header>
    <a class="brand" href="#/">skolia <span>lexicon</span></a>
    <a class="api" href="./v1/docs">API</a>
  </header>
  <main>
    {#if route.page === "entry"}
      {#key route.id}
        <DictionaryEntry id={route.id} />
      {/key}
    {:else}
      {#key route.lang}
        <DictionarySearch />
      {/key}
    {/if}
  </main>
</QueryClientProvider>

<style>
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: var(--nav-height);
    padding: 0 var(--gutter);
    border-bottom: 1px solid var(--line);
  }

  .brand {
    font-family: var(--reading);
    font-size: 1.2rem;
    font-weight: 600;
    color: var(--text);
    text-decoration: none;
  }

  .brand span {
    color: var(--muted);
    font-weight: 400;
  }

  .api {
    color: var(--muted);
    font-size: 0.9rem;
    text-decoration: none;
  }

  main {
    width: 100%;
    max-width: 48rem;
    margin: 0 auto;
    padding: var(--gutter);
  }
</style>
