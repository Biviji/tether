/**
 * The secret link token. The pairing link opens the app as /?t=<token>.
 *
 * The token stays in the address bar on purpose: "Add to Home Screen" saves the URL that
 * is showing, and an iPhone home-screen app has storage of its own, separate from
 * Safari's, so the saved URL is the only way the token reaches it. It is also kept in
 * localStorage, so the app still has it when opened without one (and then puts it back
 * into the address bar, so that page can be saved correctly too).
 * Everything that talks to the agent asks this module for it.
 */

const STORAGE_KEY = "tether.token";
const PARAM = "t";

let token: string | null = null;

function readStorage(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;                       // private mode, blocked storage
  }
}

function writeStorage(value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Memory and the address bar are enough for this page's lifetime.
  }
}

/**
 * Call once on start-up. Takes the token from the URL if present (a fresh link wins over
 * a stored one), otherwise from storage. Returns it, or null when there is none.
 */
export function initToken(location: Location = window.location, history: History = window.history): string | null {
  const url = new URL(location.href);
  const fromUrl = url.searchParams.get(PARAM);
  if (fromUrl) {
    token = fromUrl;
    writeStorage(fromUrl);
    return token;
  }
  token = readStorage();
  if (token) {
    url.searchParams.set(PARAM, token);
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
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
