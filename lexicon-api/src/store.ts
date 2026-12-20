import * as z from "zod";
import { LANGS, UPOS, langOf, parseLemmaId, type FeatureSets, type Lang, type LemmaId, type Lookup } from "@skolia/shared/api";
import type { Entry, Relation, StoredEntry, Upos } from "@skolia/shared/schema";
import { sql, type Sql } from "@skolia/util/sql";
import { prepare } from "@skolia/util/d1";
import * as schemas from "@skolia/shared/schemas";
import {
  MAX_HOMOGRAPHS,
  MAX_INCOMING,
  NOTHING_MORE,
  type FormAudio,
  type Found,
  type Include,
  type Incoming,
  SEARCH_PREFIX_TOP,
  SEARCH_WINDOW,
  type Lexicon,
  type SearchResult,
  type StoredAudio,
} from "./ports.ts";
import { characterReadings, charactersOf, wordReadings } from "./readings.ts";
import { PREFIX_END, fold } from "./search.ts";

const EntryRow = z.object({ data: z.string() });

const IncomingRow = z.object({
  sourceId: schemas.LemmaId,
  sourceLemma: z.string(),
  kind: z.string(),
  data: z.string(),
});

const FeatureRow = z.object({ id: z.number().int(), feature: z.string(), value: z.string() });

const LoadedRow = z.object({ version: z.string() });

/** Each language's lexicon database, skolia-lexicon-{lang}[-env], bound as LEXICON_{LANG}
 * (lexicon-api/wrangler.jsonc). */
export type LexiconBindings = { [L in Lang as `LEXICON_${Uppercase<L>}`]: D1Database };

export function lexiconBinding(lang: Lang): keyof LexiconBindings {
  return `LEXICON_${lang.toUpperCase() as Uppercase<Lang>}`;
}

export function lexiconsOf(env: LexiconBindings): Record<Lang, D1Database> {
  return Object.fromEntries(LANGS.map((lang) => [lang, env[lexiconBinding(lang)]])) as Record<Lang, D1Database>;
}

/** For a word the lexicon has only under other parts of speech, the ones a dictionary
 * files a word with this UPOS under, most likely first: an auxiliary is a verb to
 * Wiktionary (must, AUX: the verb, not the noun a must). Subordinators aren't listed: the
 * most senses pick better than any fixed order (because is a conjunction, before and until
 * prepositions). */
const CLOSEST_UPOS: Partial<Record<Upos, readonly Upos[]>> = {
  AUX: ["VERB"],
  PROPN: ["NOUN"],
  NOUN: ["PROPN"],
  DET: ["PRON", "ADJ"],
  PRON: ["DET"],
  PART: ["ADV"],
};

const AudioRow = z.object({ form: z.string(), upos: z.string(), data: z.string() });

const Candidate = z.object({ lemma_id: schemas.LemmaId, upos: z.enum(UPOS), sense_count: z.number() });

const KeyRow = z.object({ key: z.string(), lemma_id: schemas.LemmaId, zipf: z.number().int() });

const ListedRow = z.object({ lemma_id: schemas.LemmaId, canonical: z.string().nullable(), gloss: z.string().nullable() });

const NONE: Found = { entries: [], related: [], incoming: new Map(), featureSets: null };

/** Which entries to look up: by id, or every entry with the spelling. */
type Selector = { readonly ids: readonly LemmaId[] } | { readonly lemma: string };

/** Each language's lexicon database, loaded by infra/load-lexicon.py from the same build
 * as the offline lexicon, into a database of the build's own. Its JSON is ours, so it's
 * trusted to match. It's never written once loaded, so a session can start at any replica
 * (first-unconstrained). */
export class D1Lexicon implements Lexicon {
  private readonly dbs: Record<Lang, D1DatabaseSession>;

  constructor(dbs: Record<Lang, D1Database>, constraint: D1SessionConstraint = "first-unconstrained") {
    this.dbs = Object.fromEntries(LANGS.map((lang) => [lang, dbs[lang].withSession(constraint)])) as Record<Lang, D1DatabaseSession>;
  }

