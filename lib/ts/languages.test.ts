import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LANGS } from "./api.ts";

test("LANGS is languages.json's languages", () => {
  const languages: unknown = JSON.parse(readFileSync(new URL("../../languages.json", import.meta.url), "utf8"));
  assert.deepEqual([...LANGS], Object.keys(languages as object));
});
