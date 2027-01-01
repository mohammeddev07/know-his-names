import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SettingsView } from "@/components/settings/settings-view";
import { mockProgress, renderWithProgress } from "./test-utils";

describe("settings", () => {
  it("starts with both review types and automatic answers, Names first", () => {
    renderWithProgress(<SettingsView />);
    expect(screen.getByRole("radio", { name: "Mixed" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Automatic" })).toBeChecked();
    const modes = screen.getByRole("group", { name: "Review mode" });
    expect(
      Array.from(modes.querySelectorAll("label"), (l) => l.textContent),
    ).toEqual(["Name", "Meaning", "Mixed"]);
  });

  it("saves the review mode and the Name answer style", async () => {
    const value = mockProgress({ updatePreferences: vi.fn(async () => {}) });
    renderWithProgress(<SettingsView />, value);
    await userEvent.click(screen.getByRole("radio", { name: "Name" }));
    expect(value.updatePreferences).toHaveBeenCalledWith({
      reviewMode: "name",
    });
    await userEvent.click(screen.getByRole("radio", { name: "Reveal" }));
    expect(value.updatePreferences).toHaveBeenCalledWith({
      nameAnswerStyle: "reveal",
    });
  });

  it("shows a new theme at once and saves it", async () => {
    const value = mockProgress({ updatePreferences: vi.fn(async () => {}) });
    renderWithProgress(<SettingsView />, value);
    await userEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(value.updatePreferences).toHaveBeenCalledWith({ theme: "dark" });
  });

  it("doesn't mention sync in a build without the service", () => {
    const { container } = renderWithProgress(<SettingsView />);
    expect(container).not.toHaveTextContent(/sync/i);
  });
});
