// What the app needs of the lexicon, without Workers types, so the
// reader and the API can import the app's types (AppType) and the RPC's.
import type { FeatureSets, Lang, LemmaId } from "@skolia/shared/api";
import type { Entry, Pronunciation, Recording, Relation, Upos } from "@skolia/shared/schema";
import type { ReadingPart } from "@skolia/shared/lexicon";

/** Entries that share a spelling, at most: one per part of speech, so a handful. */
export const MAX_HOMOGRAPHS = 20;

/** The relations pointing at an entry that a response gives, at most, by source id. */
export const MAX_INCOMING = 50;

/** What a lookup brings besides the entries asked for. related: the entries their
 * relations point at; incoming: the relations that point at each, MAX_INCOMING at most. */
export type Include = { readonly related: boolean; readonly incoming: boolean };

export const NOTHING_MORE: Include = { related: false, incoming: false };

/** The relations pointing at an entry, from its sources, and whether there were more than
 * MAX_INCOMING. */
export type Incoming = { readonly relations: readonly Relation[]; readonly truncated: boolean };

/** One language's part of a lookup, all from one version. */
export type Found = {
  readonly entries: readonly Entry[];
  readonly related: readonly Entry[];
  readonly incoming: ReadonlyMap<LemmaId, Incoming>;
  readonly featureSets: FeatureSets | null;
};

/** A spelling's audio as the build files it (form_pronunciation.data). */
export type StoredAudio = { readonly pronunciations: Pronunciation[]; readonly recordings: Recording[] };

/** Where a word's readings come from: word, the dictionary's reading of the word (its
 * first); words, each of the words it's made of (split), as the dictionary hasn't it;
 * characters, each character's own first reading, as the word has none. */
export const READING_SOURCES = ["word", "words", "characters"] as const;
export type ReadingSource = (typeof READING_SOURCES)[number];

/** A word's reading split over its text, in a language that reads a word one character at
 * a time: 卡斯蒂利亚, which the lexicon lacks, is 卡 kǎ, 斯 sī, 蒂 dì, 利 lì and 亚 yà from
 * its characters. */
export type Readings = { readonly source: ReadingSource; readonly parts: ReadingPart[] };

/** The longest word, in characters, given its characters' readings. */
export const MAX_CHARACTERS_READ = 16;

/** The longest word, in characters, that a form the dictionary lacks is split into. */
export const MAX_SPLIT_PART = 4;

/** One of the words a form the dictionary lacks is made of, as the analysis may join words
 * the dictionary has apart (很饿 is 很 + 饿): its text, and its entry with the most senses. */
export type SplitPart = { readonly text: string; readonly lemmaId: LemmaId };

/** A form's audio, and where its language reads by character, its readings and, when the
 * dictionary lacks it, the fewest words it has that make it up. */
export type FormAudio = StoredAudio & { readonly readings?: Readings; readonly split?: readonly SplitPart[] };

/** Each language's lexicon. A version's rows don't change once loaded, so a caller reads
 * the version first (served) and looks up in it: what it caches under a version is what
 * that version has. */
export interface Lexicon {
  /** A word form's pronunciations and recordings, in version, as its part of speech has them. */
  formAudio(lang: Lang, version: string, form: string, upos: Upos): Promise<FormAudio>;
  /** The version the language's lexicon serves, or null before one is loaded. */
  served(lang: Lang): Promise<string | null>;
  /** The entries with these ids, in version. */
  byIds(lang: Lang, version: string, ids: readonly LemmaId[], include: Include): Promise<Found>;
  /** Resolve a token's id against the lexicon, including spelling and POS fallbacks. */
  resolve(lang: Lang, version: string, id: LemmaId, include: Include): Promise<Found>;
  /** The entries spelt lemma, one per part of speech, MAX_HOMOGRAPHS at most, in version. */
  byLemma(lang: Lang, version: string, lemma: string, include: Include): Promise<Found>;
}
