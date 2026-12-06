import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CARD_PAGE,
  MATURE_DAYS,
  MAX_CARDS,
  MAX_LOOKUP,
  MAX_NEW_PER_DAY,
  lemmaParam,
  type Card,
  type CardCounts,
  type CardKey,
  type DocumentId,
  type Due,
  type Lang,
  type LemmaId,
  type NewClozeInput,
  type Rating,
  type Reviewed,
  type ReviewRequestInput,
  type Settings,
  type WordState,
} from "@skolia/shared/api";
import { allPages, type Cursor } from "@skolia/shared/page";
import type { StoredEntry } from "@skolia/shared/schema";
import {
  ALICE,
  NOW,
  client,
  importSentences,
  glossed,
  loadLexicon,
  local,
  raw,
  refusesBadPages,
  setup,
  useLocal,
  walk,
  type App,
} from "./testing/app.ts";
import { body, expectStatus } from "@skolia/util/responses";

useLocal();

const DAY_START = "2026-11-03T23:00:00.000Z";

async function signedIn(): Promise<Headers> {
  return local.signIn((await local.signUp(ALICE)).id);
}

async function due(app: App, headers: Headers, lang: Lang, { dayStart = DAY_START }: { dayStart?: string } = {}): Promise<Due> {
  // Hono's JSON type makes the entries' optional fields `| undefined`; it's the same JSON
  return (await body("due", client(app, headers).me.cards.due.$get({ query: { lang, dayStart } }))) as Due;
}

function counts(app: App, headers: Headers): Promise<CardCounts[]> {
  return body("counts", client(app, headers).me.cards.counts.$get({ query: { dayStart: DAY_START } }));
}

/** Counts for a language with words and nothing to review today. */
function none(lang: Lang): CardCounts {
  return { lang, due: 0, new: 0 };
}

/** The cards' words and kinds, sorted: cards made at the same time come in no set order. */
function wordsAndKinds(cards: readonly { readonly lemmaIds: readonly LemmaId[]; readonly kind: string }[]) {
  return cards.map((c) => [c.lemmaIds.join(" "), c.kind]).sort();
}

/** A sentence n hundred characters into a text. */
function sentenceAt(n: number) {
  return { sentence: "Widzę psa.", sentenceStart: n * 100 };
}

/** A cloze card's data for psa in the sentence n hundred characters into the text. */
function clozeAt(documentId: DocumentId, n: number): NewClozeInput {
  return { ...sentenceAt(n), documentId, blankStart: n * 100 + 6, blankEnd: n * 100 + 9, feats: { Case: "Acc" }, caseReason: null };
}

function postCloze(app: App, headers: Headers, lemmaId: LemmaId, data: NewClozeInput) {
  return client(app, headers).me.cards.$post({ json: { kind: "cloze", lemmaId, data } });
}

/** A cloze card for the lemma, n hundred characters into a text the user imports. */
async function makeCloze(app: App, headers: Headers, lemmaId: LemmaId, n: number) {
  const documentId = await importSentences(app, headers, [sentenceAt(n)]);
  return body("cloze", postCloze(app, headers, lemmaId, clozeAt(documentId, n)), 201);
}

function makeCard(app: App, headers: Headers | undefined, lemmaId: LemmaId, kind: "recognition" | "production") {
  return client(app, headers).me.cards.$post({ json: { kind, lemmaId } });
}

/** Makes the word's recognition and production cards, as the reader's + does. */
async function learn(app: App, headers: Headers, lemmaId: LemmaId): Promise<void> {
  for (const kind of ["recognition", "production"] as const) await body(`${lemmaId} ${kind}`, makeCard(app, headers, lemmaId, kind), 201);
}

/** Every card of the language, a page of limit at a time. */
function listCards(app: App, headers: Headers, lang: Lang, limit = CARD_PAGE.max) {
  return walk(limit, (after?: Cursor<CardKey>) =>
    body("cards", client(app, headers).me.cards.$get({ query: { lang, after, limit: String(limit) } })),
  );
}

/** Every card of the word, newest first. */
function wordCards(app: App, headers: Headers, lemmaId: LemmaId): Promise<readonly Card[]> {
  return allPages((after?: Cursor<CardKey>) => body("word's cards", client(app, headers).me.cards.$get({ query: { lemmaId, after } })));
}

function setState(app: App, headers: Headers | undefined, lemmaId: LemmaId, state: WordState) {
  return client(app, headers).me.words[":lemmaId"].$patch({ param: { lemmaId: lemmaParam(lemmaId) }, json: { state } });
}

/** Marks the word, as Review's Known does. */
async function markWord(app: App, headers: Headers, lemmaId: LemmaId, state: WordState): Promise<void> {
  assert.equal((await setState(app, headers, lemmaId, state)).status, 204);
}

function words(app: App, headers: Headers | undefined, lemmaIds: readonly LemmaId[]) {
  return client(app, headers).me.words.$get({ query: { lemmaId: [...lemmaIds] } });
}

/** The user's words of these, by lemma id. */
async function wordsOf(app: App, headers: Headers, lemmaIds: readonly LemmaId[]) {
  const { words: found } = await body("words", words(app, headers, lemmaIds));
  return [...found].sort((a, b) => a.lemmaId.localeCompare(b.lemmaId));
}