  async served(lang: Lang): Promise<string | null> {
    const row = await prepare(this.dbs[lang], QUERIES.served()).first();
    return row === null ? null : LoadedRow.parse(row).version;
  }

  async byIds(lang: Lang, version: string, ids: readonly LemmaId[], include: Include): Promise<Found> {
    return await this.#find(this.dbs[lang], version, { ids }, include);
  }

  /** The form's audio and readings: its characters' rows are sought with its own
   * (charactersOf), so that a form without a pronunciation can have its characters'. */
  async formAudio(lang: Lang, version: string, form: string, upos: Upos): Promise<FormAudio> {
    const spellings = spellingsOf(form);
    const characters = charactersOf(lang, form);
    const { results } = await prepare(this.dbs[lang], QUERIES.formAudio(version, [...new Set([...spellings, ...characters])])).all();
    const rows = results.map((row) => AudioRow.parse(row));
    const audio = audioOf(spellings, rows, upos);
    const readings =
      audio.pronunciations.length > 0
        ? wordReadings(lang, form, audio.pronunciations)
        : characterReadings(lang, form, (character) => audioOf([character], rows, upos).pronunciations[0]?.pinyin);
    return readings === null ? audio : { ...audio, readings };
  }

  async resolve(lang: Lang, version: string, id: LemmaId, include: Include): Promise<Found> {
    const exact = await this.byIds(lang, version, [id], include);
    if (exact.entries.length > 0) return exact;

    const db = this.dbs[lang];
    const { lemma, upos } = parseLemmaId(id);
    const lower = lemma.toLowerCase();
    if (lower !== lemma) {
      const loweredId = schemas.LemmaId.safeParse(`${lang}:${lower}:${upos}`).data;
      if (loweredId !== undefined && (await prepare(db, QUERIES.withSenses(version, loweredId)).first()) !== null) {
        return this.byIds(lang, version, [loweredId], include);
      }
    }

    const { results } = await prepare(db, QUERIES.candidates(version, lemma)).all();
    const candidates = results.map((row) => Candidate.parse(row));
    const closest = CLOSEST_UPOS[upos] ?? [];
    const preferred = closest.map((pos) => candidates.find((row) => row.upos === pos)).find((row) => row !== undefined);
    const fallback = preferred ?? candidates[0];
    if (fallback !== undefined) return this.byIds(lang, version, [fallback.lemma_id], include);
    if (lower === lemma) return NONE;

    const row = await prepare(db, QUERIES.lowercase(version, lower)).first();
    return row === null ? NONE : this.byIds(lang, version, [schemas.LemmaId.parse(row.lemma_id)], include);
  }

  async byLemma(lang: Lang, version: string, lemma: string, include: Include): Promise<Found> {
    return await this.#find(this.dbs[lang], version, { lemma }, include);
  }

  async search(lang: Lang, version: string, query: string, limit: number): Promise<readonly SearchResult[]> {
    const folded = fold(query);
    if (folded === "") return [];
    const db = this.dbs[lang];
    // A prefix more keys start with than the window holds has the build's ranked list: those
    // and the keys spelt as the query, and the window reads none
    const [listedPrefix, exact, window] = await db.batch([
      prepare(db, QUERIES.searchPrefix(version, folded)),
      prepare(db, QUERIES.searchExact(version, folded)),
      prepare(db, QUERIES.search(version, folded)),
    ]);
    const parsed = (result: D1Result | undefined) => (result?.results ?? []).map((row) => KeyRow.parse(row));
    const prefixed = parsed(listedPrefix);
    const found = prefixed.length === 0 ? parsed(window) : [...parsed(exact), ...prefixed];
    const typed = query.trim().toLowerCase();
    const keys = found.map(({ key, lemma_id, zipf }) => ({ key, zipf, id: lemma_id, ...parseLemmaId(lemma_id) }));
    const rank = (row: (typeof keys)[number]) => [
      row.lemma.toLowerCase() === typed ? 0 : 1,
      row.key === folded ? 0 : 1,
      row.upos === "PROPN" ? 1 : 0,
      -row.zipf,
      row.lemma.length,
    ];
    const best = new Map<LemmaId, (typeof keys)[number]>();
    for (const row of keys) {
      const seen = best.get(row.id);
      if (seen === undefined || compareRanks(rank(row), rank(seen)) < 0) best.set(row.id, row);
    }
    const ranked = [...best.values()].sort((a, b) => compareRanks(rank(a), rank(b)) || (a.id < b.id ? -1 : 1)).slice(0, limit);
    if (ranked.length === 0) return [];
    const ids = ranked.map((row) => row.id);
    const [listed, audio] = await db.batch([
      prepare(db, QUERIES.listed(version, ids)),
      prepare(db, QUERIES.formAudio(version, [...new Set(ranked.map((row) => row.lemma))])),
    ]);
    const entries = new Map((listed?.results ?? []).map((row) => [ListedRow.parse(row).lemma_id, ListedRow.parse(row)]));
    const rows = (audio?.results ?? []).map((row) => AudioRow.parse(row));
    return ranked.flatMap((row) => {
      const entry = entries.get(row.id);
      return entry === undefined
        ? []
        : [
            {
              lemmaId: row.id,
              lemma: row.lemma,
              canonical: entry.canonical,
              upos: row.upos,
              gloss: entry.gloss,
              pronunciation: audioOf([row.lemma], rows, row.upos).pronunciations[0] ?? null,
            },
          ];
    });
  }

