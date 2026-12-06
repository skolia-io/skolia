// Requests and responses of skolia-api. The analysis and lexicon entry shapes come from the
// Python schemas (schema.gen.ts); these are the API's own.
import type { z } from "zod";
import type { Token, Upos } from "./schema.gen.ts";
import type * as schemas from "./schemas.ts";

import type { PageRequest, PageSize } from "./page.ts";

export type { Paginated } from "./page.ts";

/** A page of documents reads each one's status from R2, so it stays small. */
export const DOCUMENT_PAGE: PageSize = { fallback: 24, max: 50 };
export const TAG_PAGE: PageSize = { fallback: 100, max: 500 };
/** The reader follows a text's or a word's cards to the end; a language's it shows a page at a time. */
export const CARD_PAGE: PageSize = { fallback: 50, max: 1000 };
/** Like a page of documents, a page of the reading list reads each text's status from R2. */
export const READING_PAGE: PageSize = { fallback: 24, max: 50 };
export const ANNOTATION_PAGE: PageSize = { fallback: 500, max: 1000 };

/** How many lexicon entries the reader fetches at once: the deployment's
 * READER_LEXICON_CONCURRENCY (api/wrangler.jsonc), or the default when it's unset or invalid. */
export const LEXICON_CONCURRENCY = { default: 6, max: 32 } as const;

/** Most annotations an entry has. */
export const MAX_ANNOTATIONS = 2000;
/** Most annotations one request adds: D1 runs one batch of at most 1,000 statements, two per
 * annotation at most. */
export const ANNOTATION_BATCH = 200;

export const LANGS = ["en", "fr", "pl", "zh"] as const;
export type Lang = (typeof LANGS)[number];

export function isLang(value: unknown): value is Lang {
  return LANGS.some((l) => l === value);
}

export interface LanguageInfo {
  /** English name. */
  name: string;
  /** The language's name for itself, for language pickers. */
  endonym: string;
  /** A flag emoji shown beside the endonym. */
  flag: string;
}

export const LANGUAGE_INFO: Record<Lang, LanguageInfo> = {
  en: { name: "English", endonym: "English", flag: "🇬🇧" },
  fr: { name: "French", endonym: "Français", flag: "🇫🇷" },
  pl: { name: "Polish", endonym: "Polski", flag: "🇵🇱" },
  zh: { name: "Chinese", endonym: "中文", flag: "🇨🇳" },
};

/** Longest text accepted by one import, in characters (ingest checks it too). */
export { MAX_TEXT_LENGTH } from "./schema.gen.ts";

export type ImportRequest = z.input<typeof schemas.ImportRequest>;

/** A change to a document's title, licence, author, source, visibility or tags, by its
 * importer. A field left out stays as it is; null clears author or source; tags replace
 * all of its tags. */
export type DocumentUpdate = z.input<typeof schemas.DocumentUpdate>;

/** A user's entry for a text. private: only that user sees it. A text no entry makes
 * public is unknown (404) to everyone else. */
