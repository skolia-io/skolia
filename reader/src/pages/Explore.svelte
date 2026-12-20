<script lang="ts">
  import { langTag } from "@skolia/shared/lang";
  import { createInfiniteQuery, createQuery, keepPreviousData } from "@tanstack/svelte-query";
  import type { DocumentKey, DocumentSummary, Lang, User } from "@skolia/shared/api";
  import type { Cursor } from "@skolia/shared/page";
  import { LANGS, LANGUAGE_INFO } from "@skolia/shared/api";
  import { listDocuments, type DocumentQuery } from "../lib/api.ts";
  import { hashQuery, readExplore, replaceQuery, writeExplore, type ExploreFilters } from "../lib/filters.ts";
  import { tagsQuery } from "../lib/queries.ts";
  import TagFilter from "../components/TagFilter.svelte";
  import DocumentList from "../components/DocumentList.svelte";
  import ExploreReadingMenu from "../components/ExploreReadingMenu.svelte";
  import Page from "../components/Page.svelte";
  import SearchField from "@skolia/lexicon-ui/SearchField.svelte";
  import LanguagePicker from "@skolia/lexicon-ui/LanguagePicker.svelte";

  let { user }: { user: User | null | undefined } = $props();

  /** How long typing in the search waits before it asks for the list again. */
  const SEARCH_DELAY_MS = 250;

  const start = readExplore(hashQuery(location.hash));
  let query = $state(start.title);
  let title = $state(start.title);
  /** None until one is picked: the page then lists the languages, not texts. */
  let lang = $state<Lang | null>(start.lang);
  let importer = $state<"all" | "mine">(start.mine ? "mine" : "all");
  /** The tags kept, as kind:value: any of one kind, all of the kinds. */
  let tagged = $state<readonly string[]>(start.tags);

  const filters = $derived<ExploreFilters>({ title, lang, mine: importer === "mine", tags: tagged });

  $effect(() => replaceQuery("#/", writeExplore(filters)));

  /** Takes up a link to Explore with other filters, such as the nav's, which has none. */
  function follow(): void {
    if (!["", "#", "#/"].includes(location.hash.split("?")[0] ?? "")) return;
    const next = readExplore(hashQuery(location.hash));
    if (writeExplore(next) === writeExplore(filters)) return;
    query = title = next.title;
    lang = next.lang;
    importer = next.mine ? "mine" : "all";
    tagged = next.tags;
  }

  const request = $derived<DocumentQuery>({ lang: lang ?? undefined, title, mine: importer === "mine", tags: [...tagged] });
  const filtered = $derived(request.title.trim() !== "" || request.tags.length > 0);

  // Without them there's no tag filter, but the list still works
  const tags = createQuery(() => tagsQuery);

  /** A new query's list shows the last one's until it comes. */
  const listing = createInfiniteQuery(() => ({
    queryKey: ["documents", request] as const,
    queryFn: ({ queryKey: [, asked], pageParam }) => listDocuments(asked, pageParam),
    initialPageParam: undefined as Cursor<DocumentKey> | undefined,
    getNextPageParam: (page) => page.next ?? undefined,
    placeholderData: keepPreviousData,
    enabled: lang !== null,
  }));

  $effect(() => {
    if (user === null && importer === "mine") importer = "all";
  });

  $effect(() => {
    const typed = query;
    const timer = setTimeout(() => (title = typed), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  });
</script>

<svelte:window onhashchange={follow} />

{#snippet readingAction(doc: DocumentSummary)}
  <ExploreReadingMenu id={doc.id} title={doc.title} />
{/snippet}

<Page title="Explore" wide>
  {#if lang === null}
    <LanguagePicker href={(code) => `#/${writeExplore({ title: "", lang: code, mine: false, tags: [] })}`} />
  {:else}
    <SearchField bind:value={query} label="Search titles" />

    {#if listing.error}
      <p class="error">{listing.error.message}</p>
    {:else}
      <DocumentList
        documents={listing.data?.pages.flatMap((page) => page.items)}
        hasMore={listing.hasNextPage}
        loadingMore={listing.isFetchingNextPage || listing.isPlaceholderData}
        onmore={() => void listing.fetchNextPage()}
        aside={user ? readingAction : undefined}
        compactAside
      >
        {#snippet controls()}
          <select bind:value={lang} aria-label="Language">
            {#each LANGS as code (code)}
              <option value={code} lang={langTag(code)}>{LANGUAGE_INFO[code].flag} {LANGUAGE_INFO[code].endonym}</option>
            {/each}
          </select>
          <select class={{ active: importer !== "all" }} bind:value={importer} aria-label="Imported by">
            <option value="all">Anyone</option>
            {#if user}
              <option value="mine">You</option>
            {/if}
          </select>
          <TagFilter available={tags.data ?? []} error={tags.error?.message ?? null} bind:selected={tagged} />
        {/snippet}
        {#snippet empty()}
          {#if filtered}
            No texts match.
          {:else if importer === "mine"}
            You haven't imported anything yet. <a href="#/upload">Upload a text</a>.
          {:else}
            Nothing imported yet.
          {/if}
        {/snippet}
      </DocumentList>
    {/if}
  {/if}
</Page>

<style>
  .error {
    color: var(--error);
  }
</style>
