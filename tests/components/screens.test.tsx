import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ExploreView } from "@/components/explore/explore-view";
import { HomeView } from "@/components/home/home-view";
import { LearnSession } from "@/components/learning/learn-session";
import { ReviewSession } from "@/components/learning/review-session";
import { ProgressContext } from "@/hooks/use-progress";
import { DEFAULT_PREFERENCES } from "@/lib/learning/types";
import {
  cardsByName,
  mockProgress,
  renderWithProgress,
  reviewCard,
} from "./test-utils";

/** Cards that are learned but not due, so only name-card seeds are queued. */
const settledCards = () =>
  ["ar-rahman", "ar-rahim", "al-malik"].map((id) => {
    const card = reviewCard(id);
    return {
      ...card,
      schedule: {
        ...card.schedule,
        due: new Date(Date.now() + 86_400_000).toISOString(),
      },
    };
  });

describe("home", () => {
  it("gives a first-time learner one obvious way to begin", () => {
    renderWithProgress(<HomeView />);
    expect(
      screen.getByRole("heading", { name: "Begin with 3 Names" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Start learning" }),
    ).toHaveAttribute("href", "/learn");
    expect(screen.getByRole("heading", { name: "How it works" })).toBeVisible();
    const steps = within(
      screen.getByRole("region", { name: "How it works" }),
    ).getAllByRole("listitem");
    expect(steps[1]).toHaveTextContent("Recall the Name first");
    expect(steps[2]).toHaveTextContent("Then its meaning");
    expect(screen.getByText(/No account needed/)).toBeVisible();
  });

  it("puts due reviews first, with new Names as the secondary action", () => {
    const value = mockProgress({
      cards: cardsByName(reviewCard("ar-rahman"), reviewCard("ar-rahim")),
    });
    renderWithProgress(<HomeView />, value);
    // Two due meanings, and the same two Names not yet practised as Names.
    expect(
      screen.getByRole("heading", { name: "4 reviews ready" }),
    ).toBeVisible();
    expect(screen.getByText("Recall 2 Names, then 2 meanings.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Start review" })).toHaveAttribute(
      "href",
      "/review",
    );
    expect(
      screen.getByRole("link", { name: "Learn 3 new Names" }),
    ).toHaveAttribute("href", "/learn");
  });

  it("explains calmly when progress can't be saved", () => {
    renderWithProgress(<HomeView />, mockProgress({ status: "unavailable" }));
    expect(
      screen.getByText(/Progress can't be saved in this browser/),
    ).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Start learning" }),
    ).not.toBeInTheDocument();
  });
});

const openSearch = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "Search the Names" }));
  return screen.getByRole("searchbox", { name: "Search the Names" });
};