export const VISIBILITIES = ["public", "private"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

/** The licence a text is under, as its uploader claims it. unknown: the texts from before
 * licences were recorded. */
export const LICENCES = [
  "public-domain",
  "cc0",
  "cc-by-4.0",
  "cc-by-3.0",
  "cc-by-sa-4.0",
  "cc-by-sa-3.0",
  "cc-by-nc-4.0",
  "cc-by-nc-3.0",
  "cc-by-nc-sa-4.0",
  "cc-by-nc-sa-3.0",
  "cc-by-nd-4.0",
  "cc-by-nd-3.0",
  "cc-by-nc-nd-4.0",
  "cc-by-nc-nd-3.0",
  "all-rights-reserved",
  "unknown",
] as const;
export type Licence = (typeof LICENCES)[number];

/** The licences a public text can be under. NC (non-commercial) is fine, as skolia is.
 * ND (no derivatives) is fine while texts are shown whole and unchanged, the analysis
 * beside them: CC 4.0 lets you share the work "in whole or in part" and make the
 * "technical modifications" a medium needs (2(a)(4)). Translating, simplifying or
 * editing a text, or glossing it inline, would make an adaptation, which ND forbids
 * sharing. */
export const SHAREABLE_LICENCES = [
  "public-domain",
  "cc0",
  "cc-by-4.0",
  "cc-by-3.0",
  "cc-by-sa-4.0",
  "cc-by-sa-3.0",
  "cc-by-nc-4.0",
  "cc-by-nc-3.0",
  "cc-by-nc-sa-4.0",
  "cc-by-nc-sa-3.0",
  "cc-by-nd-4.0",
  "cc-by-nd-3.0",
  "cc-by-nc-nd-4.0",
  "cc-by-nc-nd-3.0",
] as const satisfies readonly Licence[];

export type ShareableLicence = (typeof SHAREABLE_LICENCES)[number];

export function isShareable(licence: Licence): boolean {
  return SHAREABLE_LICENCES.some((l) => l === licence);
}

export interface LicenceInfo {
  /** Short name, for cards and credits. */
  short: string;
  /** Longer name, for the upload form. */
  label: string;
  /** The licence's deed, where there is one. */
  url: string | null;
}

/** A CC licence's names and deed: cc("by-sa", "4.0", …) is CC BY-SA 4.0. */
function cc(kind: string, version: string, terms: string): LicenceInfo {
  const short = `CC ${kind.toUpperCase()} ${version}`;
  return { short, label: `${short} (${terms})`, url: `https://creativecommons.org/licenses/${kind}/${version}/` };
}

export const LICENCE_INFO: Record<Licence, LicenceInfo> = {
  "public-domain": { short: "Public domain", label: "Public domain", url: null },
  cc0: { short: "CC0", label: "CC0 (no rights reserved)", url: "https://creativecommons.org/publicdomain/zero/1.0/" },
  "cc-by-4.0": cc("by", "4.0", "attribution"),
  "cc-by-3.0": cc("by", "3.0", "attribution"),
  "cc-by-sa-4.0": cc("by-sa", "4.0", "attribution, share-alike"),
  "cc-by-sa-3.0": cc("by-sa", "3.0", "attribution, share-alike"),
  "cc-by-nc-4.0": cc("by-nc", "4.0", "attribution, non-commercial"),
  "cc-by-nc-3.0": cc("by-nc", "3.0", "attribution, non-commercial"),
  "cc-by-nc-sa-4.0": cc("by-nc-sa", "4.0", "attribution, non-commercial, share-alike"),
  "cc-by-nc-sa-3.0": cc("by-nc-sa", "3.0", "attribution, non-commercial, share-alike"),
  "cc-by-nd-4.0": cc("by-nd", "4.0", "attribution, no derivatives"),
  "cc-by-nd-3.0": cc("by-nd", "3.0", "attribution, no derivatives"),
  "cc-by-nc-nd-4.0": cc("by-nc-nd", "4.0", "attribution, non-commercial, no derivatives"),
  "cc-by-nc-nd-3.0": cc("by-nc-nd", "3.0", "attribution, non-commercial, no derivatives"),
  "all-rights-reserved": { short: "All rights reserved", label: "All rights reserved, or not sure", url: null },
  unknown: { short: "Licence unknown", label: "Unknown", url: null },
};

/** A tag, a kind and a value: level:B1. Only the tags skolia has (GET /api/tags) can be
 * given, and an entry has at most one of each kind. */
export interface Tag {
  kind: string;
  value: string;
}

/** A tag that can be given, and what it means: level:B1, "Intermediate". */
export type AvailableTag = z.output<typeof schemas.AvailableTag>;

/** An entry's tags, each kind to its value. */
export type Tags = Readonly<Record<string, string>>;

/** A list's tags to keep: each kind to its values. An entry is kept when, for every kind,
 * its tag of that kind is one of the values: any of one kind, all of the kinds. */
export type TagFilter = Readonly<Record<string, readonly string[]>>;

export const TAG_KIND = /^[a-z][a-z0-9-]{0,31}$/u;
export const TAG_VALUE = /^[A-Za-z0-9][A-Za-z0-9.+-]{0,31}$/u;
export const MAX_TAGS = 16;

/** kind:value, as GET /api/documents?tag= takes it. */
export function formatTag({ kind, value }: Tag): string {
  return `${kind}:${value}`;
}

/** A tag from kind:value; null for anything else. */
export function parseTag(text: string): Tag | null {
  const colon = text.indexOf(":");
  const kind = text.slice(0, colon);
  const value = text.slice(colon + 1);
  return colon > 0 && TAG_KIND.test(kind) && TAG_VALUE.test(value) ? { kind, value } : null;
}

/** The tags, as a filter keeping entries with any of them of each kind. */
export function tagFilter(tags: readonly Tag[]): TagFilter {
  return tags.reduce<Record<string, readonly string[]>>(
    (filter, { kind, value }) => ({ ...filter, [kind]: [...new Set([...(filter[kind] ?? []), value])] }),
    {},
  );
}

export function matchesTags(tags: Tags, filter: TagFilter): boolean {
  return Object.entries(filter).every(([kind, values]) => {
    const value = tags[kind];
    return value !== undefined && values.includes(value);
  });
}

export const MAX_TITLE_LENGTH = 200;
export const MAX_AUTHOR_LENGTH = 200;
export const MAX_SOURCE_LENGTH = 2000;

export type Timestamp = z.output<typeof schemas.Timestamp>;
export type UserId = z.output<typeof schemas.UserId>;
export type DocumentId = z.output<typeof schemas.DocumentId>;
export type CardId = z.output<typeof schemas.CardId>;
export type ReviewId = z.output<typeof schemas.ReviewId>;

export function timestamp(date: Date): Timestamp {
  return date.toISOString() as Timestamp;
}

/** One user's entry for a text: the viewer's own, or someone's public one. Its title,
 * visibility, licence, author and source are that user's. */
export type DocumentSummary = z.output<typeof schemas.DocumentSummary>;

/** starting: the language's analyser is starting, its container booting or its model
 * loading. ahead: how many texts it analyses before this one, the one it's analysing
 * included; null when it hasn't been handed this one yet. */
export type QueuePlace = z.output<typeof schemas.QueuePlace>;

export type ReadingNames = z.output<typeof schemas.ReadingNames>;

export type IngestStage = z.output<typeof schemas.IngestStage>;
export type StageTime = z.output<typeof schemas.StageTime>;
export type ContainerJobs = z.output<typeof schemas.ContainerJobs>;
export type IngestResult = z.output<typeof schemas.IngestResult>;
export type IngestRunId = z.output<typeof schemas.IngestRunId>;
/** A job as stored, its result null until it's finished */
export type IngestJobRecord = z.output<typeof schemas.IngestJobRow>;

export interface IngestHistory {
  /** The ingest jobs started most recently, newest first. */
  recent(limit: number): Promise<readonly IngestJobRecord[]>;
}
export type IngestedDocument = z.output<typeof schemas.IngestedDocument>;
export type LiveIngestJob = z.output<typeof schemas.LiveIngestJob>;
export type PastIngestJob = z.output<typeof schemas.PastIngestJob>;
export type IngestOverview = z.output<typeof schemas.IngestOverview>;

/** Which entries a list of documents keeps. mine: only the viewer's own, public or
 * private. title: those whose title has it, case aside (ASCII letters' case only). */
export type DocumentFilter = {
  readonly tags: TagFilter;
  readonly lang: Lang | undefined;
  readonly title: string | undefined;
  readonly mine: boolean;
};

/** Where an entry is in a list of documents: by its user, then its text. A fixed order
 * that every filter has an index in; an order for people to browse is to come. */
export type DocumentKey = z.output<typeof schemas.DocumentKey>;
export type TagKey = z.output<typeof schemas.TagKey>;

/** A word's cards, at most one of each. recognition: the lemma on the front, its glosses
 * on the back. production: the other way round. */
export const WORD_CARD_KINDS = ["recognition", "production"] as const;
export type WordCardKind = (typeof WORD_CARD_KINDS)[number];

/** A card's first word, which it shows: every card has one. */
export function firstWord(card: { readonly lemmaIds: readonly LemmaId[] }): LemmaId {
  const [first] = card.lemmaIds;
  if (first === undefined) throw new Error("a card without words");
  return first;
}

/** cloze: a sentence from a text with a word blanked out, its lemma the hint. Made from the
 * reader, any number per lemma. */
export const CARD_KINDS = [...WORD_CARD_KINDS, "cloze"] as const;
export type CardKind = (typeof CARD_KINDS)[number];

/** learning: the word's cards are reviewed. known: the user knows the word, so they aren't. */
export const WORD_STATES = ["learning", "known"] as const;
export type WordState = (typeof WORD_STATES)[number];

/** A word the user has, with its state and how many cards it has. */
export type Word = z.output<typeof schemas.Word>;

/** Longest sentence a cloze card keeps, in characters. */
export const MAX_CLOZE_SENTENCE = 2000;
/** Longest explanation of the blanked word's form a cloze card keeps. */
/** Most cards a user has, of every kind: far past what reading makes, to bound what one user stores. */
export const MAX_CARDS = 100_000;

/** ts-fsrs's grades: Again, Hard, Good, Easy. */
export const RATINGS = [1, 2, 3, 4] as const;
export type Rating = (typeof RATINGS)[number];

/** Anki's: a card is mature once its interval is this many days or more. */
export const MATURE_DAYS = 21;

export const DEFAULT_NEW_LEMMAS_PER_DAY = 20;
export const MAX_NEW_PER_DAY = 1000;

export const MIN_TEXT_SCALE = 0.75;
export const MAX_TEXT_SCALE = 2;
/** The sizes the reading text can be scaled to, as multipliers of its usual size. */
export const TEXT_SCALES = [MIN_TEXT_SCALE, 0.85, 1, 1.15, 1.3, 1.5, 1.75, MAX_TEXT_SCALE] as const;

/** Most ids one lexicon lookup takes. */
export const MAX_LOOKUP = 100;

export const UPOS = [
  "ADJ",
  "ADP",
  "ADV",
  "AUX",
  "CCONJ",
  "DET",
  "INTJ",
  "NOUN",
  "NUM",
  "PART",
  "PRON",
  "PROPN",
  "PUNCT",
  "SCONJ",
  "SYM",
  "VERB",
  "X",
] as const satisfies readonly Upos[];

const UPOS_IS_COMPLETE: Exclude<Upos, (typeof UPOS)[number]> extends never ? true : never = true;
void UPOS_IS_COMPLETE;

export const MAX_LEMMA_LENGTH = 100;

/** Lexicon entry id, as analysis's blob.lemma_id writes it. */
export type LemmaId = z.output<typeof schemas.LemmaId>;

/** A lemma id as a path param. Hono's client doesn't encode params, and a lemma can have a
 * slash (pl:i/lub:CCONJ); the API decodes it. */
export function lemmaParam(id: LemmaId): LemmaId {
  return encodeURIComponent(id) as LemmaId;
}

/** A lemma id's parts. The lemma is between the first colon and the last: it can have one
 * itself, the language and part of speech can't. */
export function parseLemmaId(id: LemmaId): { readonly lang: Lang; readonly lemma: string; readonly upos: Upos } {
  const first = id.indexOf(":");
  const last = id.lastIndexOf(":");
  return { lang: id.slice(0, first) as Lang, lemma: id.slice(first + 1, last), upos: id.slice(last + 1) as Upos };
}

export function langOf(id: LemmaId): Lang {
  return parseLemmaId(id).lang;
}

export type Settings = z.output<typeof schemas.Settings>;

export type ReadingPosition = z.output<typeof schemas.ReadingPosition>;

export type ReviewRequest = z.output<typeof schemas.ReviewRequest>;
/** What the reader sends: the same, before the API's validation brands its ids. */
export type ReviewRequestInput = z.input<typeof schemas.ReviewRequest>;

/** The feature sets a response's paradigms use, by id: { "50": { Case: "Gen", ... } }. An
 * id means something only within its language's loaded lexicon. */
export type FeatureSets = z.output<typeof schemas.FeatureSets>;

/** Entries by lemma id, and the feature sets their paradigms use, by language. */
export type Lookup = z.output<typeof schemas.Lookup>;

/** A card to review. entry is null if the lexicon doesn't have the lemma. */
export type DueCard = z.output<typeof schemas.DueCard>;

export type ScheduledCard = z.output<typeof schemas.ScheduledCard>;

/** A cloze card's sentence, copied from its text so the card outlives the text and its
 * analysis. sentenceStart, blankStart and blankEnd are offsets in the text in UTF-16 code
 * units, JavaScript string indices (blankParts cuts the sentence at the blank). feats: the
 * blanked word's, and caseReason: structured facts from the analysis
 * when the card was made. */
export type Cloze = z.output<typeof schemas.Cloze>;
export type ClozeCaseReason = z.output<typeof schemas.ClozeCaseReason>;
export type NewCloze = z.output<typeof schemas.NewCloze>;
/** What the reader sends: the same, before the API's validation brands its ids. */
export type NewClozeInput = z.input<typeof schemas.NewCloze>;

/** A sentence of a text, start being where it starts in the text, with the token blanked out. */
export function blankOut(
  sentence: { readonly start: number; readonly text: string },
  token: Pick<Token, "start" | "end" | "feats">,
): Pick<NewClozeInput, "sentence" | "sentenceStart" | "blankStart" | "blankEnd" | "feats"> {
  return {
    sentence: sentence.text,
    sentenceStart: sentence.start,
    blankStart: token.start,
    blankEnd: token.end,
    feats: { ...token.feats } as Record<string, string>,
  };
}

/** A cloze card's sentence before, at and after its blank. */
export function blankParts(cloze: Pick<Cloze, "sentence" | "sentenceStart" | "blankStart" | "blankEnd">): {
  readonly before: string;
  readonly blank: string;
  readonly after: string;
} {
  const start = cloze.blankStart - cloze.sentenceStart;
  const end = cloze.blankEnd - cloze.sentenceStart;
  return { before: cloze.sentence.slice(0, start), blank: cloze.sentence.slice(start, end), after: cloze.sentence.slice(end) };
}

/** A card to make: a word's recognition or production card, or a cloze card for the word
 * in the sentence. */
export type NewCard = z.output<typeof schemas.NewCard>;
/** What the reader sends: the same, before the API's validation brands its ids. */
export type NewCardInput = z.input<typeof schemas.NewCard>;

/** The card made, or the one the word, or the sentence and word, already had. */
export type CardMade = Readonly<z.output<typeof schemas.CardMade>>;

/** Where a card is in its ts-fsrs schedule. */
export const SCHEDULE_STATUSES = ["new", "learning", "review"] as const;
export type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number];

