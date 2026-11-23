/**
 * The secret link token. The pairing link opens the app as /?t=<token>; the app reads it
 * once, keeps it in memory (and sessionStorage, so a reload in the same tab still works),
 * then removes it from the address bar so it doesn't sit in history, screenshots or a
 * shared URL. Everything that talks to the agent asks this module for it.
 */

const STORAGE_KEY = "tether.token";
const PARAM = "t";

let token: string | null = null;

function readStorage(): string | null {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;                       // private mode, blocked storage
  }
}

function writeStorage(value: string | null): void {
  try {
    if (value === null) window.sessionStorage.removeItem(STORAGE_KEY);
    else window.sessionStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Memory is enough for this page's lifetime.
  }
}

/**
 * Call once on start-up. Takes the token from the URL if present (a fresh link wins over
 * a stored one), otherwise from sessionStorage. Returns it, or null when there is none.
 */
export function initToken(location: Location = window.location, history: History = window.history): string | null {
  const url = new URL(location.href);
  const fromUrl = url.searchParams.get(PARAM);
  if (fromUrl) {
    token = fromUrl;
    writeStorage(fromUrl);
    url.searchParams.delete(PARAM);
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
  } else {
    token = readStorage();
  }
  return token;
}

export function getToken(): string | null {
  return token;
}

/** Forget the token, e.g. after the agent refused it (the link was rotated). */
export function clearToken(): void {
  token = null;
  writeStorage(null);
}