function deleteCard(app: App, headers: Headers | undefined, cardId: string) {
  return client(app, headers).me.cards[":cardId"].$delete({ param: { cardId } });
}

function review(app: App, headers: Headers | undefined, json: ReviewRequestInput) {
  return client(app, headers).me.reviews.$post({ json });
}

const DEFAULT_SETTINGS: Settings = { newLemmasPerDay: 20, rubyOverWords: false, textScale: 1, textScaleByLang: {} };

function saveSettings(app: App, headers: Headers, settings: Partial<Settings>) {
  return client(app, headers).me.settings.$put({ json: { ...DEFAULT_SETTINGS, ...settings } });
}

function answer(cardId: string, rating: Rating, at = NOW): ReviewRequestInput {
  return { id: crypto.randomUUID(), cardId, rating, at };
}

test("a word's recognition and production cards are new and due now, with its lexicon entry, and one of each is made", async () => {
  const app = setup();
  const headers = await signedIn();
  await loadLexicon(
    "pl",
    "lex/1",
    [glossed("pl:pies:NOUN", "dog", { paradigms: [{ homonym: "", forms: [["psa", [1]]] }] })],
    [{ Case: "Nom" }, { Case: "Gen" }],
  );
  await learn(app, headers, "pl:pies:NOUN");
  const { cardId } = await body("again", makeCard(app, headers, "pl:pies:NOUN", "recognition"), 200);
  await learn(app, headers, "pl:kot:NOUN");
  const { cards, newLeft, featureSets } = await due(app, headers, "pl");
  assert.equal(newLeft, 20);
  assert.deepEqual(featureSets, { "1": { Case: "Gen" } });
  assert.deepEqual(cards.map((c) => [c.lemmaIds, c.kind, c.isNew, c.entries.map((e) => e.senses[0]?.gloss)]).sort(), [
    [["pl:kot:NOUN"], "production", true, []],
    [["pl:kot:NOUN"], "recognition", true, []],
    [["pl:pies:NOUN"], "production", true, ["dog"]],
    [["pl:pies:NOUN"], "recognition", true, ["dog"]],
  ]);
  // Made at the same time, recognition first
  assert.deepEqual(
    cards.map((c) => c.kind),
    ["recognition", "recognition", "production", "production"],
  );
  assert.equal(cards.find((c) => c.kind === "recognition" && c.lemmaIds[0] === "pl:pies:NOUN")?.id, cardId);
  assert.deepEqual((await wordCards(app, headers, "pl:pies:NOUN")).map((c) => [c.kind, c.state]).sort(), [
    ["production", "learning"],
    ["recognition", "learning"],
  ]);
});

test("counts omit languages without cards but include cards scheduled for later", async () => {
  const app = setup();
  const headers = await signedIn();
  assert.deepEqual(await counts(app, headers), []);
  await learn(app, headers, "pl:pies:NOUN");
  for (const card of (await due(app, headers, "pl")).cards) {
    await body("review", review(app, headers, answer(card.id, 4)));
  }
  assert.deepEqual(await counts(app, headers), [none("pl")]);
});

test("a known card isn't reviewed, and learning puts it back where it was in its schedule", async () => {
  const app = setup();
  const headers = await signedIn();
  await learn(app, headers, "pl:pies:NOUN");
  await learn(app, headers, "pl:kot:NOUN");
  await markWord(app, headers, "pl:kot:NOUN", "known");
  assert.equal((await due(app, headers, "pl")).cards.length, 2);
  const [recognition] = (await due(app, headers, "pl")).cards;
  assert.ok(recognition);
  await body("review", review(app, headers, answer(recognition.id, 1)));
  const later = setup({ at: "2026-11-04T00:30:00Z" });
  const pies = async () => (await due(later, headers, "pl")).cards.map((c) => [c.id, c.kind, c.isNew]);
  const before = await pies();
  assert.equal(before.length, 2);
  await markWord(app, headers, "pl:pies:NOUN", "known");
  assert.deepEqual(await pies(), []);
  assert.deepEqual(await counts(later, headers), [none("pl")]);
  assert.deepEqual(
    (await wordCards(app, headers, "pl:pies:NOUN")).map((c) => c.state),
    ["known", "known"],
  );
  await markWord(app, headers, "pl:pies:NOUN", "learning");
  assert.deepEqual(await pies(), before);
});

test("a word keeps its state once its cards are deleted, and says how many it has", async () => {
  const app = setup();
  const headers = await signedIn();
  await learn(app, headers, "pl:pies:NOUN");
  await learn(app, headers, "pl:kot:NOUN");
  await markWord(app, headers, "pl:pies:NOUN", "known");
  for (const card of await wordCards(app, headers, "pl:pies:NOUN")) await expectStatus("deletes", deleteCard(app, headers, card.id), 204);
  assert.deepEqual(await wordsOf(app, headers, ["pl:pies:NOUN", "pl:kot:NOUN", "pl:dom:NOUN"]), [
    { lemmaId: "pl:kot:NOUN", state: "learning", cards: 2 },
    { lemmaId: "pl:pies:NOUN", state: "known", cards: 0 },
  ]);
  assert.deepEqual(await wordsOf(app, headers, ["pl:dom:NOUN"]), []);
});