  /** What the API's cards show: the entries, each language's from the version it serves.
   * Ids it doesn't have are left out. */
  async entries(ids: readonly LemmaId[]): Promise<Lookup> {
    const found = await Promise.all(
      LANGS.map(async (lang) => {
        const wanted = ids.filter((id) => langOf(id) === lang);
        const version = wanted.length === 0 ? null : await this.served(lang);
        return { lang, ...(version === null ? NONE : await this.byIds(lang, version, wanted, NOTHING_MORE)) };
      }),
    );
    return {
      entries: found.flatMap((f) => f.entries),
      featureSets: Object.fromEntries(found.flatMap((f) => (f.featureSets === null ? [] : [[f.lang, f.featureSets]]))),
    };
  }

  async #find(db: D1DatabaseSession, version: string, selector: Selector, include: Include): Promise<Found> {
    const asked = await entriesOf(db, version, selector);
    if (asked.length === 0) return NONE;
    const have = new Set(asked.map((e) => e.lemma_id));
    const targetIds = include.related
      ? [
          ...new Set(
            asked
              .flatMap((e) => e.relations.flatMap((r) => (r.lemma_id === undefined ? [] : [schemas.LemmaId.parse(r.lemma_id)])))
              .filter((id) => !have.has(id)),
          ),
        ]
      : [];
    const [related, incoming] = await Promise.all([
      targetIds.length === 0 ? [] : entriesOf(db, version, { ids: targetIds }),
      include.incoming
        ? incomingOf(
            db,
            version,
            [...have].map((id) => schemas.LemmaId.parse(id)),
          )
        : new Map<LemmaId, Incoming>(),
    ]);
    const used = new Set([...asked, ...related].flatMap((e) => e.paradigms.flatMap((p) => p.forms.flatMap(([, sets]) => sets))));
    return { entries: asked, related, incoming, featureSets: used.size === 0 ? null : await featureSets(db, version, used) };
  }
}

function compareRanks(a: readonly number[], b: readonly number[]): number {
  return a.reduce((order, value, i) => order || value - (b[i] ?? 0), 0);
}

/** The feature sets of version with these ids. */
async function featureSets(db: D1DatabaseSession, version: string, ids: ReadonlySet<number>): Promise<FeatureSets> {
  const { results } = await prepare(db, QUERIES.featureSets(version, [...ids])).all();
  // A UD feature set: its features are whatever the language's rows name
  const sets: Record<number, Record<string, string>> = {};
  for (const row of results) {
    const { id, feature, value } = FeatureRow.parse(row);
    (sets[id] ??= {})[feature] = value;
  }
  return sets as FeatureSets;
}

/** A form's spellings to look up: as written, then lowercased (a sentence's first word). */
function spellingsOf(form: string): readonly string[] {
  return [...new Set([form, form.toLowerCase()])];
}

