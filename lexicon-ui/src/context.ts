import { createContext } from "svelte";
import type { LexiconQueries } from "./queries.ts";
import type { DictionaryRoutes } from "./routes.ts";

/** What the dictionary's pages read the lexicon with, and link with: each app sets its own. */
export type LexiconContext = { readonly queries: LexiconQueries; readonly routes: DictionaryRoutes };

export const [getLexicon, setLexicon] = createContext<LexiconContext>();
