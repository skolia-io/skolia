<script lang="ts">
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { DEFAULT_NEW_LEMMAS_PER_DAY, MAX_NEW_PER_DAY, type Settings, type User } from "@skolia/shared/api";
  import { saveSettings, signIn } from "../lib/api.ts";
  import { settingsQuery } from "../lib/queries.ts";
  import { rubyOverWords, setDeviceRubyOverWords } from "../lib/ruby.svelte.ts";
  import Button from "../components/Button.svelte";
  import Field from "../components/Field.svelte";
  import Page from "../components/Page.svelte";

  let { user }: { user: User | null | undefined } = $props();

  /** The fields' values, a number null while it's empty; loaded once the settings have come. */
  let newLemmasPerDay = $state<number | null>(null);
  let loaded = $state(false);

  const settings = createQuery(() => ({ ...settingsQuery, enabled: !!user }));
  const save = createMutation(() => ({
    mutationFn: saveSettings,
    onSuccess: (_saved, sent: Settings, _held, { client }) => client.setQueryData(settingsQuery.queryKey, sent),
  }));
  const error = $derived((save.error ?? settings.error)?.message ?? null);

  const ruby = $derived(rubyOverWords(user, settings.data));
  /** The account's setting, saved as it's changed: shown changed at once, and changed back
   * if saving fails. */
  const saveRuby = createMutation(() => ({
    mutationFn: saveSettings,
    onMutate: (sent: Settings, { client }) => {
      const held = client.getQueryData(settingsQuery.queryKey);
      client.setQueryData(settingsQuery.queryKey, sent);
      return held;
    },
    onError: (_error, _sent, held, { client }) => client.setQueryData(settingsQuery.queryKey, held),
  }));

  function setRuby(on: boolean): void {
    if (user === null) setDeviceRubyOverWords(on);
    else if (settings.data) saveRuby.mutate({ ...settings.data, rubyOverWords: on });
  }

  $effect(() => {
    if (!settings.data || loaded) return;
    ({ newLemmasPerDay } = settings.data);
    loaded = true;
  });

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    if (newLemmasPerDay === null || save.isPending) return;
    if (settings.data) save.mutate({ ...settings.data, newLemmasPerDay });
  }
</script>

<Page title="Settings">
  <section>
    <h2>Reading</h2>
    <label class="check">
      <input
        type="checkbox"
        checked={ruby}
        disabled={user === undefined || (user !== null && !settings.data)}
        aria-describedby="ruby-over-words-hint"
        onchange={(event) => setRuby(event.currentTarget.checked)}
      />
      Pronunciation over words
    </label>
    <p class="muted hint" id="ruby-over-words-hint">
      {user === null ? "Pinyin over Chinese. Kept in this browser." : "Pinyin over Chinese."}
    </p>
    {#if saveRuby.error}
      <p class="error" role="alert">{saveRuby.error.message}</p>
    {/if}
  </section>

  {#if user === null}
    <section>
      <h2>Review</h2>
      <p class="muted">Sign in to change how many new words come up each day.</p>
      <Button variant="primary" onclick={() => void signIn()}>Sign in</Button>
    </section>
  {:else if user}
    <form onsubmit={submit}>
      <h2>Review</h2>
      <Field label="New words a day" for="new-lemmas-per-day">
        <input
          id="new-lemmas-per-day"
          type="number"
          inputmode="numeric"
          min="0"
          max={MAX_NEW_PER_DAY}
          step="1"
          required
          disabled={!loaded}
          aria-describedby="new-lemmas-per-day-hint"
          bind:value={newLemmasPerDay}
          oninput={() => save.reset()}
        />
        {#snippet hint()}
          How many words you haven't reviewed before come up each day, in each language, each with all its cards. The default is
          {DEFAULT_NEW_LEMMAS_PER_DAY}.
        {/snippet}
      </Field>
      <div class="actions">
        <Button type="submit" variant="primary" disabled={save.isPending || !loaded}>Save</Button>
        <span role="status" class="muted">{save.isSuccess ? "Saved" : ""}</span>
      </div>
      {#if error}
        <p class="error" role="alert">{error}</p>
      {/if}
    </form>
  {/if}
</Page>

<style>
  section {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.4rem;
    max-width: 28rem;
    margin-bottom: 2rem;
  }

  .check {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    cursor: pointer;
  }

  .hint {
    margin: 0;
    font-size: 0.8rem;
  }

  form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    max-width: 28rem;
  }

  input[type="number"] {
    width: 8rem;
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .muted {
    color: var(--muted);
  }

  .error {
    color: var(--error);
  }
</style>
