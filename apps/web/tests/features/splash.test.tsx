import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SplashScreen } from "@/features/connection/screens/SplashScreen";

describe("Splash screen", () => {
  it("shows the name while the app starts", () => {
    render(<SplashScreen />);
    const splash = screen.getByRole("main", { name: "Tether is starting" });
    expect(splash).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("heading", { name: "Tether" })).toBeInTheDocument();
  });
});
