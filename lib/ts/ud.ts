// Universal Dependencies labels in plain English, for the word sheet.
import type { Case, Feats, Token, Upos } from "@skolia/shared/schema";

export const UPOS_LABEL: Record<Upos, string> = {
  ADJ: "adjective",
  ADP: "preposition",
  ADV: "adverb",
  AUX: "auxiliary",
  CCONJ: "conjunction",
  DET: "determiner",
  INTJ: "interjection",
  NOUN: "noun",
  NUM: "numeral",
  PART: "particle",
  PRON: "pronoun",
  PROPN: "proper noun",
  PUNCT: "punctuation",
  SCONJ: "conjunction",
  SYM: "symbol",
  VERB: "verb",
  X: "other",
};

/** For "Why genitive?" */
export const CASE_NAME: Record<Case, string> = {
  Nom: "nominative",
  Gen: "genitive",
  Dat: "dative",
  Acc: "accusative",
  Ins: "instrumental",
  Loc: "locative",
  Voc: "vocative",
  Par: "partitive",
};

// Feature values shown on the sheet, in reading order. Features not listed (AdpType,
// Variant, PrepCase, ...) are shown only in the raw view.
const SHOWN: { [K in keyof Feats]?: Partial<Record<NonNullable<Feats[K]>, string>> } = {
  VerbForm: {
    Part: "participle",
    Vnoun: "verbal noun",
    Inf: "infinitive",
    Conv: "adverbial participle",
  },
  Voice: { Pass: "passive", Act: "", Cau: "causative", Mid: "middle" },
  Mood: { Imp: "imperative", Cnd: "conditional", Sub: "subjunctive" },
  Tense: { Pres: "present", Past: "past", Fut: "future", Imp: "imperfect" },
  Person: { "0": "impersonal", "1": "1st person", "2": "2nd person", "3": "3rd person" },
  Case: CASE_NAME,
  Number: { Sing: "singular", Plur: "plural", Ptan: "plural only" },
  Gender: { Masc: "masculine", Fem: "feminine", Neut: "neuter" },
  Animacy: { Hum: "personal", Nhum: "animate", Inan: "inanimate", Anim: "animate" },
  Aspect: { Imp: "imperfective", Perf: "perfective", Prog: "progressive" },
  Degree: { Cmp: "comparative", Sup: "superlative" },
  Polarity: { Neg: "negated" },
  PronType: {
    Prs: "personal",
    Int: "interrogative",
    Rel: "relative",
    Dem: "demonstrative",
    Ind: "indefinite",
    Tot: "total",
    Neg: "negative",
  },
};

export function featureWords(feats: Feats): string[] {
  const words: string[] = [];
  const values = feats as Record<string, string | undefined>;
  for (const [key, labels] of Object.entries(SHOWN) as [string, Record<string, string>][]) {
    const value = values[key];
    const label = value === undefined ? undefined : labels[value];
    if (label) words.push(label);
  }
  return words;
}

/** What a case word is: before its noun a preposition (w domu, 在家), after it a postposition
 * (上 in 桌子上), and a particle (的 in 他的书) wherever it stands. */
export type Marker = "preposition" | "postposition" | "particle";

/** The word comes after the word it hangs from. */
function follows(token: Token, index: number): boolean {
  return token.head !== null && token.head < index;
}

export function markerOf(token: Token, index: number): Marker {
  if (token.upos === "PART") return "particle";
  return follows(token, index) ? "postposition" : "preposition";
}

/** A word's part of speech: an adposition after its noun is a postposition. */
export function posLabel(token: Token, index: number): string {
  return token.upos === "ADP" && follows(token, index) ? "postposition" : UPOS_LABEL[token.upos];
}

const MARKER_ROLE: Record<Marker, string> = {
  preposition: "preposition of",
  postposition: "postposition of",
  particle: "particle marking",
};

// Dependency relations as "the word is the ___ of its head"
const DEPREL_LABEL: Partial<Record<string, string>> = {
  nsubj: "subject of",
  "nsubj:pass": "subject of",
  obj: "object of",
  iobj: "indirect object of",
  obl: "adverbial phrase of",
  "obl:arg": "complement of",
  "obl:agent": "agent of",
  "obl:patient": "object (with 把) of",
  nmod: "modifier of",
  "nmod:arg": "complement of",
  "nmod:tmod": "time phrase modifying",
  amod: "adjective describing",
  det: "determiner of",
  "det:poss": "possessive of",
  advmod: "adverb modifying",
  cc: "conjunction joining",
  conj: "coordinated with",
  mark: "introduces",
  "mark:adv": "makes an adverb of",
  "mark:rel": "ends the describing clause of",
  aux: "auxiliary of",
  "aux:pass": "passive auxiliary of",
  cop: "copula of",
  expl: "reflexive marker of",
  "expl:pv": "reflexive marker of",
  xcomp: "complement of",
  ccomp: "clause complement of",
  acl: "clause modifying",
  "acl:relcl": "relative clause on",
  advcl: "clause modifying",
  nummod: "number modifying",
  clf: "measure word with",
  compound: "in a compound with",
  "compound:ext": "links how far or how well to",
  discourse: "discourse word in",
  "discourse:sp": "sentence particle on",
  dislocated: "set apart from",
  flat: "part of the name",
  fixed: "part of the phrase",
  appos: "apposition to",
  parataxis: "aside to",
};

/** The word's relation to its head for the sheet, or null for the main word and punctuation. */
export function roleLabel(token: Token, index: number): string | null {
  const { deprel } = token;
  if (deprel === null || deprel === "root" || deprel === "punct") return null;
  if (deprel === "case") return MARKER_ROLE[markerOf(token, index)];
  // A subordinator after its clause (时 in 吃饭时) doesn't introduce it
  if (deprel === "mark" && follows(token, index)) return "ends the clause of";
  return DEPREL_LABEL[deprel] ?? DEPREL_LABEL[deprel.split(":")[0] ?? ""] ?? `${deprel} of`;
}
