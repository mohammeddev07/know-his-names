import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { ExploreView } from "@/components/explore/explore-view";
import { NameActions } from "@/components/names/name-actions";
import { NameProgressPanel } from "@/components/names/name-progress-panel";
import { ToastProvider } from "@/components/ui/toast";
import type { ProgressContextValue } from "@/hooks/use-progress";
import {
  cardsByName,
  mockProgress,
  renderWithProgress,
  reviewCard,
} from "../test-utils";

const savedEntry = (nameId: string) =>
  new Map([
    [nameId, { nameId, saved: true, updatedAt: "2026-12-31T00:00:00.000Z" }],
  ]);

const renderApp = (ui: ReactElement, value: ProgressContextValue) =>
  renderWithProgress(<ToastProvider>{ui}</ToastProvider>, value);

const more = () => screen.getByRole("button", { name: "More for Ar-Raḥmān" });

describe("saving a Name from Explore", () => {
  it("saves from the menu by keyboard, then undoes it", async () => {
    const user = userEvent.setup();
    const value = mockProgress();
    renderApp(<ExploreView />, value);

    more().focus();
    await user.keyboard("{Enter}");
    expect(
      screen.getByRole("menuitem", { name: "Save to My list" }),
    ).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(
      screen.getByRole("menuitem", { name: "Learn this Name" }),
    ).toHaveFocus();
    await user.keyboard("{ArrowUp}{Enter}");
    expect(value.setSaved).toHaveBeenLastCalledWith(["ar-rahman"], true);
    expect(more()).toHaveFocus();
    expect(screen.queryByRole("menu")).toBeNull();

    expect(await screen.findByText("Saved to My list")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(value.setSaved).toHaveBeenLastCalledWith(["ar-rahman"], false);
    expect(value.setSaved).toHaveBeenCalledTimes(2);
  });

  it("removes a saved Name, with Undo putting it back", async () => {
    const user = userEvent.setup();
    const value = mockProgress({ saved: savedEntry("ar-rahman") });
    renderApp(<ExploreView />, value);
    expect(screen.getByRole("link", { name: /In My list/ })).toHaveAttribute(
      "href",
      "/names/ar-rahman",
    );
    await user.click(more());
    await user.click(
      screen.getByRole("menuitem", { name: "Remove from My list" }),
    );
    expect(value.setSaved).toHaveBeenLastCalledWith(["ar-rahman"], false);
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(value.setSaved).toHaveBeenLastCalledWith(["ar-rahman"], true);
  });

  it("doesn't claim success when saving fails", async () => {
    const user = userEvent.setup();
    renderApp(
      <ExploreView />,
      mockProgress({
        setSaved: vi.fn(() => Promise.reject(new Error("full"))),
      }),
    );
    await user.click(more());
    await user.click(screen.getByRole("menuitem", { name: "Save to My list" }));
    expect(await screen.findByText("My list wasn't changed")).toBeVisible();
    expect(screen.queryByText("Saved to My list")).toBeNull();
  });

  it("closes with Escape and returns focus to the button", async () => {
    const user = userEvent.setup();
    renderApp(<ExploreView />, mockProgress());
    more().focus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menu")).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(more()).toHaveFocus();
  });

  it("keeps the row link and its menu button apart", () => {
    const { container } = renderApp(<ExploreView />, mockProgress());
    expect(container.querySelector("a button, button a, a a")).toBeNull();
  });
});

describe("the Name page", () => {
  it("sends a met Name to review, and an unmet one to Learn", async () => {
    const user = userEvent.setup();
    const met = renderApp(
      <NameActions nameId="ar-rahman" />,
      mockProgress({ cards: cardsByName(reviewCard("ar-rahman")) }),
    );
    await user.click(more());
    expect(
      screen.getByRole("menuitem", { name: "Practise this Name" }),
    ).toHaveAttribute("href", "/review?name=ar-rahman");
    expect(screen.queryByRole("menuitem", { name: "Open" })).toBeNull();
    met.unmount();

    renderApp(<NameActions nameId="ar-rahman" />, mockProgress());
    await user.click(more());
    expect(
      screen.getByRole("menuitem", { name: "Learn this Name" }),
    ).toHaveAttribute("href", "/learn?name=ar-rahman");
  });

  it("shows progress with the Name and with its meaning separately", () => {
    renderApp(
      <NameProgressPanel nameId="ar-rahman" />,
      mockProgress({
        cards: cardsByName(reviewCard("ar-rahman", { stability: 40 })),
        nameCards: cardsByName(
          reviewCard("ar-rahman", { phase: "relearning", lapses: 1 }),
        ),
      }),
    );
    const [name, meaning] = screen
      .getAllByRole("term")
      .map((term) => term.parentElement!);
    expect(name).toHaveTextContent(/^The Name.*Needs attention.*Learning/);
    expect(meaning).toHaveTextContent(/^Its meaning.*Strong/);
    expect(meaning).not.toHaveTextContent("Needs attention");
  });
});
