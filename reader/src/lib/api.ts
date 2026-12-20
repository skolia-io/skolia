// skolia-api client, typed by the API's routes (AppType), and the lexicon's, typed by its
// own (lexicon-api/src/app.ts), which the API passes through at /api/lexicon/. The analysis
// is a blob the API passes through, typed by the Python schemas
// (lib/ts/schema.gen.ts); the API is ours, so it's trusted to match.
import { hc } from "hono/client";
import type { AppType } from "@skolia/api/app";
import type { AppType as LexiconApp, EntriesBody, FormAudio, SearchResultsBody } from "@skolia/lexicon/app";
import {
  ANNOTATION_PAGE,
  MAX_LOOKUP,
  type Annotation,
  CARD_PAGE,
  TAG_PAGE,
  isLang,
  lemmaParam,
  type AnnotationKey,
  type Card,
  type CardCounts,
  type CardId,
  type CardKey,
  type CardMade,
  type Config,
  type DocumentId,
  type DocumentKey,
  type TagKey,
  type Paginated,
  type Due,
  type DocumentSummary,
  type AvailableTag,
  type DocumentUpdate,
  type ImportRequest,
  type IngestOverview,
  type Lang,
  type LemmaId,
  type NewCardInput,
  type Rating,
  type ReadingListId,
  type ReadingList,
  type ReadingListDocument,
  type ReadingKey,
  type ReadingPosition,
  type ReadingNames,
  type Reviewed,
  type Settings,
  type User,
  type Word,
  type WordState,
} from "@skolia/shared/api";
import { allPages, type Cursor } from "@skolia/shared/page";
import { SCHEMA, type Blob, type Upos } from "@skolia/shared/schema";
import { ApiError } from "@skolia/shared/schemas";
import { describeApiError } from "./api-errors.ts";

const api = hc<AppType>("/").api;
const lexicon = hc<LexiconApp>("/api/lexicon").v1;

export interface Reading {
  lang: Lang;
  text: string;
  analysis: Blob;
}

async function failure(response: Response): Promise<Error> {
  const body: unknown = await response.json().catch(() => null);
  const structured = ApiError.safeParse(body);
  if (structured.success) return new Error(describeApiError(structured.data.error));
  // Older API deployments and the separate lexicon API still send a string.
  const legacy = body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : null;
  return new Error(legacy ?? `${response.status} ${response.statusText}`);
}

export async function currentUser(): Promise<User | null> {
  const response = await api.me.$get();
  if (response.status === 401) return null;
  if (!response.ok) throw await failure(response);
  return response.json();
}

