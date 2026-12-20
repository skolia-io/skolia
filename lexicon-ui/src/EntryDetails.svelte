<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Lang } from "@skolia/shared/api";
  import type { Relation } from "@skolia/shared/schema";
  import { langTag } from "@skolia/shared/lang";
  import { relationLabel, type RankedSense } from "@skolia/shared/lexicon";
  import type { Table } from "@skolia/shared/paradigm";
  import Button from "@skolia/controls/Button.svelte";
  import ParadigmTable from "./ParadigmTable.svelte";

  /** A way the word is used: its head, then a pattern whose case labels are marked; here,
   * the way the sentence it's read in uses it. */
  type Use = {
    readonly head: string;
    readonly pattern: readonly { readonly text: string; readonly label: boolean }[];
    readonly tags: readonly string[];
    readonly here: boolean;
  };

  /** An entry's meanings, relations, uses and tables, as the word sheet and the dictionary
   * show them. relationHref: where a relation links, when it does. */
  let {
    lang,
    senses,
    relations,
    uses = [],
    idioms = [],
    tables,
    formsOpen,
    allSenses,
    ontoggleSenses,
    allUses = false,
    ontoggleUses = () => {},
    relationHref = () => null,
    shownSenses = 3,
    empty,
  }: {
    lang: Lang;
    senses: readonly RankedSense[];
    relations: readonly Relation[];
    uses?: readonly Use[];
    idioms?: readonly Use[];
    tables: readonly Table[];
    /** Which tables are open, by title. */
    formsOpen: Record<string, boolean>;
    allSenses: boolean;
    ontoggleSenses: () => void;
    allUses?: boolean;
    ontoggleUses?: () => void;
    relationHref?: (relation: Relation) => string | null;
    shownSenses?: number;
    /** In place of the meanings, when there are none. */
    empty?: Snippet;
  } = $props();

  const SHOWN_USES = 5;
</script>

{#if senses.length > 0}
  <ol class="senses">
    {#each allSenses ? senses : senses.slice(0, shownSenses) as { sense, fits }, i (i)}
      <li class={{ other: !fits }}>
        {#if sense.canonical}<span class="sense-word" lang={langTag(lang)}>{sense.canonical}</span>{/if}
        {sense.gloss}
        {#if sense.tags.length > 0}
          <span class="tags">{sense.tags.join(", ")}</span>
        {/if}
        {#each sense.examples ?? [] as example, j (j)}
          <div class="example">
            <span lang={langTag(lang)}>{example.text}</span>
            {#if example.translation}
              <span class="muted"> — {example.translation}</span>
            {/if}
          </div>
        {/each}
      </li>
    {/each}
  </ol>
  {#if senses.length > shownSenses}
    <Button variant="link" onclick={ontoggleSenses}>
      {allSenses ? "Fewer meanings" : `All ${senses.length} meanings`}
    </Button>
  {/if}
{:else}
  {@render empty?.()}
{/if}

{#if relations.length > 0}
  <ul class="relations">
    {#each relations as relation (relation.kind + relation.lemma)}
      {@const href = relationHref(relation)}
      <li>
        {relationLabel(relation)}
        {#if href}
          <a href={href} lang={langTag(lang)}>{relation.lemma}</a>
        {:else}
          <span lang={langTag(lang)}>{relation.lemma}</span>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

{#snippet frameList(frames: readonly Use[])}
  <ul lang={langTag(lang)}>
    {#each frames as frame, i (i)}
      <li class={{ here: frame.here }}>
        {#if frame.here}
          <span class="here-label" lang="en">in this sentence</span>
        {/if}
        <span class="frame-head">{frame.head}</span>
        {#each frame.pattern as part, j (j)}
          {#if part.label}
            <span class="case-label">{part.text}</span>
          {:else}
            {part.text}
          {/if}
        {/each}
        {#if frame.tags.length > 0}
          <span class="tags">{frame.tags.join(", ")}</span>
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

{#if uses.length > 0}
  <div class="frames">
    <h3>Used with</h3>
    {@render frameList(allUses ? uses : uses.slice(0, SHOWN_USES))}
    {#if uses.length > SHOWN_USES}
      <Button variant="link" onclick={ontoggleUses}>
        {allUses ? "Fewer" : `All ${uses.length} uses`}
      </Button>
    {/if}
  </div>
{/if}

{#if idioms.length > 0}
  <details class="frames">
    <summary>Idioms ({idioms.length})</summary>
    {@render frameList(idioms)}
    <p class="muted small">Fixed words are shown in their dictionary form.</p>
  </details>
{/if}

{#each tables as table (table.title)}
  <ParadigmTable
    lang={lang}
    table={table}
    bind:open={() => formsOpen[table.title] ?? false, (open) => (formsOpen[table.title] = open ?? false)}
  />
{/each}

<style>
  .muted {
    color: var(--muted);
  }

  .small {
    font-size: 0.8rem;
  }

  .senses {
    padding-left: 1.4rem;
    margin: 0.6rem 0;
  }

  .senses li {
    margin-bottom: 0.4rem;
  }

  .senses li.other {
    color: var(--muted);
  }

  .tags {
    font-size: 0.75rem;
    color: var(--muted);
    margin-left: 0.3rem;
  }

  .sense-word {
    color: var(--muted);
    margin-right: 0.3rem;
  }

  .example {
    font-size: 0.9rem;
    font-style: italic;
    margin-top: 0.15rem;
  }

  .relations {
    padding-left: 1.2rem;
    font-size: 0.95rem;
  }

  .frames h3,
  .frames summary {
    font-size: 0.8rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
    margin: 1rem 0 0.3rem;
    cursor: default;
  }

  .frames summary {
    cursor: pointer;
  }

  .frames ul {
    list-style: none;
    padding: 0;
    margin: 0.2rem 0;
  }

  .frames li {
    padding: 0.15rem 0;
    line-height: 1.5;
  }

  .frames li.here {
    border-left: 3px solid var(--trigger);
    padding-left: 0.5rem;
    background: color-mix(in srgb, var(--trigger) 10%, transparent);
    border-radius: 0 6px 6px 0;
  }

  .here-label {
    display: block;
    font-size: 0.7rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--trigger);
  }

  .frame-head {
    font-weight: 600;
  }

  .case-label {
    font-size: 0.75rem;
    color: var(--accent);
    margin-left: 0.15rem;
  }
</style>
