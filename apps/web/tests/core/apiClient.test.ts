import { describe, expect, it, vi } from "vitest";
import { ApiError, OUTDATED_AGENT, createApiClient } from "@/core/api/client";

function respond(status: number, body: unknown = {}) {
  return vi.fn<typeof fetch>().mockImplementation(
    async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  );
}

describe("api client", () => {
  it("adds the token to every call and never caches", async () => {
    const fetcher = respond(200, { root: "tether", files: [] });
    const api = createApiClient(() => "s3cr t", fetcher);
    await expect(api.getJson("/api/files")).resolves.toEqual({ root: "tether", files: [] });
    await api.getJson("/api/files?limit=1");
    expect(fetcher.mock.calls.map((c) => c[0])).toEqual(["/api/files?t=s3cr%20t", "/api/files?limit=1&t=s3cr%20t"]);
    expect(fetcher.mock.calls[0][1]).toEqual({ cache: "no-store" });
  });

  it("reads the token at call time, so a new link takes effect", async () => {
    let token = "old";
    const fetcher = respond(200);
    const api = createApiClient(() => token, fetcher);
    token = "new";
    await api.getJson("/api/files");
    expect(fetcher.mock.calls[0][0]).toBe("/api/files?t=new");
  });

  it("says when the link was refused", async () => {
    const api = createApiClient(() => "x", respond(403));
    const error = await api.getJson("/api/files").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, unauthorized: true, message: "This link has expired" });
  });

  it("turns a network failure into an ApiError", async () => {
    const api = createApiClient(() => "x", vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(api.getJson("/api/files")).rejects.toMatchObject({ status: 0, unauthorized: false });
  });

  it("reports other refusals with their status", async () => {
    const api = createApiClient(() => "x", respond(500));
    await expect(api.getJson("/api/files")).rejects.toMatchObject({ status: 500, code: "error", message: "PC refused (500)" });
  });

  it("passes on the agent's code and message", async () => {
    const api = createApiClient(() => "x", respond(409, { code: "rejected", message: "Pull first, then push." }));
    await expect(api.postJson("/api/git/push")).rejects.toMatchObject({ status: 409, code: "rejected", message: "Pull first, then push." });
  });

  it("says offline when the PC can't be reached", async () => {
    const api = createApiClient(() => "x", vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(api.postJson("/api/git/pull")).rejects.toMatchObject({ code: "offline" });
  });

  it("says the agent is out of date when it doesn't know the call", async () => {
    const page = vi.fn<typeof fetch>().mockResolvedValue(new Response("<!doctype html>", { status: 200, headers: { "Content-Type": "text/html" } }));
    await expect(createApiClient(() => "x", page).getJson("/api/git/status")).rejects.toMatchObject({ code: "outdated", message: OUTDATED_AGENT });
    const missing = vi.fn<typeof fetch>().mockResolvedValue(new Response("Not Found", { status: 404 }));
    await expect(createApiClient(() => "x", missing).getJson("/api/git/status")).rejects.toMatchObject({ code: "outdated" });
  });

  it("posts JSON with the token in the query", async () => {
    const fetcher = respond(200, { ok: 1 });
    const api = createApiClient(() => "x", fetcher);
    await expect(api.postJson("/api/git/stage", { paths: ["a.py"] })).resolves.toEqual({ ok: 1 });
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("/api/git/stage?t=x");
    expect(init).toMatchObject({ method: "POST", cache: "no-store", body: '{"paths":["a.py"]}' });
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
  });
});
