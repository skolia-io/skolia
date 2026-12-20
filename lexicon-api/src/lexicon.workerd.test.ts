import assert from "node:assert/strict";
import { test } from "node:test";
import { lemmaParam, type LemmaId } from "@skolia/shared/api";
import { body, expectStatus } from "@skolia/util/responses";
import { compile } from "@skolia/util/query";
import { sql, type Sql } from "@skolia/util/sql";
import { LICENSE } from "./licence.ts";
import { MAX_CHARACTERS_READ, MAX_INCOMING } from "./ports.ts";
import { QUERIES } from "./store.ts";
import { glossed, loadAudio, loadLexicon, loadSearchPrefix, type TestEntry } from "./testing/load.ts";
import { client, env, setup, useLocal } from "./testing/local.ts";

useLocal();

const ZGOLIC: readonly TestEntry[] = [
  glossed("pl:zgolić:VERB", "to shave", {
    grammar: { Aspect: "Perf" },
    relations: [
      { kind: "derived-from", lemma: "golić", lemma_id: "pl:golić:VERB", how: "perfective" },
      { kind: "aspect-partner", lemma: "golnąć", aspect: "Perf" },
    ],
  }),
  glossed("pl:golić:VERB", "to shave"),
  glossed("pl:pies:NOUN", "dog", { relations: [{ kind: "derived-from", lemma: "golić", lemma_id: "pl:golić:VERB", how: "diminutive" }] }),
];

function lookup(app: ReturnType<typeof setup>, id: LemmaId, include?: string) {
  return client(app).entries[":id"].$get({ param: { id: lemmaParam(id) }, query: { include } });
}

test("an entry and its feature sets come from the loaded version", async () => {
  const app = setup();
  await loadLexicon(env, "pl", "lex/1", [glossed("pl:pies:NOUN", "dog (old)")]);
  await loadLexicon(env, "pl", "lex/1", [], [{ Case: "Nom" }, { Case: "Gen" }]);
  await loadLexicon(
    env,
    "pl",
    "lex/2",
    [
      glossed("pl:pies:NOUN", "dog", {
        paradigms: [
          {
            homonym: "",
            forms: [
              ["pies", [0]],
              ["psa", [1, 2]],
            ],
          },
        ],
      }),
    ],
    [
      { Case: "Nom", Number: "Sing" },
      { Case: "Gen", Number: "Sing" },
      { Case: "Acc", Number: "Sing" },
      { Case: "Dat", Number: "Sing" },
    ],
  );
  await loadAudio(env, "pl", "lex/1", [["pies", "NOUN", { pronunciations: [{ ipa: "/pjɛs/" }] }]]);
  await loadAudio(env, "pl", "lex/2", [["pies", "NOUN", { pronunciations: [{ ipa: "/ˈpjɛs/" }] }]]);
  const {
    entries: [pies],
    related,
    featureSets,
  } = await body("lookup", lookup(app, "pl:pies:NOUN"));
  assert.equal(pies?.senses[0]?.gloss, "dog");
  assert.deepEqual(related, []);
  assert.deepEqual(pies?.pronunciations, [{ ipa: "/ˈpjɛs/" }]);
  assert.deepEqual(pies?.paradigms, [
    {
      homonym: "",
      forms: [
        ["pies", [0]],
        ["psa", [1, 2]],
      ],
    },
  ]);
  // Only the sets the paradigms use, from the served version; dog has no paradigm
  assert.deepEqual(featureSets, {
    pl: { "0": { Case: "Nom", Number: "Sing" }, "1": { Case: "Gen", Number: "Sing" }, "2": { Case: "Acc", Number: "Sing" } },
  });
});

