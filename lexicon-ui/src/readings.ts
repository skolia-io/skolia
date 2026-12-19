import type { ReadingSource } from "@skolia/lexicon/app";

/** What to tell a reader of where a word's readings come from: nothing for the
 * dictionary's own; for its characters', that they're each one's usual reading. */
export function readingsNote(source: ReadingSource): string | null {
  switch (source) {
    case "word":
      return null;
    case "characters":
      return "Each character's usual reading; this word isn't in the dictionary";
    default: {
      const unknown: never = source;
      return unknown;
    }
  }
}
