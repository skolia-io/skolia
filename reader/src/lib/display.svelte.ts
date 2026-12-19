// How the reader shows a text (Settings' rubyOverWords, textScale and textScaleByLang):
// signed in, the account's settings; signed out, this browser's.
import { isLang, MAX_TEXT_SCALE, MIN_TEXT_SCALE, type Lang, type Settings, type User } from "@skolia/shared/api";
import { browserStorage } from "@skolia/lexicon-ui/storage";

export type Display = Pick<Settings, "rubyOverWords" | "textScale" | "textScaleByLang">;

const KEYS: Readonly<Record<keyof Display, string>> = {
  rubyOverWords: "skolia:ruby-over-words",
  textScale: "skolia:text-scale",
  textScaleByLang: "skolia:text-scale-by-lang",
};

const DEFAULTS: Display = { rubyOverWords: false, textScale: 1, textScaleByLang: {} };

const isScale = (value: unknown): value is number => typeof value === "number" && value >= MIN_TEXT_SCALE && value <= MAX_TEXT_SCALE;

function readJson(storage: Storage | undefined, key: string): unknown {
  try {
    const stored = storage?.getItem(key);
    return stored == null ? undefined : JSON.parse(stored);
  } catch {
    return undefined;
  }
}

/** What this browser has kept, each setting that's missing or isn't one it could have
 * saved taking its default. */
function readLocal(storage: Storage | undefined): Display {
  const ruby = readJson(storage, KEYS.rubyOverWords);
  const scale = readJson(storage, KEYS.textScale);
  const byLang = readJson(storage, KEYS.textScaleByLang);
  return {
    rubyOverWords: typeof ruby === "boolean" ? ruby : DEFAULTS.rubyOverWords,
    textScale: isScale(scale) ? scale : DEFAULTS.textScale,
    textScaleByLang:
      typeof byLang === "object" && byLang !== null
        ? Object.fromEntries(Object.entries(byLang).filter(([lang, scale]) => isLang(lang) && isScale(scale)))
        : DEFAULTS.textScaleByLang,
  };
}

/** This browser's settings, for when nobody's signed in. */
export const device: Display = $state(readLocal(browserStorage()));

export function setDevice(changed: Partial<Display>, storage = browserStorage()): void {
  Object.assign(device, changed);
  try {
    for (const key of Object.keys(changed) as (keyof Display)[]) storage?.setItem(KEYS[key], JSON.stringify(changed[key]));
  } catch {
    // Full or blocked: they last until the page is closed
  }
}

/** The settings that apply: the account's once they've come, or this browser's when
 * signed out. */
export function display(user: User | null | undefined, settings: Settings | undefined): Display {
  return user === null ? device : (settings ?? DEFAULTS);
}

/** The reading text's size in a language, as a multiplier of its usual size. */
export function textScale({ textScale, textScaleByLang }: Display, lang: Lang): number {
  return textScaleByLang[lang] ?? textScale;
}