test("a known word learnt again has its new cards reviewed", async () => {
  const app = setup();
  const headers = await signedIn();
  await learn(app, headers, "pl:pies:NOUN");
  await markWord(app, headers, "pl:pies:NOUN", "known");
  for (const card of await wordCards(app, headers, "pl:pies:NOUN")) await expectStatus("deletes", deleteCard(app, headers, card.id), 204);
  await learn(app, headers, "pl:pies:NOUN");
  assert.deepEqual((await due(app, headers, "pl")).cards, []);
  await markWord(app, headers, "pl:pies:NOUN", "learning");
  assert.deepEqual(wordsAndKinds((await due(app, headers, "pl")).cards), [
    ["pl:pies:NOUN", "production"],
    ["pl:pies:NOUN", "recognition"],
  ]);
  assert.deepEqual(await wordsOf(app, headers, ["pl:pies:NOUN"]), [{ lemmaId: "pl:pies:NOUN", state: "learning", cards: 2 }]);
});

test("reading words needs a session and one to a hundred word ids", async () => {
  const app = setup();
  const headers = await signedIn();
  await learn(app, headers, "pl:pies:NOUN");
  assert.equal((await words(app, undefined, ["pl:pies:NOUN"])).status, 401);
  const bob = await local.signIn((await local.signUp({ name: "Bob", email: "bob@example.com" })).id);
  assert.deepEqual(await wordsOf(app, bob, ["pl:pies:NOUN"]), []);
  assert.deepEqual(await wordsOf(app, headers, ["pl:pies:NOUN"]), [{ lemmaId: "pl:pies:NOUN", state: "learning", cards: 2 }]);
  const many = Array.from({ length: MAX_LOOKUP + 1 }, (_, i): LemmaId => `pl:słowo${i}:NOUN`);
  await expectStatus("a hundred", words(app, headers, many.slice(0, MAX_LOOKUP)), 200);
  await expectStatus("too many", words(app, headers, many), 400);
  await expectStatus("none", words(app, headers, []), 400);
  assert.equal((await raw(app, "GET", "/api/me/words?lemmaId=pies", headers, undefined)).status, 400);
});

test("a review schedules the card, a retried review is counted once, and the day's new words are limited by the setting", async () => {
  const app = setup();
  const headers = await signedIn();
  assert.deepEqual(await body("settings", client(app, headers).me.settings.$get()), DEFAULT_SETTINGS);
  assert.equal((await saveSettings(app, headers, { newLemmasPerDay: 1 })).status, 204);
  await learn(app, headers, "pl:pies:NOUN");
  await learn(app, headers, "pl:kot:NOUN");
  const before = (await due(app, headers, "pl")).cards;
  assert.deepEqual(
    before.map((c) => [c.lemmaIds, c.kind]),
    [
      [["pl:kot:NOUN"], "recognition"],
      [["pl:kot:NOUN"], "production"],
    ],
  );
  const [card, other] = before;
  assert.ok(card && other);
  const good = answer(card.id, 3);
  const reviewed: Reviewed = await body("review", review(app, headers, good));
  assert.ok(reviewed.dueAt > NOW);
  assert.deepEqual(await body("review retried", review(app, headers, good)), reviewed);
  // The word's other card comes with it, though the day's allowance is used up
  const after = await due(app, headers, "pl");
  assert.deepEqual(
    after.cards.map((c) => c.id),
    [other.id],
  );
  assert.equal(after.newLeft, 0);
  // The next day's allowance
  assert.deepEqual(wordsAndKinds((await due(app, headers, "pl", { dayStart: "2026-11-04T00:00:00.001Z" })).cards), [
    ["pl:kot:NOUN", "production"],
    ["pl:pies:NOUN", "production"],
    ["pl:pies:NOUN", "recognition"],
  ]);
  // A day start without milliseconds is the same time: compared as strings, "00Z" sorts after "00.000Z"
  assert.equal((await due(app, headers, "pl", { dayStart: "2026-11-04T00:00:00Z" })).newLeft, 0);
});

test("a word uses one place in the day's allowance, however many of its cards are reviewed, and only on its first day", async () => {
  const app = setup();
  const headers = await signedIn();
  await saveSettings(app, headers, { newLemmasPerDay: 2 });
  for (const lemmaId of ["pl:a:NOUN", "pl:b:NOUN", "pl:c:NOUN", "pl:d:NOUN"] as const) await learn(app, headers, lemmaId);
  const first = await due(app, headers, "pl");
  assert.deepEqual(wordsAndKinds(first.cards), [
    ["pl:a:NOUN", "production"],
    ["pl:a:NOUN", "recognition"],
    ["pl:b:NOUN", "production"],
    ["pl:b:NOUN", "recognition"],
  ]);
  // The allowance counts words; counts give the cards they bring
  assert.equal(first.newLeft, 2);
  assert.deepEqual(await counts(app, headers), [{ lang: "pl", due: 0, new: 4 }]);
  for (const card of first.cards.filter((c) => c.lemmaIds[0] === "pl:a:NOUN"))
    await body("review", review(app, headers, answer(card.id, 3)));
  const left = await due(app, headers, "pl");
  assert.equal(left.newLeft, 1);
  assert.deepEqual(wordsAndKinds(left.cards), [
    ["pl:b:NOUN", "production"],
    ["pl:b:NOUN", "recognition"],
  ]);
  assert.deepEqual(await counts(app, headers), [{ lang: "pl", due: 0, new: 2 }]);
  const [bRecognition, bProduction] = left.cards;
  assert.ok(bRecognition && bProduction);
  await body("review", review(app, headers, answer(bRecognition.id, 3)));
  assert.deepEqual(
    (await due(app, headers, "pl")).cards.map((c) => c.id),
    [bProduction.id],
  );
  // The next day: b's other card is reviewed, but b was started the day before
  const at = "2026-11-05T00:00:00.000Z";
  const nextDay = setup({ at });
  const dayStart = "2026-11-04T23:00:00.000Z";
  await body("review", review(nextDay, headers, answer(bProduction.id, 3, at)));
  const second = await due(nextDay, headers, "pl", { dayStart });
  assert.equal(second.newLeft, 2);
  assert.deepEqual(
    second.cards
      .filter((c) => c.isNew)
      .map((c) => c.lemmaIds.join(" "))
      .sort(),
    ["pl:c:NOUN", "pl:c:NOUN", "pl:d:NOUN", "pl:d:NOUN"],
  );
});