test("an entry says its licence, whom to credit and its Wiktionary page, and every response links the licence", async () => {
  const app = setup();
  await loadLexicon(env, "pl", "lex/1", [glossed("pl:pies:NOUN", "dog")]);
  await loadLexicon(env, "en", "lex/1", [glossed("en:dog:NOUN", "a domesticated canid")]);
  const response = await lookup(app, "pl:pies:NOUN");
  assert.equal(response.headers.get("link"), '<https://creativecommons.org/licenses/by-sa/4.0/>; rel="license"');
  const { entries } = await body("lookup", Promise.resolve(response));
  const pies = entries.find((e) => e.lemma_id === "pl:pies:NOUN");
  assert.deepEqual(pies?.license, LICENSE);
  assert.equal(pies?.sourceUrl, "https://en.wiktionary.org/wiki/pies#Polish");
  assert.deepEqual(
    pies?.attribution.map((a) => [a.title, a.url, a.license, a.provides]),
    [
      ["pies", "https://en.wiktionary.org/wiki/pies#Polish", "CC-BY-SA-4.0", "senses, relations and pronunciations"],
      ["Morfeusz 2 and the Grammatical Dictionary of Polish (SGJP)", "http://morfeusz.sgjp.pl", "BSD-2-Clause", "forms"],
    ],
  );
  const {
    entries: [dog],
  } = await body("English lookup", lookup(app, "en:dog:NOUN"));
  assert.deepEqual(
    dog?.attribution.map((a) => [a.author, a.url, a.via]),
    [["Wiktionary contributors", "https://en.wiktionary.org/wiki/dog#English", "https://kaikki.org"]],
  );
  const about = await body("about", client(app).lexicons[":lang"].$get({ param: { lang: "pl" } }));
  assert.deepEqual(about.license, LICENSE);
  assert.equal(about.version, "lex/1");
  assert.deepEqual(
    about.sources.map((s) => s.url),
    ["https://en.wiktionary.org", "http://morfeusz.sgjp.pl", "http://zil.ipipan.waw.pl/Walenty"],
  );
});

test("a language with no lexicon loaded has no version and no entries", async () => {
  const app = setup();
  assert.equal((await body("about", client(app).lexicons[":lang"].$get({ param: { lang: "fr" } }))).version, null);
  await expectStatus("no lexicon", lookup(app, "fr:chien:NOUN"), 404);
});

test("an entry is served whole, as the lexicon built it; include=related brings what its relations point at", async () => {
  const app = setup();
  await loadLexicon(env, "pl", "lex/1", ZGOLIC);
  const plain = await body("lookup", lookup(app, "pl:zgolić:VERB"));
  const [zgolic] = plain.entries;
  assert.deepEqual(zgolic?.grammar, { Aspect: "Perf" });
  assert.deepEqual(zgolic?.relations, ZGOLIC[0]?.relations);
  assert.deepEqual(plain.related, []);
  const related = await body("zgolić, related", lookup(app, "pl:zgolić:VERB", "related"));
  assert.deepEqual(
    related.related.map((e) => e.lemma_id),
    ["pl:golić:VERB"],
  );
});

test("include=incoming gives the relations pointing at each entry, from their sources", async () => {
  const app = setup();
  await loadLexicon(env, "pl", "lex/1", ZGOLIC);
  const { entries } = await body(
    "golić",
    client(app).entries[":id"].$get({ param: { id: lemmaParam("pl:golić:VERB") }, query: { include: "incoming" } }),
  );
  const [golic] = entries;
  assert.deepEqual(golic?.incoming, [
    { kind: "derived-from", lemma: "pies", lemma_id: "pl:pies:NOUN", how: "diminutive" },
    { kind: "derived-from", lemma: "zgolić", lemma_id: "pl:zgolić:VERB", how: "perfective" },
  ]);
  assert.equal(golic?.incomingTruncated, false);
  const without = await body("golić", client(app).entries[":id"].$get({ param: { id: lemmaParam("pl:golić:VERB") }, query: {} }));
  assert.equal(without.entries[0]?.incoming, undefined);
});

test(`at most ${MAX_INCOMING} incoming relations come, by source id, and the entry says there are more`, async () => {
  const app = setup();
  const sources = Array.from({ length: MAX_INCOMING + 1 }, (_, i): TestEntry =>
    glossed(`pl:w${String(i).padStart(3, "0")}:NOUN`, "a word", {
      relations: [{ kind: "derived-from", lemma: "golić", lemma_id: "pl:golić:VERB", how: "noun-from-verb" }],
    }),
  );
  await loadLexicon(env, "pl", "lex/1", [glossed("pl:golić:VERB", "to shave"), ...sources]);
  const { entries } = await body("golić", lookup(app, "pl:golić:VERB", "incoming"));
  const incoming = entries[0]?.incoming ?? [];
  assert.equal(incoming.length, MAX_INCOMING);
  assert.equal(incoming[0]?.lemma_id, "pl:w000:NOUN");
  assert.equal(entries[0]?.incomingTruncated, true);
});