/** A form's audio from its spellings' rows (QUERIES.formAudio), as the build files them: by
 * part of speech, and Commons' recordings of a spelling under none (upos ""). The
 * pronunciations are those filed under upos or the closest other part of speech (be as
 * AUX is Wiktionary's verb), the spelling as written before lowercased, and failing that
 * under any part of speech. The recordings are the ones filed with those pronunciations,
 * since a homograph's would be wrong (the noun lead, /lɛd/, has none; the verb's, /liːd/,
 * would mislead). A form with no pronunciation is matched the same way by its
 * recordings, and one with neither gets Commons'. */
export function audioOf(spellings: readonly string[], rows: readonly z.output<typeof AudioRow>[], upos: Upos): StoredAudio {
  const bySpelling = spellings.map(
    (spelling) => new Map(rows.filter((row) => row.form === spelling).map((row) => [row.upos, JSON.parse(row.data) as StoredAudio])),
  );
  const closest = [upos, ...(CLOSEST_UPOS[upos] ?? [])];
  function find(field: keyof StoredAudio): StoredAudio | undefined {
    const filed = bySpelling.flatMap((byPos) => closest.flatMap((pos) => byPos.get(pos) ?? []));
    const any = bySpelling.flatMap((byPos) => [...byPos].flatMap(([pos, audio]) => (pos === "" ? [] : [audio])));
    return [...filed, ...any].find((audio) => audio[field].length > 0);
  }
  const spoken = find("pronunciations");
  const heard = (spoken ?? find("recordings"))?.recordings ?? [];
  const commons = bySpelling.map((byPos) => byPos.get("")?.recordings ?? []).find((audio) => audio.length > 0) ?? [];
  return { pronunciations: spoken?.pronunciations ?? [], recordings: heard.length > 0 ? heard : commons };
}

/** The selector's entries' ids in version: a list, or a subquery that seeks entry_lemma. */
function idsOf(version: string, selector: Selector): Sql {
  return "ids" in selector ? sql.tuple(selector.ids) : QUERIES.spelt(version, selector.lemma);
}

/** The lexicon's queries, each a seek of an index (lexicon.workerd.test.ts checks their
 * plans). ids: a list, or the subquery spelt makes. */