test("a word's cloze cards are its cards: they come with it, in its place in the allowance, and once it's started, without one", async () => {
  const app = setup();
  const headers = await signedIn();
  await saveSettings(app, headers, { newLemmasPerDay: 1 });
  await learn(app, headers, "pl:pies:NOUN");
  const cloze = await makeCloze(app, headers, "pl:pies:NOUN", 0);
  await learn(app, headers, "pl:kot:NOUN");
  const first = await due(app, headers, "pl");
  assert.deepEqual(wordsAndKinds(first.cards), [
    ["pl:kot:NOUN", "production"],
    ["pl:kot:NOUN", "recognition"],
  ]);
  await saveSettings(app, headers, { newLemmasPerDay: 2 });
  const both = (await due(app, headers, "pl")).cards;
  assert.deepEqual(wordsAndKinds(both), [
    ["pl:kot:NOUN", "production"],
    ["pl:kot:NOUN", "recognition"],
    ["pl:pies:NOUN", "cloze"],
    ["pl:pies:NOUN", "production"],
    ["pl:pies:NOUN", "recognition"],
  ]);
  assert.deepEqual(await counts(app, headers), [{ lang: "pl", due: 0, new: 5 }]);
  // Answering the cloze card starts pies; its word cards then come without a place in the allowance
  await body("review", review(app, headers, answer(cloze.cardId, 3)));
  await saveSettings(app, headers, { newLemmasPerDay: 1 });
  const after = await due(app, headers, "pl");
  assert.equal(after.newLeft, 0);
  assert.deepEqual(wordsAndKinds(after.cards), [
    ["pl:pies:NOUN", "production"],
    ["pl:pies:NOUN", "recognition"],
  ]);
  // A cloze card made for a started word comes at once
  const { cardId: later } = await makeCloze(app, headers, "pl:pies:NOUN", 1);
  assert.ok((await due(app, headers, "pl")).cards.some((c) => c.id === later));
});

test("a word with only a cloze card is a new word like any other", async () => {
  const app = setup();
  const headers = await signedIn();
  await saveSettings(app, headers, { newLemmasPerDay: 1 });
  const { cardId: alone } = await makeCloze(app, headers, "pl:pies:NOUN", 0);
  await learn(app, headers, "pl:kot:NOUN");
  assert.deepEqual(
    (await due(app, headers, "pl")).cards.map((c) => [c.lemmaIds, c.kind]),
    [
      [["pl:kot:NOUN"], "recognition"],
      [["pl:kot:NOUN"], "production"],
    ],
  );
  await saveSettings(app, headers, { newLemmasPerDay: 2 });
  const both = (await due(app, headers, "pl")).cards;
  assert.deepEqual(
    both.map((c) => c.kind),
    ["recognition", "production", "cloze"],
  );
  assert.equal(both[2]?.id, alone);
});

test("a production card made long after its word's recognition card was answered comes at once, without a place in the allowance", async () => {
  const app = setup();
  const headers = await signedIn();
  await saveSettings(app, headers, { newLemmasPerDay: 1 });
  const { cardId: recognition } = await body("recognition", makeCard(app, headers, "pl:pies:NOUN", "recognition"), 201);
  await body("review", review(app, headers, answer(recognition, 4)));
  await learn(app, headers, "pl:kot:NOUN");
  const months = "2027-03-01T00:00:00.000Z";
  const later = setup({ at: months });
  const { cardId: production } = await body("production", makeCard(later, headers, "pl:pies:NOUN", "production"), 201);
  const today = await due(later, headers, "pl", { dayStart: "2027-02-28T23:00:00.000Z" });
  assert.equal(today.newLeft, 1);
  assert.deepEqual(
    today.cards.filter((c) => c.isNew).map((c) => [c.lemmaIds[0], c.kind]),
    [
      ["pl:kot:NOUN", "recognition"],
      ["pl:kot:NOUN", "production"],
      ["pl:pies:NOUN", "production"],
    ],
  );
  assert.ok(today.cards.some((c) => c.id === production));
});

