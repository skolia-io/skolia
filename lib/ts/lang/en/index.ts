import type { Language } from "../types.ts";
import { layout } from "./paradigm.ts";

export const english: Language = {
  tag: "en",
  rubyTag: null,
  paradigm: layout,
  cases: false,
  // The analysis gives no case reasons and the lexicon no frames for English
  partOfWord: () => null,
};
