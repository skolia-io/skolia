import assert from "node:assert/strict";
import { test } from "node:test";
import type { Entry, Feats } from "@skolia/shared/schema";
import { formTables, type Layout } from "../../paradigm.ts";

const FEATURE_SETS: Record<number, Feats> = {
  0: { Case: "Nom", Number: "Sing" },
  1: { Case: "Gen", Number: "Sing" },
};
const UCHENYJ: Pick<Entry, "upos" | "paradigms"> = {
  upos: "NOUN",
  paradigms: [
    {
      homonym: "",
      forms: [
        ["учёный", [0], [2]],
        ["учёного", [1], [2]],
      ],
    },
  ],
};
const list: Layout = (builder, forms) => [builder.list("", forms)].filter((table) => table !== null);

test("a token printed without the dots of ё is its form with them", () => {
  const tables = formTables((id) => FEATURE_SETS[id], UCHENYJ, { text: "Ученого", feats: { Case: "Gen", Number: "Sing" } }, list);
  const current = tables.flatMap((table) => table.rows.flatMap((row) => row.cells.flat())).filter((cell) => cell.current);
  assert.deepEqual(current, [{ text: "учёного", current: true }]);
});
