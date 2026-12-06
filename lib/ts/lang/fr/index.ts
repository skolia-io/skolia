import type { Language } from "../types.ts";
import { layout } from "./paradigm.ts";

export const french: Language = {
  tag: "fr",
  rubyTag: null,
  paradigm: layout,
  cases: false,
  // The analysis gives no case reasons and the lexicon no frames for French
  partOfWord: () => null,
  // A noun's gender is on the grammar line; its senses are selected by it (livre)
};
