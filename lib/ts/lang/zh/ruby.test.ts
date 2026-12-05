import assert from "node:assert/strict";
import { test } from "node:test";
import { ruby } from "./ruby.ts";

test("a word with one reading has a syllable above each character", () => {
  assert.deepEqual(ruby("学习", [{ ipa: "/ɕy̯ɛ³⁵ ɕi³⁵/", pinyin: ["xué", "xí"] }]), [
    { text: "学", reading: "xué" },
    { text: "习", reading: "xí" },
  ]);
});

test("the same reading transcribed twice is one reading", () => {
  const said = [
    { ipa: "/ʂu⁵⁵/", pinyin: ["shū"] },
    { ipa: "/ʂu˥/", pinyin: ["shū"] },
  ];
  assert.deepEqual(ruby("书", said), [{ text: "书", reading: "shū" }]);
});

test("characters past the BMP and other scripts are paired by character", () => {
  assert.deepEqual(
    ruby("𠮷野", [{ ipa: "/tɕi³⁵ jɛ²¹⁴/", pinyin: ["jí", "yě"] }])?.map((r) => r.reading),
    ["jí", "yě"],
  );
  assert.deepEqual(ruby("T恤", [{ ipa: "/tʰi⁵⁵ ɕy⁵¹/", pinyin: ["xù"] }]), [
    { text: "T", reading: null },
    { text: "恤", reading: "xù" },
  ]);
});

test("no ruby for several readings, a count that differs, or no pinyin", () => {
  const le = [
    { ipa: "/lɤ/", pinyin: ["le"] },
    { ipa: "/li̯ɑʊ̯²¹⁴/", pinyin: ["liǎo"] },
  ];
  assert.equal(ruby("了", le), null);
  assert.equal(ruby("主儿", [{ ipa: "/ʈʂuɚ²¹⁴/", pinyin: ["zhǔr"] }]), null);
  assert.equal(ruby("书", [{ ipa: "/ʂu⁵⁵/" }]), null);
  assert.equal(ruby("书", []), null);
});