test("an entry by id, a lemma with a slash percent-encoded; 404 for one the lexicon hasn't", async () => {
  const app = setup();
  await loadLexicon(env, "pl", "lex/1", [glossed("pl:i/lub:CCONJ", "and/or")]);
  const { entries } = await body("i/lub", client(app).entries[":id"].$get({ param: { id: lemmaParam("pl:i/lub:CCONJ") }, query: {} }));
  assert.deepEqual(
    entries.map((e) => e.lemma_id),
    ["pl:i/lub:CCONJ"],
  );
  await expectStatus("kot", client(app).entries[":id"].$get({ param: { id: lemmaParam("pl:kot:NOUN") }, query: {} }), 404);
});

test("the single-entry endpoint resolves a token id, in fallback order", async () => {
  const app = setup();
  await loadLexicon(env, "pl", "lex/1", [
    glossed("pl:łódzki:ADJ", "of Łódź"),
    glossed("pl:Łódzki:PROPN", "a surname"),
    glossed("pl:pies:NOUN", "dog"),
    glossed("pl:pies:VERB", "a verb"),
    glossed("pl:a:b:NOUN", "contains a colon"),
  ]);
  for (const [asked, expected] of [
    ["pl:Łódzki:ADJ", "pl:łódzki:ADJ"],
    ["pl:Łódzki:NOUN", "pl:Łódzki:PROPN"],
    ["pl:Pies:AUX", "pl:pies:NOUN"],
    ["pl:pies:AUX", "pl:pies:VERB"],
    ["pl:A:b:NOUN", "pl:a:b:NOUN"],
  ] as const) {
    const result = await body(asked, client(app).entries[":id"].$get({ param: { id: lemmaParam(asked) }, query: {} }));
    assert.equal(result.requestedId, asked);
    assert.equal(result.entries[0]?.lemma_id, expected);
  }
});

test("form audio is versioned and a homograph keeps its own pronunciation", async () => {
  const app = setup();
  await loadLexicon(env, "en", "lex/2", []);
  const recording = { audio: "En-lead.ogg", mp3_url: "https://example.com/En-lead.mp3" };
  for (const [version, upos, pronunciations, recordings] of [
    ["lex/2", "NOUN", [{ ipa: "/lɛd/" }], []],
    ["lex/2", "VERB", [{ ipa: "/liːd/" }], [recording]],
    ["lex/1", "NOUN", [{ ipa: "/liːd/" }], [recording]],
  ] as const) {
    await env.LEXICON_EN.prepare("INSERT INTO form_pronunciation VALUES (?, ?, ?, ?)")
      .bind("lead", upos, version, JSON.stringify({ pronunciations, recordings }))
      .run();
  }
  const forms = client(app).lexicons[":lang"].forms[":form"];
  const get = (form: string, upos: "NOUN" | "VERB", version = "lex/2") =>
    forms.$get({ param: { lang: "en", form }, query: { upos, version } });
  await expectStatus("old form version", get("lead", "NOUN", "lex/1"), 409);
  assert.deepEqual(await body("noun", get("Lead", "NOUN")), { pronunciations: [{ ipa: "/lɛd/" }], recordings: [] });
  assert.deepEqual(await body("verb", get("lead", "VERB")), { pronunciations: [{ ipa: "/liːd/" }], recordings: [recording] });
  assert.deepEqual(await body("unknown word", get("missing", "NOUN")), { pronunciations: [], recordings: [] });
});

