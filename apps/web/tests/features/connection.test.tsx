import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OfflineBanner } from "@/features/connection/components/OfflineBanner";
import { StatusPill } from "@/features/connection/components/StatusPill";
import { ConnectingScreen } from "@/features/connection/screens/ConnectingScreen";
import { NoComputerScreen } from "@/features/connection/screens/NoComputerScreen";
import { createConnectionStore } from "@/features/connection/store";

const hello = { type: "hello", protocol: "0.2", agent: "0.1.0", root: "tether" } as const;

describe("connection store", () => {
  it("is connecting until the first open, then offline on later drops", () => {
    const c = createConnectionStore();
    expect(c.store.get().status).toBe("connecting");
    c.closed(5000);
    expect(c.store.get()).toMatchObject({ status: "connecting", retryAt: 5000 });   // never got through yet
    c.opened();
    expect(c.store.get()).toMatchObject({ status: "online", everConnected: true, retryAt: null });
    c.closed(9000);
    expect(c.store.get()).toMatchObject({ status: "offline", retryAt: 9000 });
    c.connecting();
    expect(c.store.get().status).toBe("offline");                                 // reconnecting is still offline
  });

  it("remembers who it talks to from hello", () => {
    const c = createConnectionStore();
    c.opened();
    c.hello(hello);
    expect(c.store.get()).toMatchObject({ status: "online", root: "tether", agentVersion: "0.1.0", protocol: "0.2" });
  });

  it("stops at an incompatible agent", () => {
    const c = createConnectionStore();
    c.opened();
    c.hello({ ...hello, protocol: "1.0" });
    c.opened();
    expect(c.store.get().status).toBe("incompatible");
  });

  it("does not let the socket undo an expired link", () => {
    const c = createConnectionStore();
    c.unauthorized();
    c.connecting();
    c.opened();
    c.closed(1);
    expect(c.store.get().status).toBe("unauthorized");
  });
});

describe("StatusPill", () => {
  it.each([
    ["online", "PC connected", "ok"],
    ["connecting", "Connecting", "warn"],
    ["offline", "PC offline", "bad"],
    ["no-token", "No PC", "none"],
    ["unauthorized", "Link expired", "none"],
  ] as const)("shows %s", (status, label, tone) => {
    render(<StatusPill status={status} />);
    expect(screen.getByRole("status")).toHaveTextContent(label);
    expect(screen.getByRole("status")).toHaveAttribute("data-tone", tone);
  });
});

describe("OfflineBanner", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("counts down to the next attempt and can retry now", async () => {
    vi.setSystemTime(10_000);
    const onRetry = vi.fn();
    render(<OfflineBanner retryAt={13_000} onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Retrying in 3 seconds.");
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole("alert")).toHaveTextContent("Retrying in 1 second.");
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole("alert")).toHaveTextContent("Trying again now.");
    vi.useRealTimers();
    await userEvent.click(screen.getByRole("button", { name: "Retry now" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe("connection screens", () => {
  it("shows the connecting steps", () => {
    render(<ConnectingScreen socket="done" files="active" />);
    expect(screen.getByRole("heading", { name: "Finding your PC" })).toBeInTheDocument();
    const steps = screen.getAllByRole("listitem");
    expect(steps.map((s) => s.getAttribute("data-state"))).toEqual(["done", "active"]);
    expect(steps[0]).toHaveTextContent("Reaching your PC (done)");
  });

  it("explains how to link a computer", () => {
    render(<NoComputerScreen reason="no-token" />);
    expect(screen.getByRole("heading", { name: "No computer linked yet" })).toBeInTheDocument();
    expect(screen.getByText(/Scan the QR code/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("offers to check again for an expired link", async () => {
    const onRetry = vi.fn();
    render(<NoComputerScreen reason="unauthorized" onRetry={onRetry} />);
    expect(screen.getByRole("heading", { name: "This link has expired" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