test("deleting a word's answered card keeps the word started, and its place in the day's allowance used", async () => {
  const app = setup();
  const headers = await signedIn();
  await saveSettings(app, headers, { newLemmasPerDay: 1 });
  await learn(app, headers, "pl:pies:NOUN");
  await learn(app, headers, "pl:kot:NOUN");
  const [recognition, production] = (await due(app, headers, "pl")).cards;
  assert.ok(recognition && production);
  await body("review", review(app, headers, answer(recognition.id, 3)));
  assert.equal((await deleteCard(app, headers, recognition.id)).status, 204);
  const after = await due(app, headers, "pl");
  assert.equal(after.newLeft, 0);
  assert.deepEqual(
    after.cards.map((c) => c.id),
    [production.id],
  );
  // Without its cards the word stays, started: made again, they come at once
  assert.equal((await deleteCard(app, headers, production.id)).status, 204);
  await learn(app, headers, recognition.lemmaIds[0]!);
  assert.deepEqual(wordsAndKinds((await due(app, headers, "pl")).cards), [
    [recognition.lemmaIds.join(" "), "production"],
    [recognition.lemmaIds.join(" "), "recognition"],
  ]);
});

test("each language is reviewed on its own, with its own daily allowance of new words", async () => {
  const app = setup();
  const headers = await signedIn();
  await saveSettings(app, headers, { newLemmasPerDay: 1 });
  await learn(app, headers, "pl:pies:NOUN");
  await learn(app, headers, "en:dog:NOUN");
  await learn(app, headers, "en:cat:NOUN");
  assert.deepEqual(await counts(app, headers), [
    { lang: "en", due: 0, new: 2 },
    { lang: "pl", due: 0, new: 2 },
  ]);
  const [polish] = (await due(app, headers, "pl")).cards;
  assert.deepEqual(polish?.lemmaIds, ["pl:pies:NOUN"]);
  assert.equal((await review(app, headers, answer(polish.id, 1))).status, 200);
  // Again makes the Polish card due again within minutes, and its word's other card is still
  // new; English still has its own new word
  assert.deepEqual(await counts(setup({ at: "2026-11-04T00:30:00Z" }), headers), [
    { lang: "en", due: 0, new: 2 },
    { lang: "pl", due: 1, new: 1 },
  ]);
  assert.deepEqual(
    (await due(app, headers, "en")).cards.map((c) => c.lemmaIds),
    [["en:cat:NOUN"], ["en:cat:NOUN"]],
  );
});

test("Easy on a new card makes it mature", async () => {
  const app = setup();
  const headers = await signedIn();
  await learn(app, headers, "pl:pies:NOUN");
  const recognition = (await due(app, headers, "pl")).cards.find((c) => c.kind === "recognition");
  assert.ok(recognition);
  assert.equal((await review(app, headers, answer(recognition.id, 4))).status, 200);
  const [card] = (await wordCards(app, headers, "pl:pies:NOUN")).filter((c) => c.id === recognition.id);
  assert.ok(card && card.scheduledDays >= MATURE_DAYS);
});

test("a review needs a session, the user's card, a grade, and a time that isn't ahead or before the last review", async () => {
  const app = setup();
  assert.equal((await review(app, undefined, answer(crypto.randomUUID(), 3))).status, 401);
  const headers = await signedIn();
  await learn(app, headers, "pl:pies:NOUN");
  const [card] = (await due(app, headers, "pl")).cards;
  assert.ok(card);
  assert.equal((await review(app, headers, answer(crypto.randomUUID(), 3))).status, 404);
  assert.equal((await raw(app, "POST", "/api/me/reviews", headers, { ...answer(card.id, 3), rating: 0 })).status, 400);
  assert.equal((await raw(app, "POST", "/api/me/reviews", headers, { ...answer(card.id, 3), rating: 5 })).status, 400);
  assert.equal((await raw(app, "POST", "/api/me/reviews", headers, { ...answer(card.id, 3), id: "1" })).status, 400);
  assert.equal((await review(app, headers, answer(card.id, 3, "2026-11-04T01:00:00.000Z"))).status, 400);
  assert.equal((await review(app, headers, answer(card.id, 3, "2026-11-03T23:59:59.999Z"))).status, 409);
  const first = answer(card.id, 3);
  assert.equal((await review(app, headers, first)).status, 200);
  assert.equal((await review(app, headers, answer(card.id, 3, "2026-11-03T00:00:00.000Z"))).status, 409);
  const other = (await due(app, headers, "pl")).cards.find((c) => c.id !== card.id);
  assert.ok(other);
  assert.equal((await review(app, headers, { ...first, cardId: other.id })).status, 409);
  const bob = await local.signIn((await local.signUp({ name: "Bob", email: "bob@example.com" })).id);
  assert.equal((await review(app, bob, answer(card.id, 3))).status, 404);
});

