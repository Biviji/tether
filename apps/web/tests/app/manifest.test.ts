import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const manifest = JSON.parse(readFileSync(join(__dirname, "../../public/manifest.webmanifest"), "utf8"));

describe("web manifest", () => {
  it("has no start_url, so the home-screen icon keeps the link token", () => {
    // With a start_url, iOS opens that address instead of the saved /?t=<token> one.
    expect(manifest.start_url).toBeUndefined();
    expect(manifest.scope).toBeUndefined();
  });

  it("names the app and lists its icons", () => {
    expect(manifest).toMatchObject({ name: "Tether", short_name: "Tether", display: "standalone" });
    expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toContain("512x512");
  });
});
