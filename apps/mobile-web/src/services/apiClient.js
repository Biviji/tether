/**
 * HTTP client for the desktop agent. Adds the secret link token to every call,
 * so features only say which endpoint they want.
 */
export function createApiClient(token) {
  async function getJson(path) {
    const separator = path.includes("?") ? "&" : "?";
    const response = await fetch(`${path}${separator}t=${encodeURIComponent(token)}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`PC refused (${response.status})`);
    return response.json();
  }

  return { getJson };
}