test("cards and settings need a session and valid input", async () => {
  const app = setup();
  const anonymous = client(app);
  assert.equal((await anonymous.me.cards.due.$get({ query: { lang: "pl", dayStart: DAY_START } })).status, 401);
  assert.equal((await anonymous.me.cards.counts.$get({ query: { dayStart: DAY_START } })).status, 401);
  assert.equal((await anonymous.me.settings.$get()).status, 401);
  assert.equal((await makeCard(app, undefined, "pl:pies:NOUN", "recognition")).status, 401);
  const headers = await signedIn();
  // Invalid input, which the typed client won't send
  assert.equal((await raw(app, "POST", "/api/me/cards", headers, { kind: "recognition", lemmaId: "pies" })).status, 400);
  assert.equal((await raw(app, "POST", "/api/me/cards", headers, { kind: "recognition", lemmaId: "zz:pies:NOUN" })).status, 400);
  assert.equal((await raw(app, "POST", "/api/me/cards", headers, { kind: "recognition", lemmaId: "pl:pies:NOPE" })).status, 400);
  assert.equal((await raw(app, "POST", "/api/me/cards", headers, { kind: "known", lemmaId: "pl:pies:NOUN" })).status, 400);
  assert.equal((await raw(app, "POST", "/api/me/cards", headers, { lemmaId: "pl:pies:NOUN" })).status, 400);
  assert.equal((await raw(app, "POST", "/api/me/cards", headers, { kind: "cloze", lemmaId: "pl:pies:NOUN" })).status, 400);
  assert.equal((await raw(app, "POST", "/api/me/cards", headers, { kind: "cloze", lemmaId: "pl:pies:NOUN", data: {} })).status, 400);
  assert.equal(
    (await raw(app, "POST", "/api/me/cards", headers, { kind: "recognition", lemmaId: "pl:pies:NOUN", data: { why: null } })).status,
    400,
  );
  assert.equal((await makeCard(app, headers, "pl:i/lub:CCONJ", "recognition")).status, 201);
  assert.equal((await raw(app, "GET", "/api/me/cards/due", headers, undefined)).status, 400);
  assert.equal((await client(app, headers).me.cards.due.$get({ query: { lang: "pl", dayStart: "today" } })).status, 400);
  assert.equal((await raw(app, "GET", `/api/me/cards/due?dayStart=${DAY_START}`, headers, undefined)).status, 400);
  assert.equal((await raw(app, "GET", `/api/me/cards/due?lang=zz&dayStart=${DAY_START}`, headers, undefined)).status, 400);
  assert.equal((await raw(app, "GET", "/api/me/cards/counts", headers, undefined)).status, 400);
  assert.equal((await raw(app, "PUT", "/api/me/settings", headers, { newLemmasPerDay: -1 })).status, 400);
  assert.equal((await raw(app, "PUT", "/api/me/settings", headers, { newLemmasPerDay: 1.5 })).status, 400);
  assert.equal((await saveSettings(app, headers, { newLemmasPerDay: MAX_NEW_PER_DAY + 1 })).status, 400);
  assert.equal((await raw(app, "PUT", "/api/me/settings", headers, {})).status, 400);
  assert.equal((await raw(app, "PUT", "/api/me/settings", headers, { newLemmasPerDay: 1 })).status, 400);
  assert.equal((await raw(app, "PUT", "/api/me/settings", headers, { newLemmasPerDay: 1, rubyOverWords: 1 })).status, 400);
  assert.equal((await saveSettings(app, headers, { textScale: 3 })).status, 400);
  assert.equal((await saveSettings(app, headers, { textScaleByLang: { zh: 0.5 } })).status, 400);
  assert.equal((await raw(app, "PUT", "/api/me/settings", headers, { ...DEFAULT_SETTINGS, textScaleByLang: { zz: 1 } })).status, 400);
  assert.deepEqual(await body("settings", client(app, headers).me.settings.$get()), DEFAULT_SETTINGS);
});

test("a word's cards come a page at a time, newest first, and no other word's", async () => {
  const app = setup();
  const headers = await signedIn();
  await learn(app, headers, "pl:pies:NOUN");
  await learn(app, headers, "pl:piesek:NOUN");
  const { cardId: cloze } = await makeCloze(setup({ at: "2026-11-04T01:00:00Z" }), headers, "pl:pies:NOUN", 0);
  const listed = await walk(1, (after?: Cursor<CardKey>) =>
    body("cards", client(app, headers).me.cards.$get({ query: { lemmaId: "pl:pies:NOUN", after, limit: "1" } })),
  );
  assert.deepEqual(
    listed.map((c) => c.lemmaIds),
    [["pl:pies:NOUN"], ["pl:pies:NOUN"], ["pl:pies:NOUN"]],
  );
  assert.equal(listed[0]?.id, cloze);
  assert.deepEqual(
    listed
      .slice(1)
      .map((c) => c.kind)
      .sort(),
    ["production", "recognition"],
  );
  assert.deepEqual(await wordCards(app, headers, "pl:kot:NOUN"), []);
  await refusesBadPages(CARD_PAGE.max, (query) => client(app, headers).me.cards.$get({ query: { lemmaId: "pl:pies:NOUN", ...query } }));
});

test("changing a word's state needs a session, a word the user has and a state", async () => {
  const app = setup();
  const headers = await signedIn();
  const word = "pl:żółw:NOUN";
  await learn(app, headers, word);
  assert.equal((await setState(app, undefined, word, "known")).status, 401);
  const bob = await local.signIn((await local.signUp({ name: "Bob", email: "bob@example.com" })).id);
  assert.equal((await setState(app, bob, word, "known")).status, 404);
  assert.equal((await setState(app, headers, "pl:kot:NOUN", "known")).status, 404);
  assert.equal((await raw(app, "PATCH", "/api/me/words/pl:pies:NOUN", headers, { state: "ignored" })).status, 400);
  assert.equal((await raw(app, "PATCH", "/api/me/words/pl:pies:NOUN", headers, {})).status, 400);
  assert.equal((await raw(app, "PATCH", "/api/me/words/pies", headers, { state: "known" })).status, 400);
  assert.equal((await raw(app, "PATCH", `/api/me/cards/${crypto.randomUUID()}`, headers, { state: "known" })).status, 404);
  assert.equal((await setState(app, headers, word, "known")).status, 204);
  assert.equal((await setState(app, headers, word, "known")).status, 204);
  assert.deepEqual(
    (await wordCards(app, headers, word)).map((c) => c.state),
    ["known", "known"],
  );
});