test("an entry's audio falls back as a form's does", async () => {
  const app = setup();
  const lead = { audio: "En-lead.ogg", mp3_url: "https://example.com/En-lead.mp3" };
  const read = { audio: "En-read.ogg", mp3_url: "https://example.com/En-read.mp3" };
  const entries = ["en:be:AUX", "en:lead:NOUN", "en:lead:VERB", "en:read:VERB", "en:xyzzy:NOUN"] as const;
  await loadLexicon(
    env,
    "en",
    "lex/1",
    entries.map((id) => glossed(id, id)),
  );
  await loadAudio(env, "en", "lex/1", [
    ["be", "VERB", { pronunciations: [{ ipa: "/biː/" }] }],
    ["lead", "NOUN", { pronunciations: [{ ipa: "/lɛd/" }] }],
    ["lead", "VERB", { pronunciations: [{ ipa: "/liːd/" }], recordings: [lead] }],
    ["read", "VERB", { recordings: [read] }],
  ]);
  const audio = async (id: (typeof entries)[number]) => {
    const [entry] = (await body(id, lookup(app, id))).entries;
    return { pronunciations: entry?.pronunciations, recordings: entry?.recordings };
  };
  // be as AUX is Wiktionary's verb
  assert.deepEqual(await audio("en:be:AUX"), { pronunciations: [{ ipa: "/biː/" }], recordings: [] });
  // The noun has no recording of its own, and the verb's says /liːd/
  assert.deepEqual(await audio("en:lead:NOUN"), { pronunciations: [{ ipa: "/lɛd/" }], recordings: [] });
  assert.deepEqual(await audio("en:lead:VERB"), { pronunciations: [{ ipa: "/liːd/" }], recordings: [lead] });
  assert.deepEqual(await audio("en:read:VERB"), { pronunciations: [], recordings: [read] });
  assert.deepEqual(await audio("en:xyzzy:NOUN"), { pronunciations: [], recordings: [] });
});

test("a form without recordings of its own has Commons'", async () => {
  const app = setup();
  await loadLexicon(env, "pl", "lex/1", [glossed("pl:kot:NOUN", "cat")]);
  const recording = (audio: string) => ({ audio, mp3_url: `https://example.com/${audio}.mp3` });
  await loadAudio(env, "pl", "lex/1", [
    ["kot", "NOUN", { recordings: [recording("Pl-kot.ogg")] }],
    ["kot", "", { recordings: [recording("LL-Q809 (pol)-kot.wav")] }],
    ["psa", "", { recordings: [recording("LL-Q809 (pol)-psa.wav")] }],
  ]);
  const get = (form: string) =>
    client(app).lexicons[":lang"].forms[":form"].$get({ param: { lang: "pl", form }, query: { upos: "NOUN", version: "lex/1" } });
  const [kot] = (await body("kot", lookup(app, "pl:kot:NOUN"))).entries;
  assert.deepEqual(kot?.recordings, [recording("Pl-kot.ogg")]);
  assert.deepEqual(await body("psa", get("Psa")), { pronunciations: [], recordings: [recording("LL-Q809 (pol)-psa.wav")] });
  assert.deepEqual(await body("pies", get("pies")), { pronunciations: [], recordings: [] });
});

const said = (...pinyin: (readonly string[])[]) => ({
  pronunciations: pinyin.map((syllables) => ({ ipa: `/${syllables.join(" ")}/`, pinyin: [...syllables] })),
});

const parts = (text: string, pinyin: readonly (string | null)[]) =>
  [...text].map((character, i) => ({ text: character, pinyin: pinyin[i] ?? null }));

