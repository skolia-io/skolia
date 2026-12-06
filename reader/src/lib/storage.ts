/** The browser's local storage, or undefined where there's none: it can be missing or
 * throw, in a private window or with site data blocked. */
export function browserStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}