export type Card = z.output<typeof schemas.Card>;
export type NewestCardKey = z.output<typeof schemas.NewestCardKey>;
export type TextCardKey = z.output<typeof schemas.TextCardKey>;
/** Where a card is in a list of them: newest first in a language's or a word's, by its
 * blank in a text's. */
export type CardKey = NewestCardKey | TextCardKey;

/** A page of cards: a language's or a word's, newest first; or a text's cloze cards, in
 * the order of the text. */
export type CardListing =
  | ({ readonly lang: Lang } & PageRequest<NewestCardKey>)
  | ({ readonly lemmaId: LemmaId } & PageRequest<NewestCardKey>)
  | ({ readonly documentId: DocumentId } & PageRequest<TextCardKey>);

export type ReadingListId = z.output<typeof schemas.ReadingListId>;
export type ReadingList = z.output<typeof schemas.ReadingList>;
export type ReadingListDocument = z.output<typeof schemas.ReadingListDocument>;

/** A document's place in a reading list: when it was added, newest first, then by id. */
export type ReadingKey = z.output<typeof schemas.ReadingKey>;

/** Something an entry's user attached to a range of its text, start to end in UTF-16 code
 * units, JavaScript string indices: a kind and its data (AnnotationContent). Seen wherever
 * the entry is, with its own licence, author and source. id: a hash of what it says. */
