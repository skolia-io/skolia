import assert from "node:assert/strict";
import { test } from "node:test";
import type { Pronunciation } from "@skolia/shared/schema";
import { mainPronunciations, pinyinText, relationLabel } from "./lexicon.ts";

test("a relation reads as how the word stands to its target", () => {
  assert.equal(relationLabel({ kind: "aspect-partner", lemma: "zrobić", aspect: "Perf" }), "perfective partner");
  assert.equal(relationLabel({ kind: "derived-from", lemma: "golić", how: "perfective" }), "perfective of");
  assert.equal(relationLabel({ kind: "derived-from", lemma: "pisać", how: "noun-from-verb" }), "noun from");
  assert.equal(relationLabel({ kind: "variant-of", lemma: "bzykać", tags: ["regional"] }), "regional form of");
  assert.equal(relationLabel({ kind: "variant-of", lemma: "x", tags: [] }), "variant of");
});

test("the main pronunciations are the first of each accent, and every reading", () => {
  const uk: Pronunciation = { ipa: "/ˈfæm.lɪ/", accents: ["UK"] };
  const us: Pronunciation = { ipa: "/ˈfæm.li/", accents: ["US"] };
  assert.deepEqual(mainPronunciations([uk, { ipa: "/ˈfæ.mə.li/", accents: ["UK"] }, us]), [uk, us]);
  const readings = [
    { ipa: "/lɤ/", pinyin: ["le"] },
    { ipa: "/li̯ɑʊ̯²¹⁴/", pinyin: ["liǎo"] },
    { ipa: "/li̯ɑʊ̯⁵¹/", pinyin: ["liào"] },
  ];
  assert.deepEqual(mainPronunciations(readings), readings);
});

test("pinyin joins its syllables, with an apostrophe before a, o or e", () => {
  assert.equal(pinyinText(["xué", "xí"]), "xuéxí");
  assert.equal(pinyinText(["xī", "ān"]), "xī'ān");
  assert.equal(pinyinText(["Ōu", "ōu"]), "Ōu'ōu");
  assert.equal(pinyinText(["ài"]), "ài");
});
