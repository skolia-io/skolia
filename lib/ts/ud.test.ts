import assert from "node:assert/strict";
import { test } from "node:test";
import type { Deprel, Token, Upos } from "@skolia/shared/schema";
import { featureWords, roleLabel } from "./ud.ts";

/** A token hanging from `head`, as the word at `index`. */
const role = (deprel: Deprel, head: number, index: number, upos: Upos = "NOUN"): string | null => {
  const token: Token = { start: 0, end: 1, text: "x", lemma: "x", lemma_id: null, upos, xpos: null, feats: {}, head, deprel };
  return roleLabel(token, index);
};

test("a case word is a preposition before its noun, a postposition after it, and a particle wherever it is", () => {
  assert.equal(role("case", 1, 0, "ADP"), "preposition of");
  assert.equal(role("case", 0, 1, "ADP"), "postposition of");
  assert.equal(role("case", 0, 1, "PART"), "particle marking");
});

test("a marker after its clause ends it rather than introducing it", () => {
  assert.equal(role("mark", 2, 0, "SCONJ"), "introduces");
  assert.equal(role("mark", 0, 2, "NOUN"), "ends the clause of");
});

test("Chinese relations have their own wording, and others fall back to their base", () => {
  assert.equal(role("clf", 0, 1), "measure word with");
  assert.equal(role("mark:rel", 0, 1, "PART"), "ends the describing clause of");
  assert.equal(role("mark:adv", 0, 1, "PART"), "makes an adverb of");
  assert.equal(role("discourse:sp", 0, 1, "PART"), "sentence particle on");
  assert.equal(role("obl:patient", 2, 1), "object (with 把) of");
  assert.equal(role("nmod:tmod", 2, 1), "time phrase modifying");
  assert.equal(role("compound:ext", 1, 0, "PART"), "links how far or how well to");
  assert.equal(role("nsubj:outer", 1, 0), "subject of");
  assert.equal(role("root", 0, 0, "VERB"), null);
});

test("progressive aspect and causative voice are shown", () => {
  assert.deepEqual(featureWords({ Aspect: "Prog" }), ["progressive"]);
  assert.deepEqual(featureWords({ Voice: "Cau" }), ["causative"]);
});