test("a Chinese form's readings are its own, split over its characters, or failing that its characters'", async () => {
  const app = setup();
  await loadLexicon(env, "zh", "lex/1", []);
  await loadLexicon(env, "pl", "lex/1", []);
  const characters = [
    ["卡", "VERB", said(["qiǎ"])],
    ["卡", "NOUN", said(["kǎ"], ["qiǎ"])],
    ["斯", "PRON", said(["sī"])],
    ["蒂", "NOUN", said(["dì"])],
    ["利", "ADJ", said(["lì"])],
    ["亚", "ADJ", said(["yà"])],
    ["恤", "VERB", said(["xù"])],
  ] as const;
  await loadAudio(env, "zh", "lex/1", [
    ...characters,
    ["学习", "VERB", said(["xué", "xí"])],
    ["了", "AUX", said(["le"], ["liǎo"])],
    ["卡拉OK", "NOUN", said(["kǎ", "lā"])],
    ["主儿", "NOUN", said(["zhǔr"])],
  ]);
  await loadAudio(env, "pl", "lex/1", characters);
  const get = (lang: "zh" | "pl", form: string, upos: "AUX" | "NOUN" | "PROPN" | "VERB") =>
    client(app).lexicons[":lang"].forms[":form"].$get({
      param: { lang, form: encodeURIComponent(form) },
      query: { upos, version: "lex/1" },
    });
  const readings = async (lang: "zh" | "pl", form: string, upos: "AUX" | "NOUN" | "PROPN" | "VERB") =>
    (await body(form, get(lang, form, upos))).readings;

  assert.deepEqual(await body("学习", get("zh", "学习", "VERB")), {
    ...said(["xué", "xí"]),
    recordings: [],
    readings: { source: "word", parts: parts("学习", ["xué", "xí"]) },
  });
  // A word with several readings is read by its first
  assert.deepEqual(await readings("zh", "了", "AUX"), { source: "word", parts: parts("了", ["le"]) });
  assert.deepEqual(await readings("zh", "卡拉OK", "NOUN"), { source: "word", parts: parts("卡拉OK", ["kǎ", "lā", null, null]) });
  // One syllable for two characters doesn't split, and the characters aren't read instead
  assert.equal(await readings("zh", "主儿", "NOUN"), undefined);

  // A proper noun's characters read as nouns first (卡 kǎ), then as any part of speech
  assert.deepEqual(await body("卡斯蒂利亚", get("zh", "卡斯蒂利亚", "PROPN")), {
    pronunciations: [],
    recordings: [],
    readings: { source: "characters", parts: parts("卡斯蒂利亚", ["kǎ", "sī", "dì", "lì", "yà"]) },
  });
  assert.deepEqual(await readings("zh", "卡利", "VERB"), { source: "characters", parts: parts("卡利", ["qiǎ", "lì"]) });
  assert.deepEqual(await readings("zh", "卡斯·蒂利亚", "PROPN"), {
    source: "characters",
    parts: parts("卡斯·蒂利亚", ["kǎ", "sī", null, "dì", "lì", "yà"]),
  });
  assert.deepEqual(await readings("zh", "T恤", "NOUN"), { source: "characters", parts: parts("T恤", [null, "xù"]) });
  assert.equal(await readings("zh", "卡斯龘", "PROPN"), undefined);
  assert.equal(await readings("zh", "3D", "NOUN"), undefined);
  assert.equal(await readings("zh", "卡".repeat(MAX_CHARACTERS_READ + 1), "PROPN"), undefined);
  assert.equal((await readings("zh", "卡".repeat(MAX_CHARACTERS_READ), "PROPN"))?.parts.length, MAX_CHARACTERS_READ);
  assert.deepEqual(await body("Polish", get("pl", "卡斯", "PROPN")), { pronunciations: [], recordings: [] });
});

test("a Chinese entry has its readings, split over its lemma, and a Polish one none", async () => {
  const app = setup();
  await loadLexicon(env, "zh", "lex/1", [glossed("zh:了:AUX", "perfective marker")]);
  await loadLexicon(env, "pl", "lex/1", [glossed("pl:pies:NOUN", "dog")]);
  await loadAudio(env, "zh", "lex/1", [["了", "AUX", said(["le"], ["liǎo"])]]);
  await loadAudio(env, "pl", "lex/1", [["pies", "NOUN", { pronunciations: [{ ipa: "/pjɛs/" }] }]]);
  const [le] = (await body("了", lookup(app, "zh:了:AUX"))).entries;
  assert.deepEqual(le?.readings, { source: "word", parts: parts("了", ["le"]) });
  const [pies] = (await body("pies", lookup(app, "pl:pies:NOUN"))).entries;
  assert.equal(pies !== undefined && "readings" in pies, false);
});

test("entries by spelling are the lemma's, one per part of speech; 404 for a spelling with none", async () => {
  const app = setup();
  await loadLexicon(env, "pl", "lex/1", [
    glossed("pl:zamek:NOUN", "castle; lock"),
    glossed("pl:zamek:PROPN", "a surname"),
    glossed("pl:zamknąć:VERB", "to close"),
  ]);
  const zamek = await body(
    "zamek",
    client(app).lexicons[":lang"].lemmas[":lemma"].$get({ param: { lang: "pl", lemma: "zamek" }, query: {} }),
  );
  assert.deepEqual(
    zamek.entries.map((e) => e.lemma_id),
    ["pl:zamek:NOUN", "pl:zamek:PROPN"],
  );
  await expectStatus(
    "en zamek",
    client(app).lexicons[":lang"].lemmas[":lemma"].$get({ param: { lang: "en", lemma: "zamek" }, query: {} }),
    404,
  );
});