async function auth(path: string, body: unknown): Promise<Response> {
  const response = await fetch(`/api/auth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await failure(response);
  return response;
}

export async function signIn(): Promise<void> {
  const response = await auth("sign-in/social", { provider: "google", callbackURL: location.href });
  const { url } = (await response.json()) as { url: string };
  location.assign(url);
}

export async function signOut(): Promise<void> {
  await auth("sign-out", {});
}

/** A 401 on a page of a list of the user's, for listOwn. */
class SignedOut extends Error {}

/** Every page of a list of the signed-in user's, or null when signed out. */
async function listOwn<T, K>(fetchPage: (after: Cursor<K> | undefined) => Promise<Paginated<T, K>>): Promise<readonly T[] | null> {
  try {
    return await allPages(fetchPage);
  } catch (error) {
    if (error instanceof SignedOut) return null;
    throw error;
  }
}

/** Which documents Explore lists. tags: kind:value, any of one kind, all of the kinds. */
export type DocumentQuery = {
  readonly lang: Lang | undefined;
  readonly title: string;
  readonly mine: boolean;
  readonly tags: readonly string[];
};

/** A page of the documents the query keeps, from the start or after a page's next. */
export async function listDocuments(
  { lang, title, mine, tags }: DocumentQuery,
  after?: Cursor<DocumentKey>,
): Promise<Paginated<DocumentSummary, DocumentKey>> {
  const response = await api.documents.$get({
    query: { after, lang, q: title.trim() || undefined, mine: mine ? "true" : undefined, tag: [...tags] },
  });
  if (!response.ok) throw await failure(response);
  return response.json();
}

/** The deployed version, which the build doesn't know (api/src/worker/main.ts VERSION). */
export async function getVersion(): Promise<string> {
  const response = await api.version.$get();
  if (!response.ok) throw await failure(response);
  return (await response.json()).version;
}

/** What the reader is set to do in this deployment (api/src/reader-config.ts). */
export async function getConfig(): Promise<Config> {
  const response = await api.config.$get();
  if (!response.ok) throw await failure(response);
  return response.json();
}

/** The tags that can be given. */
export function listTags(): Promise<readonly AvailableTag[]> {
  return allPages(async (after?: Cursor<TagKey>) => {
    const response = await api.tags.$get({ query: { after, limit: String(TAG_PAGE.max) } });
    if (!response.ok) throw await failure(response);
    return response.json();
  });
}

export async function getDocument(id: DocumentId): Promise<DocumentSummary> {
  const response = await api.documents[":id"].$get({ param: { id } });
  if (!response.ok) throw await failure(response);
  return response.json();
}

/** The document, after the API queues it again if it needs it (a newer analyser, a lost run). */
export async function refreshDocument(id: DocumentId): Promise<DocumentSummary> {
  const response = await api.documents[":id"].refresh.$post({ param: { id } });
  if (!response.ok) throw await failure(response);
  return response.json();
}

/** What analysis is doing: each language's analyser and the jobs finished most recently. */
export async function getIngest(): Promise<IngestOverview> {
  const response = await api.ingest.$get();
  if (!response.ok) throw await failure(response);
  return response.json();
}

/** The text as uploaded, to show before its analysis is ready. */
export async function getText(id: DocumentId): Promise<string> {
  const response = await api.documents[":id"].text.$get({ param: { id } });
  if (!response.ok) throw await failure(response);
  return response.text();
}

export async function importDocument(body: ImportRequest): Promise<DocumentSummary> {
  const response = await api.documents.$post({ json: body });
  if (!response.ok) throw await failure(response);
  return response.json();
}

export async function updateDocument(id: DocumentId, update: DocumentUpdate): Promise<DocumentSummary> {
  const response = await api.documents[":id"].$patch({ param: { id }, json: update });
  if (!response.ok) throw await failure(response);
  return response.json();
}

export async function deleteDocument(id: DocumentId): Promise<void> {
  const response = await api.documents[":id"].$delete({ param: { id } });
  if (!response.ok) throw await failure(response);
}

/** Every annotation of the entry the viewer sees for the text. */
export function listAnnotations(id: DocumentId): Promise<readonly Annotation[]> {
  return allPages(async (after?: Cursor<AnnotationKey>) => {
    const response = await api.documents[":id"].annotations.$get({
      param: { id },
      query: { after, limit: String(ANNOTATION_PAGE.max) },
    });
    if (!response.ok) throw await failure(response);
    return response.json();
  });
}

/** The reading by name. Older analysis schemas remain readable. */
export async function loadReading(id: DocumentId, names: ReadingNames): Promise<Reading | "unsupported"> {
  const doc = api.documents[":id"];
  const [text, analysis] = await Promise.all([
    doc.text.$get({ param: { id } }),
    doc.analysis[":name"].$get({ param: { id, name: names.analysis } }),
  ]);
  for (const response of [text, analysis]) if (!response.ok) throw await failure(response);
  const blob = (await analysis.json()) as Blob;
  if (blob.schema > SCHEMA || !isLang(blob.lang)) return "unsupported";
  return { lang: blob.lang, text: await text.text(), analysis: blob };
}

/** The start of the local day, which today's new cards count from. */
function dayStartOf(now: Date): string {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
}

/** Each language's cards due and new today. */
export async function cardCounts(now = new Date()): Promise<CardCounts[] | null> {
  const response = await api.me.cards.counts.$get({ query: { dayStart: dayStartOf(now) } });
  if (response.status === 401) return null;
  if (!response.ok) throw await failure(response);
  return response.json();
}

/** A language's cards to review. */
export async function dueCards(lang: Lang, now = new Date()): Promise<Due | null> {
  const response = await api.me.cards.due.$get({ query: { lang, dayStart: dayStartOf(now) } });
  if (response.status === 401) return null;
  if (!response.ok) throw await failure(response);
  // Hono's JSON type makes the entries' optional fields `| undefined`, which
  // exactOptionalPropertyTypes tells apart; it's the same JSON
  return (await response.json()) as Due;
}

export async function review(cardId: string, rating: Rating): Promise<Reviewed> {
  const json = { id: crypto.randomUUID(), cardId, rating, at: new Date().toISOString() };
  const response = await api.me.reviews.$post({ json });
  if (!response.ok) throw await failure(response);
  return response.json();
}

/** A card, or the one there was: the word's of its kind, or the sentence's at the blank. */
export async function makeCard(card: NewCardInput): Promise<CardMade> {
  const response = await api.me.cards.$post({ json: card });
  if (!response.ok) throw await failure(response);
  return response.json();
}

/** The user's cards from a text, by where their blanks start, or null when signed out. */
export function listTextCards(documentId: DocumentId): Promise<readonly Card[] | null> {
  return listOwn(async (after?: Cursor<CardKey>) => {
    const response = await api.me.cards.$get({ query: { documentId, after, limit: String(CARD_PAGE.max) } });
    if (response.status === 401) throw new SignedOut();
    if (!response.ok) throw await failure(response);
    return response.json();
  });
}

/** A word's cards, or null when signed out. */
export function listWordCards(lemmaId: LemmaId): Promise<readonly Card[] | null> {
  return listOwn(async (after?: Cursor<CardKey>) => {
    const response = await api.me.cards.$get({ query: { lemmaId, after, limit: String(CARD_PAGE.max) } });
    if (response.status === 401) throw new SignedOut();
    if (!response.ok) throw await failure(response);
    return response.json();
  });
}

/** A page of a language's cards, newest first. */
export async function listCards(lang: Lang, after?: Cursor<CardKey>): Promise<Paginated<Card, CardKey>> {
  const response = await api.me.cards.$get({ query: { lang, after } });
  if (!response.ok) throw await failure(response);
  return response.json();
}

/** Those of the words the user has, with their states, or null when signed out. */
export async function listWords(lemmaIds: readonly LemmaId[]): Promise<readonly Word[] | null> {
  const chunks = Array.from({ length: Math.ceil(lemmaIds.length / MAX_LOOKUP) }, (_, i) =>
    lemmaIds.slice(i * MAX_LOOKUP, (i + 1) * MAX_LOOKUP),
  );
  const found = await Promise.all(
    chunks.map(async (chunk) => {
      const response = await api.me.words.$get({ query: { lemmaId: [...chunk] } });
      if (response.status === 401) return null;
      if (!response.ok) throw await failure(response);
      return (await response.json()).words;
    }),
  );
  return found.some((words) => words === null) ? null : found.flatMap((words) => words ?? []);
}

/** known takes the word's cards out of reviews; learning puts them back. */
export async function setWordState(lemmaId: LemmaId, state: WordState): Promise<void> {
  const response = await api.me.words[":lemmaId"].$patch({ param: { lemmaId: lemmaParam(lemmaId) }, json: { state } });
  if (!response.ok) throw await failure(response);
}

/** Deletes a card of any kind, with its reviews. */
export async function deleteCard(cardId: CardId): Promise<void> {
  const response = await api.me.cards[":cardId"].$delete({ param: { cardId } });
  if (!response.ok) throw await failure(response);
}

export class LexiconVersionChanged extends Error {}

export async function getEntry(id: LemmaId, version: string | null): Promise<EntriesBody | null> {
  const response: Response = await lexicon.entries[":id"].$get(
    { param: { id: lemmaParam(id) }, query: version === null ? {} : { version } },
    { init: { credentials: "omit" } },
  );
  if (response.status === 404) {
    await response.body?.cancel();
    return null;
  }
  if (response.status === 409) throw new LexiconVersionChanged("The lexicon changed during lookup");
  if (!response.ok) throw await failure(response);
  return (await response.json()) as EntriesBody;
}

export async function getFormAudio(lang: Lang, form: string, upos: Upos, version: string | null): Promise<FormAudio> {
  const response: Response = await lexicon.lexicons[":lang"].forms[":form"].$get(
    { param: { lang, form: encodeURIComponent(form) }, query: { upos, ...(version === null ? {} : { version }) } },
    { init: { credentials: "omit" } },
  );
  if (response.status === 404) return { pronunciations: [], recordings: [] };
  if (response.status === 409) throw new LexiconVersionChanged("The lexicon changed during lookup");
  if (!response.ok) throw await failure(response);
  return (await response.json()) as FormAudio;
}

export async function searchLexicon(lang: Lang, q: string, version: string | null): Promise<SearchResultsBody> {
  const response: Response = await lexicon.lexicons[":lang"].search.$get(
    { param: { lang }, query: { q, ...(version === null ? {} : { version }) } },
    { init: { credentials: "omit" } },
  );
  if (response.status === 409) throw new LexiconVersionChanged("The lexicon changed during the search");
  if (!response.ok) throw await failure(response);
  return (await response.json()) as SearchResultsBody;
}

export async function getLexiconInfo(lang: Lang) {
  const response = await lexicon.lexicons[":lang"].$get({ param: { lang } }, { init: { cache: "no-store", credentials: "omit" } });
  if (!response.ok) throw await failure(response);
  return response.json();
}

export async function getSettings(): Promise<Settings> {
  const response = await api.me.settings.$get();
  if (!response.ok) throw await failure(response);
  // The client's JSON type reads textScaleByLang's missing languages as undefined
  return (await response.json()) as Settings;
}

export async function saveSettings(settings: Settings): Promise<void> {
  const response = await api.me.settings.$put({ json: settings });
  if (!response.ok) throw await failure(response);
}

/** Where the user was in the text, null if nowhere yet, or undefined when signed out. */
export async function getPosition(id: DocumentId): Promise<ReadingPosition | null | undefined> {
  const response = await api.me.positions[":id"].$get({ param: { id } });
  if (response.status === 401) return undefined;
  if (!response.ok) throw await failure(response);
  return (await response.json()).position;
}

export async function readingLists(): Promise<readonly ReadingList[]> {
  const response = await api.me["reading-lists"].$get();
  if (!response.ok) throw await failure(response);
  return (await response.json()).lists;
}
export async function createReadingList(name: string): Promise<ReadingListId> {
  const response = await api.me["reading-lists"].$post({ json: { name } });
  if (!response.ok) throw await failure(response);
  return (await response.json()).id;
}
export async function renameReadingList(listId: ReadingListId, name: string): Promise<void> {
  const response = await api.me["reading-lists"][":listId"].$patch({ param: { listId: String(listId) }, json: { name } });
  if (!response.ok) throw await failure(response);
}
export async function deleteReadingList(listId: ReadingListId): Promise<void> {
  const response = await api.me["reading-lists"][":listId"].$delete({ param: { listId: String(listId) } });
  if (!response.ok) throw await failure(response);
}
export async function readingListMemberships(id: DocumentId): Promise<readonly ReadingListId[]> {
  const response = await api.me["reading-list-memberships"][":id"].$get({ param: { id } });
  if (!response.ok) throw await failure(response);
  return (await response.json()).lists;
}
export async function addDocumentToReadingList(listId: ReadingListId, id: DocumentId): Promise<void> {
  const response = await api.me["reading-lists"][":listId"].documents[":id"].$put({ param: { listId: String(listId), id } });
  if (!response.ok) throw await failure(response);
}
export async function removeDocumentFromReadingList(listId: ReadingListId, id: DocumentId): Promise<void> {
  const response = await api.me["reading-lists"][":listId"].documents[":id"].$delete({ param: { listId: String(listId), id } });
  if (!response.ok) throw await failure(response);
}
export async function readingListDocuments(
  listId: ReadingListId,
  lang: Lang | undefined,
  after?: Cursor<ReadingKey>,
): Promise<Paginated<ReadingListDocument, ReadingKey>> {
  const response = await api.me["reading-lists"][":listId"].documents.$get({
    param: { listId: String(listId) },
    query: { after, ...(lang ? { lang } : {}) },
  });
  if (!response.ok) throw await failure(response);
  return response.json();
}

/** keepalive: the request outlives the page, for a save as it's hidden or closed. */
export async function putPosition(id: DocumentId, position: ReadingPosition, keepalive = false): Promise<void> {
  const response = await api.me.positions[":id"].$put({ param: { id }, json: position }, { init: { keepalive } });
  if (!response.ok) throw await failure(response);
}
