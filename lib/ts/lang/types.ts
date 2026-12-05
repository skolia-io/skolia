// What the reader needs from a language: everything outside lang/ goes through this.
import type { Token } from "@skolia/shared/schema";
import type { Layout, MergeLabels } from "../paradigm.ts";

/** A run of a word's characters, with the reading to show above it, if any. */
export type Ruby = { readonly text: string; readonly reading: string | null };

export interface Language {
  /** The BCP 47 tag for its text's lang attribute, which picks fonts and line breaking: zh-Hans. */
  tag: string;
  paradigm: Layout;
  /** One label for merged table rows or columns; default: joined with "/". */
  mergeLabels?: MergeLabels;
  /** Nouns, adjectives and pronouns all take cases (Polish), so the sentence view shows
   * each word's case; English and French mark case only on a few pronouns. */
  cases: boolean;
  /** A label for a token that's only part of a word (the Polish person ending -em), shown
   * instead of its part of speech, without meanings or forms; null for a word. */
  partOfWord(token: Token): string | null;
  /** The word's characters with their readings above them, from its readings, each one's
   * syllables (Chinese pinyin), or null for none. */
  ruby?(text: string, readings: readonly (readonly string[])[]): readonly Ruby[] | null;
}
