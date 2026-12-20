import { LANGS, type Lang, type LemmaId } from "@skolia/shared/api";
import * as schemas from "@skolia/shared/schemas";

/** A search, {prefix}/pl?q=zol, or an entry, {prefix}/entry/pl:żółw:NOUN. */
export type DictionaryRoute =
  | { readonly page: "dictionary"; readonly lang: Lang | null; readonly q: string }
  | { readonly page: "entry"; readonly id: LemmaId };

export type DictionaryRoutes = {
  /** The languages to pick a search's from. */
  readonly languagesHref: string;
  readonly searchHref: (lang: Lang, q: string) => string;
  readonly entryHref: (id: LemmaId) => string;
  /** The route a location hash is, or null when it's none of the dictionary's. */
  readonly parse: (hash: string) => DictionaryRoute | null;
};

/** The dictionary's routes under a hash prefix: #/dictionary in skolia, # in the lexicon app. */
export function dictionaryRoutes(prefix: string): DictionaryRoutes {
  const escaped = prefix.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
  const entryPath = new RegExp(`^${escaped}/entry/(.+)$`);
  const searchPath = new RegExp(`^${escaped}(?:/([a-z]+))?/?$`);
  return {
    languagesHref: `${prefix}/`,
    searchHref: (lang, q) => `${prefix}/${lang}${q === "" ? "" : `?${new URLSearchParams({ q }).toString()}`}`,
    entryHref: (id) => `${prefix}/entry/${encodeURIComponent(id)}`,
    parse(hash) {
      const [path = "", query = ""] = hash.split("?");
      const [, encoded] = entryPath.exec(path) ?? [];
      if (encoded !== undefined) {
        const id = schemas.LemmaId.safeParse(decodeURIComponent(encoded));
        return id.success ? { page: "entry", id: id.data } : null;
      }
      const match = searchPath.exec(path);
      if (match === null) return null;
      const code = match[1];
      const lang = LANGS.find((l) => l === code) ?? null;
      if (code !== undefined && lang === null) return null;
      return { page: "dictionary", lang, q: new URLSearchParams(query).get("q") ?? "" };
    },
  };
}