export const QUERIES = {
  /** The ids of the entries spelt lemma, MAX_HOMOGRAPHS at most: entry_lemma. */
  spelt: (version: string, lemma: string) =>
    sql`(SELECT lemma_id FROM entry WHERE lemma = ${lemma} AND version = ${version}
       ORDER BY lemma_id LIMIT ${MAX_HOMOGRAPHS})`,
  formAudio: (version: string, forms: readonly string[]) =>
    sql`SELECT form, upos, data FROM form_pronunciation WHERE form IN ${sql.tuple(forms)} AND version = ${version}
        ORDER BY form, upos`,
  withSenses: (version: string, id: LemmaId) =>
    sql`SELECT lemma_id FROM entry WHERE lemma_id = ${id} AND version = ${version} AND sense_count > 0`,
  candidates: (version: string, lemma: string) =>
    sql`SELECT lemma_id, upos, sense_count FROM entry WHERE lemma = ${lemma} AND version = ${version}
        AND sense_count > 0 ORDER BY sense_count DESC, lemma_id LIMIT ${MAX_HOMOGRAPHS}`,
  lowercase: (version: string, lemma: string) =>
    sql`SELECT lemma_id FROM entry WHERE lemma_lower = ${lemma} AND version = ${version}
        AND sense_count > 0 ORDER BY sense_count DESC, lemma_id LIMIT 1`,
  /** The entries, each whole, as lexicon/entry.py built it. */
  entries: (version: string, ids: Sql) => sql`SELECT data FROM entry WHERE version = ${version} AND lemma_id IN ${ids} ORDER BY lemma_id`,
  /** The relations pointing at an entry, MAX_INCOMING and one more: relation_target. */
  incoming: (version: string, id: string) =>
    sql`SELECT relation.source_id AS sourceId, source.lemma AS sourceLemma, relation.kind, relation.data
       FROM relation
       JOIN entry AS source ON source.lemma_id = relation.source_id AND source.version = relation.version
       WHERE relation.target_id = ${id} AND relation.version = ${version}
       ORDER BY relation.source_id LIMIT ${MAX_INCOMING + 1}`,
  featureSets: (version: string, ids: readonly number[]) =>
    sql`SELECT id, feature, value FROM featureset WHERE version = ${version} AND id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`,
  served: () => sql`SELECT version FROM loaded`,
  /** The keys that start with a folded prefix, SEARCH_WINDOW at most, in key order: a range of
   * search_key's primary key, which holds what ranking needs, so no entry is read. */
  search: (version: string, folded: string) =>
    sql`SELECT key, lemma_id, zipf FROM search_key
       WHERE key >= ${folded} AND key < ${folded + PREFIX_END} AND version = ${version}
       ORDER BY key
       LIMIT CASE WHEN EXISTS (SELECT 1 FROM search_prefix WHERE prefix = ${folded} AND version = ${version})
         THEN 0 ELSE ${SEARCH_WINDOW} END`,
  /** The keys spelt as the query, which a prefix's ranked entries leave out. */
  searchExact: (version: string, folded: string) =>
    sql`SELECT key, lemma_id, zipf FROM search_key WHERE key = ${folded} AND version = ${version}`,
  /** A prefix's ranked entries, when the build listed them (lexicon/search.py prefixes). */
  searchPrefix: (version: string, folded: string) =>
    sql`SELECT key, lemma_id, zipf FROM search_prefix
       WHERE prefix = ${folded} AND version = ${version}
       ORDER BY rank LIMIT ${SEARCH_PREFIX_TOP}`,
  /** What a search lists of each entry it found. */
  listed: (version: string, ids: readonly LemmaId[]) =>
    sql`SELECT lemma_id, data ->> '$.canonical' AS canonical, data ->> '$.senses[0].gloss' AS gloss
       FROM entry WHERE version = ${version} AND lemma_id IN ${sql.tuple(ids)}`,
};

/** The selector's entries of version, by id, each with its lemma's audio as formAudio
 * finds a form's: one formAudio seek per entry, in one batch. */
async function entriesOf(db: D1DatabaseSession, version: string, selector: Selector): Promise<Entry[]> {
  const { results } = await prepare(db, QUERIES.entries(version, idsOf(version, selector))).all();
  const stored = results.map((row) => JSON.parse(EntryRow.parse(row).data) as StoredEntry);
  if (stored.length === 0) return [];
  const audio = await db.batch(stored.map((entry) => prepare(db, QUERIES.formAudio(version, spellingsOf(entry.lemma)))));
  return stored.map((entry, i) => ({
    ...entry,
    ...audioOf(
      spellingsOf(entry.lemma),
      (audio[i]?.results ?? []).map((row) => AudioRow.parse(row)),
      entry.upos,
    ),
  }));
}

/** The relations of version pointing at each entry, by source id, MAX_INCOMING at most:
 * one statement per entry, each a seek of relation_target that stops at its limit, so an
 * entry that thousands of words point at costs no more than one that few do. */
async function incomingOf(db: D1DatabaseSession, version: string, ids: readonly LemmaId[]): Promise<Map<LemmaId, Incoming>> {
  const results = await db.batch(ids.map((id) => prepare(db, QUERIES.incoming(version, id))));
  return new Map(
    ids.map((id, i) => {
      const rows = (results[i]?.results ?? []).map((row) => IncomingRow.parse(row));
      return [id, { relations: rows.slice(0, MAX_INCOMING).map(incoming), truncated: rows.length > MAX_INCOMING }];
    }),
  );
}

/** An incoming relation, from its source: lemma and lemma_id are the source's, and the
 * rest is as the source has it (zgolić's derived-from golić is golić's incoming
 * derived-from zgolić, how: perfective). */
function incoming(edge: z.output<typeof IncomingRow>): Relation {
  return schemas.Relation.parse({
    ...(JSON.parse(edge.data) as object),
    kind: edge.kind,
    lemma: edge.sourceLemma,
    lemma_id: edge.sourceId,
  });
}
