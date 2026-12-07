// Russian paradigm tables: declension by case, an adjective's by gender too, and the
// verb's tenses, imperative, converbs and participles.
import type { Entry, Feats } from "@skolia/shared/schema";
import {
  compact,
  numberColumn,
  numberLabels,
  ONE_ROW,
  oneRow,
  personLabels,
  personRow,
  type Builder,
  type Form,
  type Labels,
  type Shown,
  type Table,
} from "../../paradigm.ts";

// The accusative is two rows where a word has a form for each animacy (большо́го, большо́й)
const CASE_LABELS: Labels = [
  ["Nom", "nom."],
  ["Gen", "gen."],
  ["Par", "part."],
  ["Dat", "dat."],
  ["Acc", "acc."],
  ["Acc Anim", "acc. anim."],
  ["Acc Inan", "acc. inan."],
  ["Ins", "ins."],
  ["Loc", "loc."],
  ["Voc", "voc."],
];
const GENDER_LABELS: Labels = [
  ["Masc", "m."],
  ["Neut", "n."],
  ["Fem", "f."],
  ["Plur", "pl"],
  ["", ""],
];
// A numeral has no number: пять in one column, два by gender
const NUMBER_LABELS: Labels = [...numberLabels(), ["", ""]];

/** A word's gender in the singular; its plural has none. */
function genderColumn(f: Feats): string {
  return f.Number === "Plur" ? "Plur" : (f.Gender ?? "");
}

function nounColumn(f: Feats): string {
  return f.Number ?? "";
}

/** The forms with a row each: an accusative goes under its animacy when the word's
 * accusatives differ by it, and one without an animacy (большу́ю) under both. */
function byCase(forms: Form[]): { forms: Form[]; row: (f: Feats) => string | undefined } {
  const accusatives = forms.filter((f) => f.feats.Case === "Acc");
  const split = accusatives.some((f) => f.feats.Animacy !== undefined) && accusatives.some((f) => f.feats.Animacy === undefined);
  const mixed = new Set(accusatives.map((f) => f.feats.Animacy)).size > 1;
  if (!split && !mixed) return { forms, row: (f) => f.Case };
  const both = forms.flatMap((form): Form[] =>
    form.feats.Case === "Acc" && form.feats.Animacy === undefined
      ? [
          { ...form, feats: { ...form.feats, Animacy: "Anim" } },
          { ...form, feats: { ...form.feats, Animacy: "Inan" } },
        ]
      : [form],
  );
  return { forms: both, row: (f) => (f.Case === "Acc" ? `Acc ${f.Animacy}` : f.Case) };
}

export function layout(builder: Builder, forms: Form[], entry: Pick<Entry, "upos">, shown: Shown): Table[] {
  switch (entry.upos) {
    case "NOUN":
    case "PROPN":
    case "PRON":
      return compact([declension(builder, forms, nounColumn, NUMBER_LABELS)]);
    case "ADJ":
    case "DET":
    case "NUM": {
      const long = forms.filter((f) => f.feats.Case !== undefined);
      return compact([
        declension(builder, long, genderColumn, GENDER_LABELS),
        short(builder, "Short forms", forms),
        builder.list(
          "Comparative",
          forms.filter((f) => f.feats.Degree === "Cmp"),
        ),
      ]);
    }
    case "VERB":
    case "AUX":
      return verbTables(builder, forms, shown);
    default:
      return compact([builder.list("Forms", forms)]);
  }
}

function declension(builder: Builder, forms: Form[], column: (f: Feats) => string, columns: Labels, title = "Declension"): Table | null {
  const cased = byCase(forms);
  return builder.table(title, cased.forms, cased.row, CASE_LABELS, column, columns);
}

function short(builder: Builder, title: string, forms: Form[]): Table | null {
  return builder.table(
    title,
    forms.filter((f) => f.feats.Variant === "Short"),
    oneRow,
    ONE_ROW,
    genderColumn,
    GENDER_LABELS,
  );
}

function verbTables(builder: Builder, forms: Form[], shown: Shown): Table[] {
  const t = shown.feats;
  // A transitive verb's forms in -ся are its passive (стро́ится): shown for a token that is one
  const passive = t.Voice === "Pass" && t.VerbForm !== "Part";
  const own = forms.filter((f) => f.feats.VerbForm === "Part" || (f.feats.Voice === "Pass") === passive);
  const finite = own.filter((f) => f.feats.VerbForm === "Fin");
  const tense = (title: string, value: string): Table | null =>
    builder.table(
      title,
      finite.filter((f) => f.feats.Mood === "Ind" && f.feats.Tense === value),
      personRow,
      personLabels(),
      numberColumn,
      numberLabels(),
    );
  const participle = (title: string, voice: "Act" | "Pass", value: string): (Table | null)[] => {
    const all = own.filter(
      (f) => f.feats.VerbForm === "Part" && f.feats.Tense === value && (f.feats.Voice === "Pass") === (voice === "Pass" || passive),
    );
    const mine = voice === "Pass" ? all : all.filter((f) => (f.feats.Voice === "Pass") === passive);
    const long = mine.filter((f) => f.feats.Variant !== "Short");
    if (t.VerbForm === "Part" && t.Tense === value && (t.Voice === "Pass") === (voice === "Pass")) {
      return [declension(builder, long, genderColumn, GENDER_LABELS, title), short(builder, `${title}, short`, mine)];
    }
    const citation = long.filter((f) => f.feats.Case === "Nom" && f.feats.Gender === "Masc");
    return [builder.list(title, citation)];
  };
  return compact([
    builder.list(
      "Infinitive",
      own.filter((f) => f.feats.VerbForm === "Inf"),
    ),
    tense("Present", "Pres"),
    tense("Future", "Fut"),
    builder.table(
      "Past",
      finite.filter((f) => f.feats.Tense === "Past"),
      oneRow,
      ONE_ROW,
      genderColumn,
      GENDER_LABELS,
    ),
    builder.table(
      "Imperative",
      finite.filter((f) => f.feats.Mood === "Imp"),
      oneRow,
      ONE_ROW,
      numberColumn,
      numberLabels(),
    ),
    builder.list(
      "Adverbial participle",
      own.filter((f) => f.feats.VerbForm === "Conv"),
    ),
    ...participle("Present active participle", "Act", "Pres"),
    ...participle("Past active participle", "Act", "Past"),
    ...participle("Present passive participle", "Pass", "Pres"),
    ...participle("Past passive participle", "Pass", "Past"),
  ]);
}
