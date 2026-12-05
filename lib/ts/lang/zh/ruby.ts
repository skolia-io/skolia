// Pinyin over each character of a word, for ruby above it.

/** A Han character, which has a syllable of its own. */
export const HAN = /^\p{Script=Han}$/u;

/** A character of a word, with its syllable if it has one. */
export type ReadingPart = { readonly text: string; readonly pinyin: string | null };

/** Each character with its syllable, when the reading has a syllable for each Han
 * character (学习 xué xí); null otherwise: 主儿 is read zhǔr, one syllable for two. Other
 * characters (the T of T恤, the · of 列夫·托尔斯泰) have none. */
export function readingParts(text: string, syllables: readonly string[]): ReadingPart[] | null {
  const chars = [...text];
  const han = chars.map((c) => HAN.test(c));
  if (syllables.length === 0 || han.filter(Boolean).length !== syllables.length) return null;
  return chars.map((c, i) => ({ text: c, pinyin: han[i] ? (syllables[han.slice(0, i).filter(Boolean).length] ?? null) : null }));
}
