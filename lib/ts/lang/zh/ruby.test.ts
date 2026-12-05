import assert from "node:assert/strict";
import { test } from "node:test";
import { ruby } from "./ruby.ts";

test("a word with one reading has a syllable above each character", () => {
  assert.deepEqual(ruby("学习", [["xué", "xí"]]), [
    { text: "学", reading: "xué" },
    { text: "习", reading: "xí" },
  ]);
});

test("the same reading transcribed twice is one reading", () => {
  assert.deepEqual(ruby("书", [["shū"], ["shū"]]), [{ text: "书", reading: "shū" }]);
});

test("characters past the BMP and other scripts are paired by character", () => {
  assert.deepEqual(
    ruby("𠮷野", [["jí", "yě"]])?.map((r) => r.reading),
    ["jí", "yě"],
  );
  assert.deepEqual(ruby("T恤", [["xù"]]), [
    { text: "T", reading: null },
    { text: "恤", reading: "xù" },
  ]);
});

test("no ruby for several readings, a count that differs, or none", () => {
  assert.equal(ruby("了", [["le"], ["liǎo"]]), null);
  assert.equal(ruby("主儿", [["zhǔr"]]), null);
  assert.equal(ruby("书", []), null);
});

test("a name's middle dot gets no reading", () => {
  assert.deepEqual(
    ruby("列夫·托", [["liè", "fū", "tuō"]])?.map((r) => r.reading),
    ["liè", "fū", null, "tuō"],
  );
});
