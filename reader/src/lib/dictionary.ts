import { LANGS, type Lang, type LemmaId } from "@skolia/shared/api";
import * as schemas from "@skolia/shared/schemas";

/** The dictionary's routes: #/dictionary/pl?q=zol, a search; #/dictionary/entry/pl:żółw:NOUN, an entry. */
export type DictionaryRoute =
  | { readonly page: "dictionary"; readonly lang: Lang | null; readonly q: string }
  | { readonly page: "entry"; readonly id: LemmaId };

export function dictionaryHref(lang: Lang, q: string): string {
  return `#/dictionary/${lang}${q === "" ? "" : `?${new URLSearchParams({ q }).toString()}`}`;
}

export function dictionaryEntryHref(id: LemmaId): string {
  return `#/dictionary/entry/${encodeURIComponent(id)}`;
}

export function parseDictionary(hash: string): DictionaryRoute | null {
  const [path = "", query = ""] = hash.split("?");
  const [, encoded] = /^#\/dictionary\/entry\/(.+)$/.exec(path) ?? [];
  if (encoded !== undefined) {
    const id = schemas.LemmaId.safeParse(decodeURIComponent(encoded));
    return id.success ? { page: "entry", id: id.data } : null;
  }
  const match = /^#\/dictionary(?:\/([a-z]+))?$/.exec(path);
  if (match === null) return null;
  const code = match[1];
  const lang = LANGS.find((l) => l === code) ?? null;
  if (code !== undefined && lang === null) return null;
  return { page: "dictionary", lang, q: new URLSearchParams(query).get("q") ?? "" };
}