export type Annotation = z.output<typeof schemas.Annotation>;
export type AnnotationId = z.output<typeof schemas.AnnotationId>;
/** What the reader sends to add one. */
export type NewAnnotation = z.input<typeof schemas.NewAnnotation>;
/** Several to add at once, and what adding them gives back. */
export type NewAnnotations = z.input<typeof schemas.NewAnnotations>;
export type Annotated = z.output<typeof schemas.Annotated>;
/** Where an annotation is in its entry's list: where it starts, then its id. */
export type AnnotationKey = z.output<typeof schemas.AnnotationKey>;

/** Which of an entry's annotations a page keeps: those overlapping [from, to), in UTF-16
 * code units, either side open when it's left out. */
export type AnnotationFilter = { readonly from: number | undefined; readonly to: number | undefined };

/** What an annotation holds, its kind and that kind's data. */
export type AnnotationContent = z.output<typeof schemas.AnnotationContent>;
export type AnnotationKind = AnnotationContent["kind"];

/** Longest text a text annotation holds. */
export const MAX_ANNOTATION_TEXT = 2000;

/** Cards due now, then the new cards of as many new words as are left of today's allowance. */
export type Due = z.output<typeof schemas.Due>;

/** A language's cards to review: due now, and new cards that would come up today. */
export type CardCounts = Readonly<z.output<typeof schemas.CardCounts>>;

/** A card after a review: when it's due next. */
export type Reviewed = z.output<typeof schemas.Reviewed>;

/** The roles a user can be bound to (D1's role_binding); someone who signs up has none.
 * system: skolia.io's own accounts, the end-to-end tests' importer and the curated texts'. */
export const ROLE_NAMES = ["system"] as const;
export type RoleName = (typeof ROLE_NAMES)[number];

/** What a role lets its users do, granted in D1's role_permission. unlimited-rate: no rate
 * limits, such as on imports. */
export const PERMISSION_NAMES = ["unlimited-rate"] as const;
export type PermissionName = (typeof PERMISSION_NAMES)[number];

/** The signed-in user, with their roles, as GET /api/me sends them. */
export type User = z.output<typeof schemas.User>;

/** Who's signed in, as each request knows them: their roles are read only where they're needed. */
export type Identity = Omit<User, "roles">;

export type Version = z.output<typeof schemas.Version>;

export type ReaderConfig = z.output<typeof schemas.ReaderConfig>;

export type Config = z.output<typeof schemas.Config>;

export type ApiError = z.output<typeof schemas.ApiError>;