test("settings are saved whole, and kept", async () => {
  const app = setup();
  const headers = await signedIn();
  const saved: Settings = {
    newLemmasPerDay: MAX_NEW_PER_DAY,
    rubyOverWords: true,
    textScale: 1.15,
    textScaleByLang: { zh: 1.5, pl: 0.85 },
  };
  assert.equal((await saveSettings(app, headers, saved)).status, 204);
  assert.deepEqual(await body("settings", client(app, headers).me.settings.$get()), saved);
  const bob = await local.signIn((await local.signUp({ name: "Bob", email: "bob@example.com" })).id);
  assert.deepEqual(await body("bob's settings", client(app, bob).me.settings.$get()), DEFAULT_SETTINGS);
});

test("a due card carries its entry whole, as the lexicon built it, from the lexicon Worker", async () => {
  const app = setup();
  const headers = await signedIn();
  const zgolić: StoredEntry = {
    lemma_id: "pl:zgolić:VERB",
    lemma: "zgolić",
    upos: "VERB",
    grammar: { Aspect: "Perf" },
    senses: [{ gloss: "to shave", tags: ["transitive"] }],
    relations: [
      { kind: "derived-from", lemma: "golić", lemma_id: "pl:golić:VERB", how: "perfective" },
      { kind: "aspect-partner", lemma: "golnąć", aspect: "Perf" },
    ],
    paradigms: [],
    frames: [],
  };
  await loadLexicon("pl", "lex/1", [zgolić, glossed("pl:golić:VERB", "to shave")]);
  await learn(app, headers, "pl:zgolić:VERB");
  const [card] = (await due(app, headers, "pl")).cards;
  assert.deepEqual(card?.entries, [{ ...zgolić, pronunciations: [], recordings: [] }]);
});

test("a language's cards, of every kind, are listed newest first, a page at a time", async () => {
  const headers = await signedIn();
  await learn(setup(), headers, "pl:pies:NOUN");
  const later = setup({ at: "2026-11-04T01:00:00Z" });
  await learn(later, headers, "pl:kot:NOUN");
  const { cardId: cloze } = await makeCloze(setup({ at: "2026-11-04T02:00:00Z" }), headers, "pl:pies:NOUN", 0);
  const all = await listCards(later, headers, "pl");
  assert.deepEqual(
    all.map((c) => [c.createdAt, c.lemmaIds.join(" "), c.kind === "cloze"]),
    [
      ["2026-11-04T02:00:00.000Z", "pl:pies:NOUN", true],
      ["2026-11-04T01:00:00.000Z", "pl:kot:NOUN", false],
      ["2026-11-04T01:00:00.000Z", "pl:kot:NOUN", false],
      ["2026-11-04T00:00:00.000Z", "pl:pies:NOUN", false],
      ["2026-11-04T00:00:00.000Z", "pl:pies:NOUN", false],
    ],
  );
  // Made together, by id, last first
  assert.ok(all[1]!.id > all[2]!.id && all[3]!.id > all[4]!.id);
  assert.deepEqual(await listCards(later, headers, "pl", 2), all);
  assert.deepEqual(await listCards(later, headers, "pl", 1), all);
  assert.deepEqual(await listCards(later, headers, "en"), []);
  const [first] = all;
  assert.deepEqual(first, {
    id: cloze,
    lemmaIds: ["pl:pies:NOUN"],
    kind: "cloze",
    createdAt: "2026-11-04T02:00:00.000Z",
    state: "learning",
    scheduleStatus: "new",
    dueAt: "2026-11-04T02:00:00.000Z",
    scheduledDays: 0,
    lastReviewedAt: null,
    data: first?.data,
  });
  assert.ok(first?.kind === "cloze");
  assert.equal(first.data.sentence, "Widzę psa.");
});

test("a listed card says whether its word is known, where it is in its schedule and when it was last answered", async () => {
  const app = setup();
  const headers = await signedIn();
  await learn(app, headers, "pl:pies:NOUN");
  const recognition = (await listCards(app, headers, "pl")).find((c) => c.kind === "recognition");
  assert.ok(recognition);
  await body("review", review(app, headers, answer(recognition.id, 3)));
  const [card] = (await listCards(app, headers, "pl")).filter((c) => c.id === recognition.id);
  assert.equal(card?.scheduleStatus, "review");
  assert.equal(card.lastReviewedAt, "2026-11-04T00:00:00.000Z");
  assert.ok(card.dueAt > card.createdAt);
  assert.equal((await setState(app, headers, "pl:pies:NOUN", "known")).status, 204);
  assert.deepEqual((await listCards(app, headers, "pl")).map((c) => [c.kind, c.state]).sort(), [
    ["production", "known"],
    ["recognition", "known"],
  ]);
});

