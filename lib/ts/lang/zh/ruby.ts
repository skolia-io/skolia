// Pinyin above each character of a word's headword.
import type { Ruby } from "../types.ts";

const HAN = /^\p{Script=Han}$/u;

/** Each character with its syllable, when the word has one reading with a syllable for
 * each Han character (学习 xué xí); null otherwise: 了 has three readings, and 主儿 is
 * read zhǔr, one syllable for two. Other characters (the T of T恤) get no reading. */
export function ruby(text: string, readings: readonly (readonly string[])[]): readonly Ruby[] | null {
  const distinct = new Set(readings.map((syllables) => JSON.stringify(syllables)));
  const syllables = distinct.size === 1 ? (readings[0] ?? []) : [];
  const chars = [...text];
  const han = chars.map((c) => HAN.test(c));
  if (syllables.length === 0 || han.filter(Boolean).length !== syllables.length) return null;
  return chars.map((c, i) => ({ text: c, reading: han[i] ? (syllables[han.slice(0, i).filter(Boolean).length] ?? null) : null }));
}
