<script lang="ts">
  import { LANGS, LANGUAGE_INFO, type Lang } from "@skolia/shared/api";
  import { langTag } from "@skolia/shared/lang";

  let { href }: { href: (lang: Lang) => string } = $props();
</script>

<ul class="languages">
  {#each LANGS as code (code)}
    <li>
      <a href={href(code)}>
        <span class="flag" aria-hidden="true">{LANGUAGE_INFO[code].flag}</span>
        <span lang={langTag(code)}>{LANGUAGE_INFO[code].endonym}</span>
        {#if LANGUAGE_INFO[code].name !== LANGUAGE_INFO[code].endonym}
          <span class="name">{LANGUAGE_INFO[code].name}</span>
        {/if}
      </a>
    </li>
  {/each}
</ul>

<style>
  .languages {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
    gap: 0.75rem;
  }

  .languages a {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    padding: 0.9rem 1rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    color: inherit;
    text-decoration: none;
    font-size: 1.1rem;
  }

  .languages a:hover {
    border-color: var(--accent);
  }

  .name {
    color: var(--muted);
    font-size: 0.85rem;
  }
</style>
