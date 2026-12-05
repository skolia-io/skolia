import type { Language } from "../types.ts";
import { ruby } from "./ruby.ts";

export const chinese: Language = {
  tag: "zh-Hans",
  paradigm: () => [],
  cases: false,
  partOfWord: () => null,
  ruby,
};
