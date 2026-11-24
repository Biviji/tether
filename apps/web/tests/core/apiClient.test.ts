import { describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient } from "@/core/api/client";

function respond(status: number, body: unknown = {}) {
  return vi.fn<typeof fetch>().mockImplementation(async () => new Response(JSON.stringify(body), { status }));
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
    await expect(api.getJson("/api/files")).rejects.toMatchObject({ status: 500, message: "PC refused (500)" });
  });
});
