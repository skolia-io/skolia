import assert from "node:assert/strict";
import { test } from "node:test";
import { LemmaId } from "@skolia/shared/schemas";
import { dictionaryRoutes } from "./routes.ts";

test("a search and an entry are parsed from the hrefs they make, under either prefix", () => {
  const id = LemmaId.parse("pl:żółw:NOUN");
  for (const prefix of ["#/dictionary", "#"]) {
    const routes = dictionaryRoutes(prefix);
    assert.deepEqual(routes.parse(routes.searchHref("pl", "zol w")), { page: "dictionary", lang: "pl", q: "zol w" });
    assert.deepEqual(routes.parse(routes.entryHref(id)), { page: "entry", id });
    assert.deepEqual(routes.parse(routes.languagesHref), { page: "dictionary", lang: null, q: "" });
    assert.equal(routes.parse(`${prefix}/xx/`), null);
  }
  assert.equal(dictionaryRoutes("#/dictionary").parse("#/list"), null);
});
