import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/app/(app)/_shell/AppShell";
import { navigation, showView } from "@/app/(app)/_shell/navigation";

describe("AppShell", () => {
  beforeEach(() => showView("files"));

  it("starts on Files with the header and the four main views", () => {
    render(<AppShell />);
    expect(screen.getByRole("img", { name: "Tether" })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(Array.from(nav.querySelectorAll("button")).map((b) => b.textContent)).toEqual(["Files", "Edit", "Git", "Run"]);
    expect(screen.getByRole("button", { name: "Files" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { name: "No files yet" })).toBeInTheDocument();
  });

  it("switches views on the client", async () => {
    render(<AppShell />);
    await userEvent.click(screen.getByRole("button", { name: "Git" }));
    expect(navigation.get().view).toBe("git");
    expect(screen.getByRole("button", { name: "Git" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Files" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("heading", { name: "Git is coming" })).toBeInTheDocument();
  });

  it("shows a view's content once a feature provides it", () => {
    render(<AppShell views={{ files: <p>tether/agent.py</p> }} status={<span>PC connected</span>} />);
    expect(screen.getByText("tether/agent.py")).toBeInTheDocument();
    expect(screen.getByText("PC connected")).toBeInTheDocument();
  });
});
