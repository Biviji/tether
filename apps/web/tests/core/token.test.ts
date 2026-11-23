import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearToken, getToken, initToken } from "@/core/session/token";

function visit(path: string) {
  window.history.replaceState(null, "", path);
}

describe("session token", () => {
  beforeEach(() => {
    clearToken();
    window.sessionStorage.clear();
  });
  afterEach(() => visit("/"));

  it("reads the token from the link and removes it from the address bar", () => {
    visit("/?t=secret123&x=1#top");
    expect(initToken()).toBe("secret123");
    expect(getToken()).toBe("secret123");
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/?x=1#top");
  });

  it("survives a reload in the same tab", () => {
    visit("/?t=secret123");
    initToken();
    visit("/");                                  // the reloaded page has no ?t=
    expect(initToken()).toBe("secret123");
  });

  it("prefers a fresh link over an old stored token", () => {
    visit("/?t=old");
    initToken();
    visit("/?t=new");
    expect(initToken()).toBe("new");
  });

  it("has no token without a link", () => {
    visit("/");
    expect(initToken()).toBeNull();
  });

  it("still works when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    visit("/?t=secret123");
    expect(initToken()).toBe("secret123");
    expect(getToken()).toBe("secret123");
  });

  it("can be forgotten", () => {
    visit("/?t=secret123");
    initToken();
    clearToken();
    visit("/");
    expect(initToken()).toBeNull();
  });
});
