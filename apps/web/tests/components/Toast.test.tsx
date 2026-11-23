import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast, TOAST_DURATION_MS, ToastProvider, useToast, type ToastOptions } from "@/components/Toast";

function Trigger({ message, options }: { message: string; options?: ToastOptions }) {
  const show = useToast();
  return <button onClick={() => show(message, options)}>{message}</button>;
}

describe("Toast", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("shows a message with its tag and hides it after a while", () => {
    render(
      <ToastProvider>
        <Trigger message="Both edits were combined" options={{ tag: "Merged", tone: "ok" }} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("status")).toHaveTextContent("MergedBoth edits were combined");

    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("replaces the current toast and restarts the timer", () => {
    render(
      <ToastProvider>
        <Trigger message="first" />
        <Trigger message="second" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "first" }));
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS - 100));
    fireEvent.click(screen.getByRole("button", { name: "second" }));
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByRole("status")).toHaveTextContent("second");
  });

  it("can be shown from outside React", () => {
    render(<ToastProvider><span /></ToastProvider>);
    act(() => toast("Deleted a.py"));
    expect(screen.getByRole("status")).toHaveTextContent("Deleted a.py");
  });
});
