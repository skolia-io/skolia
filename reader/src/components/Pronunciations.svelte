<script lang="ts">
  import { langTag } from "@skolia/shared/lang";
  import type { Lang } from "@skolia/shared/api";
  import type { Pronunciation } from "@skolia/shared/schema";
  import { pinyinText } from "@skolia/shared/lexicon";

  /** A word's IPA, each under its accents, after its pinyin if it has some. lemma: the dictionary form's, when the word has none of its own. */
  let {
    said,
    lemma,
  }: {
    said: readonly Pronunciation[];
    lemma?: { text: string; lang: Lang; said: readonly Pronunciation[] } | undefined;
  } = $props();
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

  .accent {
    color: var(--muted);
    font-size: 0.8em;
  }

  .lemma {
    display: contents;
    color: var(--muted);
  }
</style>