test("deleting a card takes it and its reviews away, and making it again makes it anew", async () => {
  const app = setup();
  const headers = await signedIn();
  await learn(app, headers, "pl:pies:NOUN");
  const recognition = (await listCards(app, headers, "pl")).find((c) => c.kind === "recognition");
  assert.ok(recognition);
  await body("review", review(app, headers, answer(recognition.id, 3)));
  const bob = await local.signIn((await local.signUp({ name: "Bob", email: "bob@example.com" })).id);
  assert.equal((await deleteCard(app, bob, recognition.id)).status, 404);
  assert.equal((await deleteCard(app, undefined, recognition.id)).status, 401);
  assert.equal((await deleteCard(app, headers, recognition.id)).status, 204);
  assert.equal((await deleteCard(app, headers, recognition.id)).status, 404);
  assert.equal((await review(app, headers, answer(recognition.id, 3))).status, 404);
  assert.deepEqual(
    (await listCards(app, headers, "pl")).map((c) => c.kind),
    ["production"],
  );
  assert.deepEqual(
    (await due(app, headers, "pl")).cards.map((c) => c.kind),
    ["production"],
  );
  const { cardId } = await body("again", makeCard(app, headers, "pl:pies:NOUN", "recognition"), 201);
  assert.notEqual(cardId, recognition.id);
  const again = (await listCards(app, headers, "pl")).find((c) => c.kind === "recognition");
  assert.equal(again?.id, cardId);
  assert.equal(again.scheduleStatus, "new");
});

test("a list of cards needs a session, one of a language, a word and a text, and a cursor from the same kind of list", async () => {
  const app = setup();
  assert.equal((await client(app).me.cards.$get({ query: { lang: "pl" } })).status, 401);
  const headers = await signedIn();
  const cards = client(app, headers).me.cards;
  const refused = async (query: Parameters<typeof cards.$get>[0]["query"], path: string[]) =>
    assert.deepEqual(await body(JSON.stringify(query), cards.$get({ query }), 400), { error: { code: "invalid-request", path } });
  const one: string[] = [];
  await refused({}, one);
  await refused({ lang: "pl", documentId: "a".repeat(64) }, one);
  await refused({ lang: "pl", lemmaId: "pl:pies:NOUN" }, one);
  await refused({ lemmaId: "pl:pies:NOUN", documentId: "a".repeat(64) }, one);
  assert.equal((await cards.$get({ query: { lemmaId: "pies" as LemmaId } })).status, 400);
  assert.equal((await cards.$get({ query: { lang: "zz" as Lang } })).status, 400);
  await refusesBadPages(CARD_PAGE.max, (query) => cards.$get({ query: { lang: "pl", ...query } }));

  await makeCloze(app, headers, "pl:pies:NOUN", 0);
  await makeCloze(app, headers, "pl:pies:NOUN", 1);
  const newest = await body("newest", cards.$get({ query: { lang: "pl", limit: "1" } }));
  assert.ok(newest.next);
  const cloze = (await listCards(app, headers, "pl")).find((c) => c.kind === "cloze");
  assert.ok(cloze?.kind === "cloze");
  const { documentId } = cloze.data;
  await refused({ documentId, after: newest.next }, ["after"]);
});

test("a user has at most MAX_CARDS cards, of every kind", async () => {
  const app = setup();
  const { id: user } = await local.signUp(ALICE);
  const headers = await local.signIn(user);
  const documentId = await importSentences(app, headers, [sentenceAt(0), sentenceAt(1)]);
  const { cardId } = await body("word card", makeCard(app, headers, "pl:pies:NOUN", "recognition"), 201);
  const cloze = await body("cloze card", postCloze(app, headers, "pl:pies:NOUN", clozeAt(documentId, 0)), 201);
  const storage = await local.server.getWorker().getDurableObjectStorage("User", { name: user });
  // Cards with no words, which nothing reviews, to fill the user's
  await storage.exec(
    `WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
     INSERT INTO card (id, lang, kind, created_at, fsrs)
     SELECT 'more' || i, lang, kind, created_at, fsrs FROM card, n WHERE id = ?`,
    MAX_CARDS - 2,
    cardId,
  );
  const full = await expectStatus("full", makeCard(app, headers, "pl:kot:NOUN", "recognition"), 409);
  assert.deepEqual(await full.json(), { error: { code: "limit-exceeded", resource: "cards", limit: MAX_CARDS } });
  await expectStatus("full, for a cloze card", postCloze(app, headers, "pl:kot:NOUN", clozeAt(documentId, 1)), 409);
  assert.deepEqual(await wordCards(app, headers, "pl:kot:NOUN"), []);
  assert.deepEqual(await body("a word card it has", makeCard(app, headers, "pl:pies:NOUN", "recognition")), { cardId });
  assert.deepEqual(await body("a cloze card it has", postCloze(app, headers, "pl:pies:NOUN", clozeAt(documentId, 0))), cloze);
  await expectStatus("deletes one", deleteCard(app, headers, cardId), 204);
  await body("room again", postCloze(app, headers, "pl:kot:NOUN", clozeAt(documentId, 1)), 201);
  await expectStatus("full again", makeCard(app, headers, "pl:kot:NOUN", "recognition"), 409);
});
