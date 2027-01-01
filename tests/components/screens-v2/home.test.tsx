import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HomeView } from "@/components/home/home-view";
import { ToastProvider } from "@/components/ui/toast";
import type { ProgressContextValue } from "@/hooks/use-progress";
import { DEFAULT_PREFERENCES } from "@/lib/learning/types";
import {
  cardsByName,
  mockProgress,
  renderWithProgress,
  reviewCard,
} from "../test-utils";

const meaningMode = { ...DEFAULT_PREFERENCES, reviewMode: "meaning" as const };

const meaningLearner = (overrides: Partial<ProgressContextValue> = {}) =>
  mockProgress({
    cards: cardsByName(reviewCard("ar-rahman"), reviewCard("ar-rahim")),
    preferences: meaningMode,
    ...overrides,
  });

const renderHome = (value: ProgressContextValue) =>
  renderWithProgress(
    <ToastProvider>
      <HomeView />
    </ToastProvider>,
    value,
  );

beforeEach(() => localStorage.clear());

describe("home: practising Names as well as meanings", () => {
  it("suggests it once, and includes the Names in one tap", async () => {
    const user = userEvent.setup();
    const value = meaningLearner();
    renderHome(value);
    const suggestion = screen.getByRole("region", {
      name: "Practise the Names too?",
    });
    expect(screen.queryByText(/Name reviews waiting/)).toBeNull();
    await user.click(
      within(suggestion).getByRole("button", { name: "Include the Names" }),
    );
    expect(value.updatePreferences).toHaveBeenCalledWith({
      reviewMode: "mixed",
    });
    expect(
      await screen.findByText("Reviews now include the Names"),
    ).toBeVisible();
  });

  it("remembers a dismissal, then shows only what is waiting", async () => {
    const user = userEvent.setup();
    const value = meaningLearner();
    const first = renderHome(value);
    await user.click(screen.getByRole("button", { name: "Not now" }));
    expect(
      screen.queryByRole("region", { name: "Practise the Names too?" }),
    ).toBeNull();
    expect(screen.getByText("2 Name reviews waiting")).toBeVisible();
    // Focus isn't lost with the button.
    expect(
      screen.getByRole("heading", { name: "2 reviews ready" }),
    ).toHaveFocus();
    first.unmount();

    renderHome(value);
    expect(
      screen.queryByRole("region", { name: "Practise the Names too?" }),
    ).toBeNull();
    await user.click(screen.getByRole("button", { name: "Include the Names" }));
    expect(value.updatePreferences).toHaveBeenCalledWith({
      reviewMode: "mixed",
    });
  });

  it("still works when localStorage can't be used", async () => {
    const denied = () => {
      throw new DOMException("denied", "SecurityError");
    };
    const get = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(denied);
    const set = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(denied);
    try {
      renderHome(meaningLearner());
      await userEvent.click(screen.getByRole("button", { name: "Not now" }));
      expect(screen.getByText("2 Name reviews waiting")).toBeVisible();
    } finally {
      get.mockRestore();
      set.mockRestore();
    }
  });

  it("says so when the switch isn't saved", async () => {
    renderHome(
      meaningLearner({
        updatePreferences: vi.fn(() => Promise.reject(new Error("full"))),
      }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Include the Names" }),
    );
    expect(await screen.findByText("That change wasn't saved")).toBeVisible();
  });

  it("says nothing to a learner who already practises Names", () => {
    renderHome(meaningLearner({ preferences: DEFAULT_PREFERENCES }));
    expect(
      screen.queryByRole("button", { name: "Include the Names" }),
    ).toBeNull();
  });
});

describe("home: progress at a glance", () => {
  const value = () =>
    mockProgress({
      cards: cardsByName(
        reviewCard("ar-rahman", { stability: 40 }),
        reviewCard("ar-rahim"),
      ),
      nameCards: cardsByName(reviewCard("ar-rahim", { stability: 40 })),
    });

  it("switches the mosaic from Names to Meanings", async () => {
    renderHome(value());
    expect(
      screen.getByRole("img", { name: /^Names: 1 strong, 0 reviewing, 1/ }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Meanings" }));
    expect(
      screen.getByRole("img", { name: /^Meanings: 1 strong, 1 reviewing, 0/ }),
    ).toBeInTheDocument();
    expect(screen.getByText("2 of 99 Names introduced")).toBeVisible();
  });

  it("offers practice and today's Names", () => {
    renderHome(value());
    expect(
      screen.getByRole("link", { name: /Practise a set/ }),
    ).toHaveAttribute("href", "/practice");
    const today = screen.getByRole("list", { name: "Today's Names" });
    expect(within(today).getAllByRole("link")).toHaveLength(3);
    expect(
      within(today).getByRole("link", { name: "Al-Malik, still to meet" }),
    ).toHaveAttribute("href", "/names/al-malik");
  });

  it("shows the greeting, and says it is loading, before progress is ready", () => {
    renderHome(mockProgress({ status: "loading" }));
    expect(
      screen.getByRole("heading", { name: "Assalamu alaikum" }),
    ).toBeVisible();
    expect(screen.getByText("Loading your progress")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
