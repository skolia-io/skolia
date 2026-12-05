import assert from "node:assert/strict";
import { test } from "node:test";
import { readingParts } from "./ruby.ts";

test("a reading has a syllable over each character", () => {
  assert.deepEqual(readingParts("学习", ["xué", "xí"]), [
    { text: "学", pinyin: "xué" },
    { text: "习", pinyin: "xí" },
  ]);
});

test("characters past the BMP and other scripts are paired by character", () => {
  assert.deepEqual(
    readingParts("𠮷野", ["jí", "yě"])?.map((r) => r.pinyin),
    ["jí", "yě"],
  );
  assert.deepEqual(readingParts("T恤", ["xù"]), [
    { text: "T", pinyin: null },
    { text: "恤", pinyin: "xù" },
  ]);
});

test("a name's middle dot has no syllable", () => {
  assert.deepEqual(
    readingParts("列夫·托", ["liè", "fū", "tuō"])?.map((r) => r.pinyin),
    ["liè", "fū", null, "tuō"],
  );
});

test("no parts for a count that differs, or no syllables", () => {
  assert.equal(readingParts("主儿", ["zhǔr"]), null);
  assert.equal(readingParts("书", []), null);
});
