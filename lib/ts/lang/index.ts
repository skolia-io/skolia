import type { Lang } from "@skolia/shared/api";
import { english } from "./en/index.ts";
import { french } from "./fr/index.ts";
import { polish } from "./pl/index.ts";
import { russian } from "./ru/index.ts";
import { chinese } from "./zh/index.ts";
import type { Language } from "./types.ts";

export const LANGUAGES: Record<Lang, Language> = {
  en: english,
  fr: french,
  pl: polish,
  ru: russian,
  zh: chinese,
};

/** The language's tag for a lang attribute: zh-Hans for Chinese. */
export function langTag(lang: Lang): string {
  return LANGUAGES[lang].tag;
}
