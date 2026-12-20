// Lexicon rows for tests, the lexicon's and the API's, written as infra/load-lexicon.py
// loads them.
import type { Lang, LemmaId } from "@skolia/shared/api";
import type { StoredAudio } from "../ports.ts";
import type { StoredEntry } from "@skolia/shared/schema";
import { sql } from "@skolia/util/sql";
import { prepare } from "@skolia/util/d1";
import { lexiconsOf, type LexiconBindings } from "../store.ts";
import { fold } from "../search.ts";

export { lexiconBinding, lexiconsOf, type LexiconBindings } from "../store.ts";

/** An entry as the lexicon builds it, with what a test leaves out empty. */
export type TestEntry = Pick<StoredEntry, "lemma_id" | "lemma" | "upos"> & Partial<Omit<StoredEntry, "lemma_id" | "lemma" | "upos">>;

/** A test entry with one sense, the gloss. */
export function glossed(lemmaId: LemmaId, gloss: string, more: Partial<StoredEntry> = {}): TestEntry {
  const last = lemmaId.lastIndexOf(":");
  const lemma = lemmaId.slice(lemmaId.indexOf(":") + 1, last);
  const upos = lemmaId.slice(last + 1);
  return { lemma_id: lemmaId, lemma, upos: upos as StoredEntry["upos"], senses: [{ gloss, tags: [] }], ...more };
}

/** Loads a lexicon version with its feature sets, by id, and makes it the one served: each
 * entry whole, and its relations as rows. */
export async function loadLexicon(
  env: LexiconBindings,
  lang: Lang,
  version: string,
  entries: readonly TestEntry[],
  featureSets: readonly Record<string, string>[] = [],
  /** Each entry's frequency for search_key.zipf, by lemma id; 0 when not given. */
  zipf: Readonly<Partial<Record<string, number>>> = {},
): Promise<void> {
  const db = lexiconsOf(env)[lang];
  const whole = entries.map((e): StoredEntry => ({
    grammar: {},
    senses: [],
    relations: [],
    paradigms: [],
    frames: [],
    ...e,
  }));
  await db.batch([
    ...whole.map((e) =>
      prepare(
        db,
        sql`INSERT INTO entry (lemma_id, version, lemma, upos, data, lemma_lower, sense_count)
              VALUES ${sql.tuple([e.lemma_id, version, e.lemma, e.upos, JSON.stringify(e), e.lemma.toLowerCase(), e.senses.length])}`,
      ),
    ),
    ...whole.flatMap((e) =>
      e.relations.map(({ kind, lemma, lemma_id, ...data }, ord) =>
        prepare(
          db,
          sql`INSERT INTO relation (source_id, version, ord, target_lemma, target_id, kind, data) VALUES ${sql.tuple([
            e.lemma_id,
            version,
            ord,
            lemma,
            lemma_id ?? null,
            kind,
            JSON.stringify(data),
          ])}`,
        ),
      ),
    ),
    ...whole.flatMap((e) =>
      [...new Set([e.lemma, e.canonical ?? e.lemma].map(fold))].map((key) =>
        prepare(
          db,
          sql`INSERT INTO search_key (key, version, lemma_id, zipf) VALUES ${sql.tuple([key, version, e.lemma_id, zipf[e.lemma_id] ?? 0])}`,
        ),
      ),
    ),
    ...featureSets.flatMap((set, id) =>
      Object.entries(set).map(([feature, value]) =>
        prepare(db, sql`INSERT INTO featureset (version, id, feature, value) VALUES ${sql.tuple([version, id, feature, value])}`),
      ),
    ),
    prepare(db, sql`INSERT INTO loaded (id, version) VALUES (1, ${version}) ON CONFLICT (id) DO UPDATE SET version = excluded.version`),
  ]);
}

/** A spelling's audio, filed under a part of speech ("" for Commons' recordings of it). */
export type TestAudio = readonly [form: string, upos: string, audio: Partial<StoredAudio>];

/** Files each spelling's audio in a lexicon version, as the build does. */
export async function loadAudio(env: LexiconBindings, lang: Lang, version: string, audio: readonly TestAudio[]): Promise<void> {
  const db = lexiconsOf(env)[lang];
  await db.batch(
    audio.map(([form, upos, { pronunciations = [], recordings = [] }]) =>
      prepare(
        db,
        sql`INSERT INTO form_pronunciation (form, upos, version, data)
              VALUES ${sql.tuple([form, upos, version, JSON.stringify({ pronunciations, recordings })])}`,
      ),
    ),
  );
}

/** Empties every language's lexicon. */
/** A prefix's ranked entries, as the build lists a prefix many keys start with. */
export async function loadSearchPrefix(
  env: LexiconBindings,
  lang: Lang,
  version: string,
  prefix: string,
  ranked: readonly { readonly key: string; readonly lemma_id: string; readonly zipf: number }[],
): Promise<void> {
  const db = lexiconsOf(env)[lang];
  await db.batch(
    ranked.map((row, rank) =>
      prepare(
        db,
        sql`INSERT INTO search_prefix (prefix, version, rank, key, lemma_id, zipf) VALUES ${sql.tuple([prefix, version, rank, row.key, row.lemma_id, row.zipf])}`,
      ),
    ),
  );
}

export async function clearLexicons(env: LexiconBindings): Promise<void> {
  for (const db of Object.values(lexiconsOf(env))) {
    await db.batch(
      ["entry", "relation", "featureset", "form_pronunciation", "search_key", "search_prefix", "loaded"].map((t) =>
        prepare(db, sql`DELETE FROM ${sql.id(t)}`),
      ),
    );
  }
}
