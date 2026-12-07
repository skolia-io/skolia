// What the lexicon is licensed under and who to credit, in every response. Its senses,
// relations and pronunciations (and English, French and Russian forms) are Wiktionary's, through
// kaikki.org's extracts, under CC BY-SA 4.0, so the lexicon is too: share-alike carries
// over to what's made from it. Polish forms are Morfeusz 2's, generated from SGJP under
// BSD 2-clause. Polish entries also carry Walenty valency frames and may link to
// Wikimedia Commons recordings, whose files have individual credits and licences. Chinese
// entries are filed under the simplified spellings CC-CEDICT gives, under CC BY-SA 4.0, and
// a character's most customary reading comes first, as Unicode's Unihan database gives it,
// under the Unicode License v3.
import type { Lang } from "@skolia/shared/api";

/** A licence: its SPDX identifier, its deed and a sentence that says it. */
export type License = { readonly type: string; readonly url: string; readonly text: string };

/** Where part of an entry comes from, credited as CC licences ask: its title, author,
 * source and licence (an SPDX identifier). via: where skolia took it from, when that isn't
 * the source itself. */
export type Attribution = {
  readonly title: string;
  readonly author: string;
  readonly url: string;
  readonly license: string;
  readonly via?: string;
  readonly provides: string;
};

export const LICENSE: License = {
  type: "CC-BY-SA-4.0",
  url: "https://creativecommons.org/licenses/by-sa/4.0/",
  text:
    "This lexicon is licensed under a Creative Commons Attribution-ShareAlike 4.0 International License. " +
    "It's adapted from Wiktionary and the other sources each entry credits; credit them, and share what you make from it under the same licence.",
};

/** The License header (RFC 8288) every response has, as well as the license in its body. */
export const LICENSE_LINK = `<${LICENSE.url}>; rel="license"`;

/** Each language's section heading on English Wiktionary, which kaikki.org extracts. */
const WIKTIONARY_SECTION: Record<Lang, string> = { en: "English", fr: "French", pl: "Polish", ru: "Russian", zh: "Chinese" };

const WIKTIONARY = {
  author: "Wiktionary contributors",
  license: "CC-BY-SA-4.0",
  via: "https://kaikki.org",
} as const;

/** What a language's Wiktionary entries give, and the sources besides. */
const PROVIDES: Record<Lang, { readonly wiktionary: string; readonly others: readonly Attribution[] }> = {
  en: { wiktionary: "senses, relations, pronunciations and forms", others: [] },
  fr: { wiktionary: "senses, relations, pronunciations and forms", others: [] },
  pl: {
    wiktionary: "senses, relations and pronunciations",
    others: [
      {
        title: "Morfeusz 2 and the Grammatical Dictionary of Polish (SGJP)",
        // As morfeusz.sgjp.pl/doc/license/ names them: the inflection data's authors, and the program's copyright holder
        author:
          "Zygmunt Saloni, Włodzimierz Gruszczyński, Marcin Woliński, Robert Wołosz and Danuta Skowrońska (SGJP data); " +
          "Instytut Podstaw Informatyki PAN (Morfeusz 2)",
        url: "http://morfeusz.sgjp.pl",
        license: "BSD-2-Clause",
        provides: "forms",
      },
    ],
  },
  ru: { wiktionary: "senses, relations, pronunciations and forms", others: [] },
  zh: {
    wiktionary: "senses and pronunciations",
    others: [
      {
        title: "CC-CEDICT",
        author: "MDBG and CC-CEDICT contributors",
        url: "https://cc-cedict.org",
        license: "CC-BY-SA-4.0",
        provides: "simplified spellings",
      },
      {
        title: "Unihan database",
        author: "Unicode, Inc.",
        url: "https://www.unicode.org/reports/tr38/",
        license: "Unicode-3.0",
        provides: "the most customary reading of a character",
      },
    ],
  },
};

/** The page on English Wiktionary for the lemma, at the language's section. */
export function wiktionaryUrl(lang: Lang, lemma: string): string {
  return `https://en.wiktionary.org/wiki/${encodeURIComponent(lemma)}#${WIKTIONARY_SECTION[lang]}`;
}

/** The sources of a language's lexicon as a whole. */
export function sources(lang: Lang): readonly Attribution[] {
  const { wiktionary, others } = PROVIDES[lang];
  const entries = [{ title: "Wiktionary", url: "https://en.wiktionary.org", provides: wiktionary, ...WIKTIONARY }, ...others];
  if (lang !== "pl") return entries;
  return [
    ...entries,
    {
      title: "Walenty",
      author: "Institute of Computer Science, Polish Academy of Sciences",
      url: "http://zil.ipipan.waw.pl/Walenty",
      license: "CC-BY-SA-4.0",
      provides: "verb valency",
    },
  ];
}

/** The sources of one entry: its Wiktionary page, and the language's other sources. */
export function attribution(lang: Lang, lemma: string): readonly Attribution[] {
  const { wiktionary, others } = PROVIDES[lang];
  return [{ title: lemma, url: wiktionaryUrl(lang, lemma), provides: wiktionary, ...WIKTIONARY }, ...others];
}
