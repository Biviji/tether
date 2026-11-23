import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearToken, getToken, initToken } from "@/core/session/token";

function visit(path: string) {
  window.history.replaceState(null, "", path);
}
const address = () => window.location.pathname + window.location.search + window.location.hash;

describe("session token", () => {
  beforeEach(() => {
    clearToken();
    window.localStorage.clear();
  });
  afterEach(() => visit("/"));

  it("reads the token from the link and leaves it in the address bar, so Add to Home Screen saves it", () => {
    visit("/?t=secret123&x=1#top");
    expect(initToken()).toBe("secret123");
    expect(getToken()).toBe("secret123");
    expect(address()).toBe("/?t=secret123&x=1#top");
  });

  it("remembers it when opened later without a link, and puts it back in the address bar", () => {
    visit("/?t=secret123");
    initToken();
    visit("/");
    expect(initToken()).toBe("secret123");
    expect(address()).toBe("/?t=secret123");
  });

  it("prefers a fresh link over an old stored token", () => {
    visit("/?t=old");
    initToken();
    visit("/?t=new");
    expect(initToken()).toBe("new");
    visit("/");
    expect(initToken()).toBe("new");
  });

  it("has no token without a link and leaves the address alone", () => {
    visit("/");
    expect(initToken()).toBeNull();
    expect(address()).toBe("/");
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