test("discovery and misses stay fresh while successful pinned lookups can be cached by Cloudflare", async () => {
  const app = setup();
  const id: LemmaId = "pl:pies:NOUN";
  const version = "lex/1";
  const about = () => client(app).lexicons[":lang"].$get({ param: { lang: "pl" } });
  const pinned = (version: string, headers?: Record<string, string>) =>
    client(app, headers).entries[":id"].$get({ param: { id: lemmaParam(id) }, query: { version } });
  await loadLexicon(env, "pl", version, [glossed(id, "dog")]);

  assert.equal((await about()).headers.get("cache-control"), "no-store");
  assert.equal((await lookup(app, id)).headers.get("cache-control"), "no-store");
  const missing = await client(app).entries[":id"].$get({ param: { id: lemmaParam("pl:kot:NOUN") }, query: { version } });
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("cache-control"), "no-store");

  const first = await pinned(version);
  const etag = first.headers.get("etag");
  assert.ok(etag);
  assert.equal(first.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(first.headers.get("cloudflare-cdn-cache-control"), "public, max-age=86400");
  const again = await pinned(version, { "If-None-Match": etag });
  assert.equal(again.headers.get("etag"), etag);
  assert.equal(again.headers.get("access-control-allow-origin"), "*");
  assert.equal(again.headers.get("link"), first.headers.get("link"));
  assert.equal(again.status, 304);

  await loadLexicon(env, "pl", "lex/2", [glossed(id, "hound")]);
  assert.equal((await body("current version", about())).version, "lex/2");
  const stale = await pinned(version);
  assert.equal(stale.headers.get("cache-control"), "no-store");
  assert.equal(stale.status, 409);
  const changed = await pinned("lex/2", { "If-None-Match": etag });
  assert.equal(changed.status, 200);
  assert.notEqual(changed.headers.get("etag"), etag);
  assert.equal((await body("updated entry", Promise.resolve(changed))).entries[0]?.senses[0]?.gloss, "hound");
});

test("a search finds entries by a prefix, folded: the exact spelling, then names last, then the most frequent", async () => {
  const app = setup();
  await loadLexicon(
    env,
    "pl",
    "lex/1",
    [
      glossed("pl:żółw:NOUN", "turtle"),
      glossed("pl:żół:NOUN", "nothing much"),
      glossed("pl:zoo:NOUN", "zoo"),
      glossed("pl:Żółkiew:PROPN", "Zhovkva"),
      glossed("pl:żółty:ADJ", "yellow"),
      glossed("pl:pies:NOUN", "dog"),
    ],
    [],
    { "pl:żółty:ADJ": 410, "pl:żółw:NOUN": 350, "pl:zoo:NOUN": 380, "pl:Żółkiew:PROPN": 500 },
  );
  const search = (q: string) => body("search", client(app).lexicons[":lang"].search.$get({ param: { lang: "pl" }, query: { q } }));
  const lemmas = async (q: string) => (await search(q)).results.map((r) => r.lemma);
  assert.deepEqual(await lemmas("zol"), ["żół", "żółty", "żółw", "Żółkiew"]);
  assert.deepEqual(await lemmas("zo"), ["żółty", "zoo", "żółw", "żół", "Żółkiew"]);
  assert.deepEqual(await lemmas("ŻÓŁTY"), ["żółty"]);
  assert.deepEqual(await lemmas("x"), []);
  const [turtle] = (await search("zolw")).results;
  assert.deepEqual(turtle, { lemmaId: "pl:żółw:NOUN", lemma: "żółw", canonical: null, upos: "NOUN", gloss: "turtle", pronunciation: null });
});

