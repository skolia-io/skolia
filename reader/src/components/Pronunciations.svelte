<script lang="ts">
  import { langTag } from "@skolia/shared/lang";
  import type { Lang } from "@skolia/shared/api";
  import type { Pronunciation } from "@skolia/shared/schema";
  import { pinyinText } from "@skolia/shared/lexicon";
  import type { Readings } from "@skolia/lexicon/app";
  import { readingsNote } from "../lib/lexicon.ts";

  /** A word's IPA, each under its accents, after its pinyin if it has some. readings: its
   * readings by character, shown when they aren't the dictionary's own. lemma: the dictionary
   * form's, when the word has none of its own. */
  let {
    said,
    readings = null,
    lemma,
  }: {
    said: readonly Pronunciation[];
    readings?: Readings | null;
    lemma?: { text: string; lang: Lang; said: readonly Pronunciation[] } | undefined;
  } = $props();

  const note = $derived(readings === null ? null : readingsNote(readings.source));
</script>

{#snippet reading(p: Pronunciation)}
  <span class="said"
    >{#if p.accents}
      <span class="accent">{p.accents.join(", ")}</span>
    {/if}{#if p.pinyin}
      <span lang="zh-Latn-pinyin">{pinyinText(p.pinyin)}</span>
      <span class="ipa">{p.ipa}</span>
    {:else}{p.ipa}{/if}</span
  >
{/snippet}

<p>
  {#each said as p, i (i)}
    {@render reading(p)}
  {/each}
  {#if readings && note !== null}
    <span class="said noted" title={note}
      ><span lang="zh-Latn-pinyin">{readings.parts.flatMap((part) => part.pinyin ?? []).join(" ")}</span><span class="visually-hidden">
        ({note})</span
      ></span
    >
  {/if}
  {#if lemma && lemma.said.length > 0}
    <span class="lemma"
      ><span lang={langTag(lemma.lang)}>{lemma.text}</span>
      {#each lemma.said as p, i (i)}
        {@render reading(p)}
      {/each}</span
    >
  {/if}
</p>

<style>
  p {
    margin: 0.2rem 0;
    display: flex;
    flex-wrap: wrap;
    column-gap: 0.75rem;
  }

  .said {
    white-space: nowrap;
  }

  /* After pinyin, which is what a learner reads */
  .ipa {
    color: var(--muted);
    font-size: 0.85em;
  }

  .noted {
    color: var(--muted);
    font-style: italic;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .accent {
    color: var(--muted);
    font-size: 0.8em;
  }

  .lemma {
    display: contents;
    color: var(--muted);
  }
</style>
