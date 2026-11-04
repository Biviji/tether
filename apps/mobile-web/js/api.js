/**
 * HTTP calls to the desktop agent.
 */

export async function fetchFiles(token) {
  const res = await fetch(`/api/files?t=${encodeURIComponent(token)}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`PC refused (${res.status})`);
  return res.json(); // { root: string, files: string[] }
}
