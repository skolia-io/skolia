import type { Language } from "../types.ts";
import { layout } from "./paradigm.ts";

export const russian: Language = {
  tag: "ru",
  rubyTag: null,
  paradigm: layout,
  cases: true,
  partOfWord: () => null,
};
