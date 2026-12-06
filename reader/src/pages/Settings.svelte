<script lang="ts">
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import {
    DEFAULT_NEW_LEMMAS_PER_DAY,
    LANGS,
    LANGUAGE_INFO,
    MAX_NEW_PER_DAY,
    MAX_TEXT_SCALE,
    MIN_TEXT_SCALE,
    type Lang,
    type Settings,
    type User,
  } from "@skolia/shared/api";
  import { saveSettings } from "../lib/api.ts";
  import { settingsQuery } from "../lib/queries.ts";
  import { display, setDevice, type Display } from "../lib/display.svelte.ts";
  import Page from "../components/Page.svelte";

  let { user }: { user: User | null | undefined } = $props();

  const settings = createQuery(() => ({ ...settingsQuery, enabled: !!user }));
  /** Each change is saved as it's made: shown at once, and changed back if saving fails. */
  const save = createMutation(() => ({
    mutationFn: saveSettings,
    onMutate: (sent: Settings, { client }) => {
      const held = client.getQueryData(settingsQuery.queryKey);
      client.setQueryData(settingsQuery.queryKey, sent);
      return held;
    },
    onError: (_error, _sent, held, { client }) => client.setQueryData(settingsQuery.queryKey, held),
  }));
  const error = $derived((save.error ?? settings.error)?.message ?? null);
  const ready = $derived(user === null || !!settings.data);
  const shown = $derived(display(user, settings.data));

  function change(changed: Partial<Settings>): void {
    if (user === null) {
      const { newLemmasPerDay: _, ...shownChanges } = changed;
      setDevice(shownChanges satisfies Partial<Display>);
    } else if (settings.data) {
      save.mutate({ ...settings.data, ...changed });
    }
  }

  const percent = (scale: number): number => Math.round(scale * 100);

  function changeScale(input: HTMLInputElement): void {
    if (input.checkValidity() && input.value !== "") change({ textScale: input.valueAsNumber / 100 });
    else input.reportValidity();
  }

  /** A language's size, or none when the input's emptied, so it takes the text size. */
  function changeLangScale(lang: Lang, input: HTMLInputElement): void {
    if (!input.checkValidity()) {
      input.reportValidity();
      return;
    }
    const { [lang]: _, ...others } = shown.textScaleByLang;
    change({ textScaleByLang: input.value === "" ? others : { ...others, [lang]: input.valueAsNumber / 100 } });
  }

  function changeNewLemmas(input: HTMLInputElement): void {
    if (input.checkValidity() && input.value !== "") change({ newLemmasPerDay: input.valueAsNumber });
    else input.reportValidity();
  }
</script>

<Page title="Settings">
  <ul class="settings">
    <li>
      <label for="ruby-over-words">
        Pronunciation over words
        <span class="hint">Pinyin over Chinese{user === null ? ", in this browser" : ""}</span>
      </label>
      <input
        id="ruby-over-words"
        type="checkbox"
        checked={shown.rubyOverWords}
        disabled={!ready}
        onchange={(event) => change({ rubyOverWords: event.currentTarget.checked })}
      />
    </li>
    <li>
      <label for="text-scale">
        Text size
        <span class="hint">Of the text you're reading{user === null ? ", in this browser" : ""}</span>
      </label>
      <span class="percent">
        <input
          id="text-scale"
          type="number"
          inputmode="numeric"
          min={percent(MIN_TEXT_SCALE)}
          max={percent(MAX_TEXT_SCALE)}
          step="1"
          required
          disabled={!ready}
          value={percent(shown.textScale)}
          onchange={(event) => changeScale(event.currentTarget)}
        />%
      </span>
    </li>
    {#each LANGS as lang (lang)}
      <li class="nested">
        <label for="text-scale-{lang}">{LANGUAGE_INFO[lang].name}</label>
        <span class="percent">
          <input
            id="text-scale-{lang}"
            type="number"
            inputmode="numeric"
            min={percent(MIN_TEXT_SCALE)}
            max={percent(MAX_TEXT_SCALE)}
            step="1"
            disabled={!ready}
            placeholder={String(percent(shown.textScale))}
            value={shown.textScaleByLang[lang] === undefined ? "" : percent(shown.textScaleByLang[lang])}
            onchange={(event) => changeLangScale(lang, event.currentTarget)}
          />%
        </span>
      </li>
    {/each}
    <li>
      <label for="new-lemmas-per-day">
        New words a day
        <span class="hint">
          {user === null ? "Sign in to set it" : `In each language, with all their cards; ${DEFAULT_NEW_LEMMAS_PER_DAY} by default`}
        </span>
      </label>
      {#if user !== null}
        <input
          id="new-lemmas-per-day"
          type="number"
          inputmode="numeric"
          min="0"
          max={MAX_NEW_PER_DAY}
          step="1"
          required
          disabled={!ready}
          value={settings.data?.newLemmasPerDay ?? ""}
          onchange={(event) => changeNewLemmas(event.currentTarget)}
        />
      {/if}
    </li>
  </ul>
  <p class={["status", { error }]} role="status">{error ?? (save.isSuccess ? "Saved" : "")}</p>
</Page>

<style>
  .settings {
    max-width: 32rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1.5rem;
    padding: 0.9rem 0;
    border-bottom: 1px solid var(--line);
  }

  label {
    display: grid;
    gap: 0.15rem;
  }

  .hint {
    color: var(--muted);
    font-size: 0.8rem;
  }

  input[type="checkbox"] {
    width: 1.1rem;
    height: 1.1rem;
    accent-color: var(--accent);
  }

  .nested {
    padding: 0.5rem 0 0.5rem 1rem;
    font-size: 0.9rem;
  }

  .percent {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    color: var(--muted);
  }

  input[type="number"] {
    width: 4.5rem;
    text-align: right;
  }

  .status {
    min-height: 1.2em;
    color: var(--muted);
    font-size: 0.85rem;
  }

  .status.error {
    color: var(--error);
  }
</style>
