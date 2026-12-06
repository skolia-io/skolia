// Readings split over a word's characters, for ruby above them, in a language that reads
// a word one character at a time: the dictionary's reading of the word, or failing that
// each character's own (Readings).
import type { Lang } from "@skolia/shared/api";
import type { Pronunciation } from "@skolia/shared/schema";
import { HAN, readingParts } from "@skolia/shared/lang/zh/ruby";
import type { ReadingPart } from "@skolia/shared/lexicon";
import { MAX_CHARACTERS_READ, MAX_SPLIT_PART, type Readings, type SplitPart } from "./ports.ts";

/** How a language reads a word by character: the characters with readings of their own,
 * and how a reading's syllables split over a word's characters. */
type ByCharacter = {
  readonly character: RegExp;
  readonly parts: (text: string, syllables: readonly string[]) => ReadingPart[] | null;
};

const READ_BY_CHARACTER: Record<Lang, ByCharacter | null> = {
  en: null,
  fr: null,
  pl: null,
  zh: { character: HAN, parts: readingParts },
};

/** The word's reading, its first pronunciation's, split over text; null when its language
 * doesn't read by character or the reading doesn't split (主儿, zhǔr). */
export function wordReadings(lang: Lang, text: string, pronunciations: readonly Pronunciation[]): Readings | null {
  const parts = READ_BY_CHARACTER[lang]?.parts(text, pronunciations[0]?.pinyin ?? []) ?? null;
  return parts === null ? null : { source: "word", parts };
}

/** The characters of text that have readings of their own, when its language reads by
 * character and text is MAX_CHARACTERS_READ at most; none otherwise. */
export function charactersOf(lang: Lang, text: string): readonly string[] {
  const reading = READ_BY_CHARACTER[lang];
  const characters = [...text];
  if (reading === null || characters.length > MAX_CHARACTERS_READ) return [];
  return characters.filter((character) => reading.character.test(character));
}

/** Each character's own reading (syllablesOf, its first) split over text, when every
 * character that has readings has one of a single syllable; null otherwise. */
export function characterReadings(
  lang: Lang,
  text: string,
  syllablesOf: (character: string) => readonly string[] | undefined,
): Readings | null {
  const characters = charactersOf(lang, text);
  const syllables = characters.flatMap((character) => {
    const own = syllablesOf(character) ?? [];
    return own.length === 1 ? own : [];
  });
  if (characters.length === 0 || syllables.length !== characters.length) return null;
  const parts = READ_BY_CHARACTER[lang]?.parts(text, syllables) ?? null;
  return parts === null ? null : { source: "characters", parts };
}

/** The pieces of text a split could have, its substrings of MAX_SPLIT_PART characters at
 * most and text itself, when its language reads by character and text is
 * MAX_CHARACTERS_READ at most; none otherwise. */
export function piecesOf(lang: Lang, text: string): readonly string[] {
  const characters = [...text];
  if (READ_BY_CHARACTER[lang] === null || characters.length > MAX_CHARACTERS_READ) return [];
  const pieces = characters.flatMap((_, start) =>
    Array.from({ length: Math.min(MAX_SPLIT_PART, characters.length - start) }, (_, i) => characters.slice(start, start + i + 1).join("")),
  );
  return [...new Set([text, ...pieces])];
}

/** The fewest pieces of text that entryOf knows, in order, preferring a longer first piece
 * on a tie; null when text isn't made of known pieces. */
export function splitInto<T>(text: string, entryOf: (piece: string) => T | undefined): readonly (readonly [string, T])[] | null {
  const characters = [...text];
  // best[i]: the fewest pieces that make up characters from i on
  const best: ((readonly [string, T])[] | null)[] = [...characters.map(() => null), []];
  for (let start = characters.length - 1; start >= 0; start--) {
    for (let end = Math.min(characters.length, start + MAX_SPLIT_PART); end > start; end--) {
      const piece = characters.slice(start, end).join("");
      const entry = entryOf(piece);
      const rest = best[end];
      if (entry === undefined || rest === null || rest === undefined) continue;
      const current = best[start];
      if (current === null || current === undefined || rest.length + 1 < current.length) best[start] = [[piece, entry], ...rest];
    }
  }
  return best[0] ?? null;
}

/** The readings of a form made of the split's words, each its own first reading
 * (pronunciationsOf); null unless each word has one that splits over it. */
export function splitReadings(
  lang: Lang,
  split: readonly SplitPart[],
  pronunciationsOf: (part: SplitPart) => readonly Pronunciation[],
): Readings | null {
  const each = split.map((part) => wordReadings(lang, part.text, pronunciationsOf(part)));
  if (each.some((readings) => readings === null)) return null;
  return { source: "words", parts: each.flatMap((readings) => readings?.parts ?? []) };
}