test("a prefix the build ranked many entries for is searched by its ranking, after the keys spelt so", async () => {
  const app = setup();
  await loadLexicon(
    env,
    "pl",
    "lex/1",
    [glossed("pl:za:ADP", "behind"), glossed("pl:zaba:NOUN", "a word first in key order"), glossed("pl:zawsze:ADV", "always")],
    [],
    { "pl:za:ADP": 600, "pl:zaba:NOUN": 100, "pl:zawsze:ADV": 550 },
  );
  await loadSearchPrefix(env, "pl", "lex/1", "za", [{ key: "zawsze", lemma_id: "pl:zawsze:ADV", zipf: 550 }]);
  const search = (q: string) => body("search", client(app).lexicons[":lang"].search.$get({ param: { lang: "pl" }, query: { q } }));
  assert.deepEqual(
    (await search("za")).results.map((r) => r.lemma),
    ["za", "zawsze"],
  );
  assert.deepEqual(
    (await search("zab")).results.map((r) => r.lemma),
    ["zaba"],
  );
});

test("a search for a prefix the build ranked reads its list and the keys spelt so, not every key it starts", async () => {
  await loadLexicon(
    env,
    "pl",
    "lex/1",
    [glossed("pl:za:ADP", "behind"), glossed("pl:zaba:NOUN", "frog"), glossed("pl:zawsze:ADV", "always"), glossed("pl:zbir:NOUN", "thug")],
    [],
    {},
  );
  const rowsRead = async (query: Sql) => {
    const { text, params } = compile(query);
    return (
      await env.LEXICON_PL.prepare(text)
        .bind(...params)
        .all()
    ).meta.rows_read;
  };
  assert.equal(await rowsRead(QUERIES.search("lex/1", "z")), 4);
  await loadSearchPrefix(env, "pl", "lex/1", "z", [{ key: "zawsze", lemma_id: "pl:zawsze:ADV", zipf: 550 }]);
  assert.deepEqual(
    await Promise.all([QUERIES.searchPrefix, QUERIES.searchExact, QUERIES.search].map((query) => rowsRead(query("lex/1", "z")))),
    [1, 0, 1],
  );
});

test("anyone can read it, from any origin", async () => {
  const app = setup();
  const response = await client(app, { Origin: "https://example.com" }).lexicons[":lang"].$get({ param: { lang: "pl" } });
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
});

test("each lookup seeks an index, and none sorts rows the index doesn't give in order", async () => {
  const ids = sql.tuple(["pl:pies:NOUN", "pl:kot:NOUN"]);
  const queries: Record<string, Sql> = {
    spelt: sql`SELECT * FROM entry WHERE lemma_id IN ${QUERIES.spelt("v", "zamek")}`,
    entries: QUERIES.entries("v", ids),
    entriesSpelt: QUERIES.entries("v", QUERIES.spelt("v", "zamek")),
    withSenses: QUERIES.withSenses("v", "pl:pies:NOUN"),
    candidates: QUERIES.candidates("v", "pies"),
    lowercase: QUERIES.lowercase("v", "pies"),
    formAudio: QUERIES.formAudio("v", ["Psa", "psa"]),
    formAudioCharacters: QUERIES.formAudio("v", ["卡斯蒂利亚", ..."卡斯蒂利亚"]),
    incoming: QUERIES.incoming("v", "pl:golić:VERB"),
    featureSets: QUERIES.featureSets("v", [1, 2]),
    search: QUERIES.search("v", "pie"),
    searchPrefix: QUERIES.searchPrefix("v", "pi"),
    searchExact: QUERIES.searchExact("v", "pi"),
    listed: QUERIES.listed("v", ["pl:pies:NOUN", "pl:kot:NOUN"]),
  };
  const plans = await Promise.all(
    Object.entries(queries).map(async ([name, query]) => {
      const { text, params } = compile(query);
      const { results } = await env.LEXICON_PL.prepare(`EXPLAIN QUERY PLAN ${text}`)
        .bind(...params)
        .all<{ detail: string }>();
      return { name, plan: results.map((r) => r.detail) };
    }),
  );
  const wrong = plans.filter(({ plan }) =>
    plan.some(
      (d) =>
        /^SCAN (entry|relation|featureset|form_pronunciation|search_key|search_prefix|target|source)\b/u.test(d) ||
        /USE TEMP B-TREE/u.test(d),
    ),
  );
  assert.deepEqual(wrong, [], wrong.map(({ name, plan }) => `${name}: ${plan.join("; ")}`).join("\n"));
});
