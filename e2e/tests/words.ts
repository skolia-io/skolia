import type { Lang, LemmaId } from "@skolia/shared/api";

/** A word in each language that every environment's lexicon has, previews' samples too
 * (wordfreq's 3,000 most common words), with a paradigm where the language inflects. */
export const WORDS: Record<Lang, LemmaId> = {
  en: "en:dog:NOUN",
  fr: "fr:chien:NOUN",
  pl: "pl:pies:NOUN",
  ru: "ru:собака:NOUN",
  zh: "zh:狗:NOUN",
};

/** The languages that don't inflect, whose entries have no paradigms. */
export const UNINFLECTED: ReadonlySet<Lang> = new Set(["zh"]);
