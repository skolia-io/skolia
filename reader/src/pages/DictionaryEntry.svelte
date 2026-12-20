<script lang="ts">
  import type { LemmaId } from "@skolia/shared/api";
  import DictionaryEntry from "@skolia/lexicon-ui/DictionaryEntry.svelte";
  import Page from "../components/Page.svelte";

  let { id }: { id: LemmaId } = $props();
</script>

<Page title="Dictionary">
  <DictionaryEntry id={id} />
</Page>
