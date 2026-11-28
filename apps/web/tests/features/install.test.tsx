import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isIosBrowserTab } from "@/core/viewport";
import { InstallSheet } from "@/features/install/components/InstallSheet";
import { createInstallStore } from "@/features/install/store";

function memory() {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

describe("install offer", () => {
  afterEach(() => {
    delete (navigator as Navigator & { standalone?: boolean }).standalone;
  });

  it("is only made in an iOS Safari tab", () => {
    expect(isIosBrowserTab()).toBe(false);                         // not iOS: no navigator.standalone
    Object.defineProperty(navigator, "standalone", { value: false, configurable: true });
    expect(isIosBrowserTab()).toBe(true);
    Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
    expect(isIosBrowserTab()).toBe(false);                         // already on the home screen
    expect(createInstallStore(false, memory()).store.get().offer).toBe(false);
  });

  it("Not now hides it until next time; Got it for good", () => {
    const storage = memory();
    const first = createInstallStore(true, storage);
    expect(first.store.get().offer).toBe(true);
    first.later();
    expect(first.store.get().offer).toBe(false);
    const second = createInstallStore(true, storage);
    expect(second.store.get().offer).toBe(true);
    second.done();
    expect(createInstallStore(true, storage).store.get().offer).toBe(false);
  });

  it("still works when storage is blocked", () => {
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    const install = createInstallStore(true, blocked);
    expect(install.store.get().offer).toBe(true);
    expect(() => install.done()).not.toThrow();
  });
});

describe("Install sheet", () => {
  it("explains the three steps and offers Not now and Got it", async () => {
    const onLater = vi.fn();
    const onDone = vi.fn();
    render(<InstallSheet open onLater={onLater} onDone={onDone} />);
    const sheet = screen.getByRole("dialog", { name: "Add Tether to Home Screen" });
    expect(sheet).toHaveTextContent("Tap the Share button in your browser");
    expect(sheet).toHaveTextContent("Choose Add to Home Screen");
    expect(sheet).toHaveTextContent("Tap Add");
    await userEvent.click(screen.getByRole("button", { name: "Not now" }));
    await userEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(onLater).toHaveBeenCalledOnce();
    expect(onDone).toHaveBeenCalledOnce();
  });
});
