import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { applyTheme, readStoredTheme } from "@/lib/theme";
import { mockProgress, renderWithProgress } from "../test-utils";
import { reduceMotion, stubMedia } from "./media";

const root = document.documentElement;
const shown = () => root.getAttribute("data-theme");

beforeEach(() => {
  stubMedia();
  root.setAttribute("data-theme", "light");
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "startViewTransition");
  localStorage.clear();
});

/** Like the real provider, applies the theme as soon as it is asked to. */
const progress = () =>
  mockProgress({
    updatePreferences: vi.fn(async ({ theme }) => {
      if (theme) applyTheme(theme);
    }),
  });

function mockViewTransition() {
  let update!: () => void;
  const start = vi.fn((callback: () => void) => {
    update = callback;
    return { ready: Promise.resolve(), finished: Promise.resolve() };
  });
  Object.defineProperty(document, "startViewTransition", {
    configurable: true,
    value: start,
  });
  root.animate = vi.fn();
  return { start, update: () => update() };
}

describe("ThemeToggle", () => {
  it("names the theme it switches to and saves the choice", async () => {
    const value = progress();
    renderWithProgress(<ThemeToggle />, value);
    await act(async () =>
      fireEvent.click(
        screen.getByRole("button", { name: "Switch to dark theme" }),
      ),
    );
    expect(value.updatePreferences).toHaveBeenCalledWith({ theme: "dark" });
    expect(shown()).toBe("dark");
    expect(
      screen.getByRole("button", { name: "Switch to light theme" }),
    ).toBeInTheDocument();
  });

  it("keeps the old theme until the ink has its snapshot", async () => {
    const { start, update } = mockViewTransition();
    renderWithProgress(<ThemeToggle />, progress());
    await act(async () => fireEvent.click(screen.getByRole("button")));
    expect(start).toHaveBeenCalledTimes(1);
    expect(shown()).toBe("light");
    expect(readStoredTheme()).toBe("dark");
    await act(async () => update());
    expect(shown()).toBe("dark");
    expect(root.animate).toHaveBeenCalledWith(
      expect.objectContaining({ clipPath: expect.any(Array) }),
      expect.objectContaining({
        duration: 480,
        pseudoElement: "::view-transition-new(root)",
      }),
    );
    expect(root).not.toHaveAttribute("data-ink");
  });

  it("is instant with reduced motion", async () => {
    reduceMotion();
    const { start } = mockViewTransition();
    renderWithProgress(<ThemeToggle />, progress());
    await act(async () => fireEvent.click(screen.getByRole("button")));
    expect(start).not.toHaveBeenCalled();
    expect(shown()).toBe("dark");
  });
});
