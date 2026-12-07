import assert from "node:assert/strict";
import { test } from "node:test";
import type { Entry, Feats } from "@skolia/shared/schema";
import { formTables, type Layout } from "../../paradigm.ts";
import { layout } from "./paradigm.ts";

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
        ["учёный", [0]],
        ["учёного", [1]],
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

const GOROD: Pick<Entry, "upos" | "paradigms"> = {
  upos: "NOUN",
  paradigms: [
    {
      homonym: "",
      forms: [
        ["город", [0]],
        ["города", [1], "го́рода"],
        ["города", [2], "города́"],
      ],
    },
  ],
};
const GOROD_SETS: Record<number, Feats> = {
  0: { Case: "Nom", Number: "Sing" },
  1: { Case: "Gen", Number: "Sing" },
  2: { Case: "Nom", Number: "Plur" },
};

test("a table shows the stress, and marks the one of two forms printed alike that the token is", () => {
  const [table] = formTables((id) => GOROD_SETS[id], GOROD, { text: "города", feats: { Case: "Nom", Number: "Plur" } }, layout);
  assert.deepEqual(table?.columns, ["sg", "pl"]);
  assert.deepEqual(
    table?.rows.map((row) => [row.label, ...row.cells]),
    [
      ["nom.", [{ text: "город", current: false }], [{ text: "города́", current: true }]],
      ["gen.", [{ text: "го́рода", current: false }], []],
    ],
  );
});

const STARYJ: Pick<Entry, "upos" | "paradigms"> = {
  upos: "ADJ",
  paradigms: [
    {
      homonym: "",
      forms: [
        ["старый", [0, 2], "ста́рый"],
        ["старого", [1], "ста́рого"],
        ["старую", [3], "ста́рую"],
      ],
    },
  ],
};
const STARYJ_SETS: Record<number, Feats> = {
  0: { Case: "Nom", Gender: "Masc", Number: "Sing" },
  1: { Animacy: "Anim", Case: "Acc", Gender: "Masc", Number: "Sing" },
  2: { Animacy: "Inan", Case: "Acc", Gender: "Masc", Number: "Sing" },
  3: { Case: "Acc", Gender: "Fem", Number: "Sing" },
};

test("an adjective's accusative has a row for each animacy, the feminine in both", () => {
  const [table] = formTables(
    (id) => STARYJ_SETS[id],
    STARYJ,
    { text: "старую", feats: { Case: "Acc", Gender: "Fem", Number: "Sing" } },
    layout,
  );
  assert.deepEqual(table?.columns, ["m.", "f."]);
  assert.deepEqual(
    table?.rows.map((row) => [row.label, ...row.cells.map((cell) => cell.map((form) => form.text).join())]),
    [
      ["nom.", "ста́рый", ""],
      ["acc. anim.", "ста́рого", "ста́рую"],
      ["acc. inan.", "ста́рый", "ста́рую"],
    ],
  );
});
