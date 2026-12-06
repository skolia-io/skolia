// Whether the reader shows each word's reading over it (Settings' rubyOverWords): signed
// in, the account's setting; signed out, this browser's.
import type { Settings, User } from "@skolia/shared/api";
import { browserStorage } from "./storage.ts";

const KEY = "skolia:ruby-over-words";

function readLocal(storage: Storage | undefined): boolean {
  try {
    return storage?.getItem(KEY) === "true";
  } catch {
    return false;
  }
}

/** This browser's setting, for when nobody's signed in. */
export const device = $state({ rubyOverWords: readLocal(browserStorage()) });

export function setDeviceRubyOverWords(on: boolean, storage = browserStorage()): void {
  device.rubyOverWords = on;
  try {
    storage?.setItem(KEY, String(on));
  } catch {
    // Full or blocked: it lasts until the page is closed
  }
}

/** The setting that applies: the account's once its settings have come, or this
 * browser's when signed out. */
export function rubyOverWords(user: User | null | undefined, settings: Settings | undefined): boolean {
  return user === null ? device.rubyOverWords : (settings?.rubyOverWords ?? false);
}
