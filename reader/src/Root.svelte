<script lang="ts">
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import { setLexicon } from "@skolia/lexicon-ui/context";
  import App from "./App.svelte";
  import { dictionary, lexicon } from "./lib/lexicon.ts";
  import { newQueryClient } from "./lib/queries.ts";

  const client = newQueryClient();
  setLexicon({ queries: lexicon, routes: dictionary });
</script>

<QueryClientProvider client={client}>
  <App />
</QueryClientProvider>