describe("explore", () => {
  it("lists all 99 Names and finds them by meaning, name or number", async () => {
    const user = userEvent.setup();
    renderWithProgress(<ExploreView />);
    expect(screen.getAllByRole("listitem")).toHaveLength(99);

    const search = await openSearch(user);
    expect(search).toHaveFocus();
    await user.type(search, "king");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("link", { name: /Al-Malik/ })).toHaveAttribute(
      "href",
      "/names/al-malik",
    );

    await user.clear(search);
    await user.type(search, "99");
    expect(screen.getByRole("link", { name: /Aṣ-Ṣabūr/ })).toBeVisible();
  });

  it("shows a helpful empty state and a way back", async () => {
    const user = userEvent.setup();
    renderWithProgress(<ExploreView />);
    await user.type(await openSearch(user), "zzzz");
    expect(screen.getByText("No Names match")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Show all Names" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(99);
    expect(screen.getByRole("status")).toHaveTextContent("99 Names");
    expect(screen.getByRole("status")).toHaveFocus();
  });

  it("filters by how well the Name is known, not its meaning", async () => {
    const user = userEvent.setup();
    const value = mockProgress({
      cards: cardsByName(
        reviewCard("al-malik", { stability: 40 }),
        reviewCard("ar-rahman", { stability: 40 }),
      ),
      nameCards: cardsByName(reviewCard("al-malik", { stability: 40 })),
    });
    renderWithProgress(<ExploreView />, value);
    const filters = screen.getByRole("group", {
      name: "Filter by how well you know the Name",
    });
    await user.click(within(filters).getByRole("button", { name: /Strong/ }));
    expect(
      within(filters).getByRole("button", { name: /Strong/ }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("link", { name: /Al-Malik/ })).toBeVisible();

    // A strong meaning alone still counts as learning the Name.
    await user.click(within(filters).getByRole("button", { name: /Learning/ }));
    expect(screen.getByRole("link", { name: /Ar-Raḥmān/ })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("1 Name · Learning");
  });
});

describe("session empty states", () => {
  it("says when nothing is due and offers new Names", () => {
    renderWithProgress(<ReviewSession />);
    expect(
      screen.getByRole("heading", { name: "Nothing to review right now" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Learn 3 new Names" }),
    ).toHaveAttribute("href", "/learn");
  });

  it("respects the daily limit without blocking a keen learner", () => {
    const today = [
      reviewCard("ar-rahman"),
      reviewCard("ar-rahim"),
      reviewCard("al-malik"),
    ].map((card) => ({
      ...card,
      introducedAt: new Date().toISOString(),
      schedule: {
        ...card.schedule,
        due: new Date(Date.now() + 86_400_000).toISOString(),
      },
    }));
    renderWithProgress(
      <LearnSession />,
      mockProgress({ cards: cardsByName(...today) }),
    );
    expect(
      screen.getByRole("heading", { name: "Today's new Names are learned" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Learn more today" }),
    ).toHaveAttribute("href", "/learn?more=1");
  });

  it("starts a first session straight away", () => {
    renderWithProgress(<LearnSession />);
    expect(screen.getByText("New Name")).toBeVisible();
    expect(screen.getByRole("button", { name: "Continue" })).toBeVisible();
  });
});

describe("review modes", () => {
  const nameMode = { ...DEFAULT_PREFERENCES, reviewMode: "name" as const };

  it("asks for the Name in name mode", () => {
    renderWithProgress(
      <ReviewSession />,
      mockProgress({
        cards: cardsByName(...settledCards()),
        preferences: nameMode,
      }),
    );
    expect(screen.getByText("Which Name is this?")).toBeVisible();
    expect(
      screen.getByRole("group", { name: "Choose the Name" }),
    ).toBeVisible();
  });

  it("shows the nothing-to-review message, with a way to switch mode, when no Names are learned", () => {
    renderWithProgress(
      <ReviewSession />,
      mockProgress({ preferences: nameMode }),
    );
    expect(
      screen.getByRole("heading", { name: "Nothing to review right now" }),
    ).toBeVisible();
    expect(screen.getByRole("radio", { name: "Name" })).toBeChecked();
  });

  it("says when meaning reviews are waiting while in name mode, instead of 'next review is now'", () => {
    const dueMeaning = [reviewCard("ar-rahman"), reviewCard("ar-rahim")];
    const laterNames = ["ar-rahman", "ar-rahim", "al-malik"].map((id) => ({
      ...reviewCard(id),
      id: `${id}:name`,
      cardType: "name" as const,
      introducedAt: new Date().toISOString(),
      schedule: {
        ...reviewCard(id).schedule,
        due: new Date(Date.now() + 86_400_000).toISOString(),
      },
    }));
    renderWithProgress(
      <ReviewSession />,
      mockProgress({
        cards: cardsByName(...dueMeaning),
        nameCards: cardsByName(...laterNames),
        preferences: nameMode,
      }),
    );
    expect(
      screen.getByRole("heading", { name: "Nothing to review right now" }),
    ).toBeVisible();
    expect(screen.getByText(/2 meaning reviews are waiting/)).toBeVisible();
    expect(screen.queryByText(/next review is now/i)).not.toBeInTheDocument();
  });

  it("lets the learner pick a mode before answering", async () => {
    const value = mockProgress({
      cards: cardsByName(reviewCard("ar-rahman")),
      updatePreferences: vi.fn(async () => {}),
    });
    renderWithProgress(<ReviewSession />, value);
    expect(screen.getByRole("radio", { name: "Mixed" })).toBeChecked();
    await userEvent.click(screen.getByRole("radio", { name: "Name" }));
    expect(value.updatePreferences).toHaveBeenCalledWith({
      reviewMode: "name",
    });
  });
});

describe("a sync during a review", () => {
  it("keeps the card once its answer has been seen", async () => {
    const mode = { ...DEFAULT_PREFERENCES, reviewMode: "meaning" as const };
    const ago = (days: number) => ({
      due: new Date(Date.now() - days * 86_400_000).toISOString(),
    });
    const first = mockProgress({
      cards: cardsByName(reviewCard("ar-rahman", ago(1))),
      preferences: mode,
    });
    const { rerender } = renderWithProgress(<ReviewSession />, first);
    await userEvent.click(
      screen.getByRole("button", { name: "Reveal meaning" }),
    );

    // Another device's progress arrives, with a card that is more overdue.
    const synced = mockProgress({
      cards: cardsByName(
        reviewCard("al-malik", ago(9)),
        reviewCard("ar-rahman", ago(1)),
      ),
      preferences: mode,
    });
    rerender(
      <ProgressContext value={synced}>
        <ReviewSession />
      </ProgressContext>,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Ar-Raḥmān",
    );
    expect(screen.getByRole("button", { name: /^Good/ })).toBeVisible();
  });
});
