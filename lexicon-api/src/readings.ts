// Readings split over a word's characters, for ruby above them, in a language that reads
// a word one character at a time: the dictionary's reading of the word, or failing that
// each character's own (Readings).
import type { Lang } from "@skolia/shared/api";
import type { Pronunciation } from "@skolia/shared/schema";
import { HAN, readingParts } from "@skolia/shared/lang/zh/ruby";
import type { ReadingPart } from "@skolia/shared/lexicon";
import { MAX_CHARACTERS_READ, type Readings } from "./ports.ts";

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
  ru: null,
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
