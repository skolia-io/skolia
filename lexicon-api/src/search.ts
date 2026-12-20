// Searching a lexicon by a prefix of a spelling, folded as the build folds its keys
// (lexicon/src/skolia_lexicon/search.py); fold-cases.json holds both to the same cases.

const LETTERS: Readonly<Record<string, string>> = { ł: "l", đ: "d", ø: "o", œ: "oe", æ: "ae", ß: "ss", ı: "i" };

/** Lowercase, without diacritics or stress marks, with runs of space as one: Żółć: zolc. */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{Mn}/gu, "")
    .replace(/./gu, (c) => LETTERS[c] ?? c)
    .replace(/\s+/gu, " ")
    .trim();
}

/** Above every key that starts with a prefix, in SQLite's binary order of UTF-8. */
export const PREFIX_END = "\u{10FFFF}";
