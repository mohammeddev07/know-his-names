import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { LearnSession } from "@/components/learning/learn-session";
import { ReviewSession } from "@/components/learning/review-session";
import { DEFAULT_PREFERENCES } from "@/lib/learning/types";
import type { ReviewResult } from "@/lib/srs/types";
import {
  cardsByName,
  mockProgress,
  renderWithProgress,
  reviewCard,
} from "../test-utils";

// jsdom can't drag. TiltCard's own tests cover the gesture; here its callback
// is exposed so the session's side of it can be checked.
vi.mock("@/components/ui/tilt-card", () => ({
  TiltCard: ({
    enabled,
    onSwipe,
    children,
  }: {
    enabled: boolean;
    onSwipe: (direction: "left" | "right") => void;
    children: ReactNode;
  }) => (
    <div data-testid="tilt" data-enabled={enabled}>
      <div data-testid="swipe-right" onPointerUp={() => onSwipe("right")} />
      <div data-testid="swipe-left" onPointerUp={() => onSwipe("left")} />
      {children}
    </div>
  ),
}));

const nameCard = (nameId: string) => ({
  ...reviewCard(nameId),
  id: `${nameId}:name`,
  cardType: "name" as const,
});

const result = () => {
  const next = {
    ...reviewCard("ar-rahman").schedule,
    due: new Date(Date.now() + 5 * 86_400_000).toISOString(),
  };
  return { next, reviewedAt: new Date().toISOString() } as ReviewResult;
};

function deferred() {
  let resolve!: (value: ReviewResult) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<ReviewResult>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const preferences = {
  ...DEFAULT_PREFERENCES,
  reviewMode: "meaning" as const,
};
const learner = (review: () => Promise<ReviewResult>) =>
  mockProgress({
    cards: cardsByName(reviewCard("ar-rahman"), reviewCard("ar-rahim")),
    preferences,
    review: vi.fn(review),
  });

const swipe = (direction: "left" | "right") =>
  fireEvent.pointerUp(screen.getByTestId(`swipe-${direction}`));
const reveal = () =>
  userEvent.click(screen.getByRole("button", { name: "Reveal meaning" }));

describe("swiping a review card", () => {
  it("is off until the answer is revealed", async () => {
    renderWithProgress(
      <ReviewSession />,
      learner(async () => result()),
    );
    expect(screen.getByTestId("tilt")).toHaveAttribute("data-enabled", "false");
    await reveal();
    expect(screen.getByTestId("tilt")).toHaveAttribute("data-enabled", "true");
  });

  it.each([
    ["right", "good"],
    ["left", "again"],
  ] as const)("rates %s as %s, like the button", async (direction, rating) => {
    const value = learner(async () => result());
    renderWithProgress(<ReviewSession />, value);
    await reveal();
    swipe(direction);
    await screen.findByRole("button", { name: "Reveal meaning" });
    expect(value.review).toHaveBeenCalledTimes(1);
    expect(value.review).toHaveBeenCalledWith(
      "ar-rahman",
      rating,
      "meaning",
      undefined,
    );
  });

  it("records one answer when a swipe, a key and a tap arrive together", async () => {
    const saving = deferred();
    const value = learner(() => saving.promise);
    renderWithProgress(<ReviewSession />, value);
    await reveal();
    const again = screen.getByRole("button", { name: /^Again/ });
    // One batch, so none of them sees the busy state the first one sets.
    act(() => {
      swipe("right");
      swipe("left");
      fireEvent.keyDown(document.body, { key: "1" });
      fireEvent.click(again);
    });
    swipe("left");
    expect(value.review).toHaveBeenCalledTimes(1);
    await act(async () => saving.resolve(result()));
    expect(value.review).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "1",
    );
  });

  it("can be answered again after a failed save", async () => {
    const saving = deferred();
    const value = learner(() => saving.promise);
    renderWithProgress(<ReviewSession />, value);
    await reveal();
    swipe("right");
    await act(async () => saving.reject(new Error("full")));
    expect(screen.getByRole("status")).toHaveTextContent("wasn't saved");
    swipe("right");
    expect(value.review).toHaveBeenCalledTimes(2);
  });
});

describe("what is being asked", () => {
  it("says so, and sums up Names and meanings at the end", async () => {
    const user = userEvent.setup();
    const value = mockProgress({
      cards: cardsByName(reviewCard("ar-rahman")),
      nameCards: cardsByName(nameCard("ar-rahman")),
      preferences: { ...DEFAULT_PREFERENCES, nameAnswerStyle: "reveal" },
      review: vi.fn(async () => result()),
    });
    renderWithProgress(<ReviewSession />, value);
    expect(screen.getByText("Recall the Name")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Reveal Name" }));
    await user.keyboard("3");
    expect(await screen.findByText("Recall the meaning")).toBeVisible();
    await user.keyboard(" ");
    await user.keyboard("3");
    expect(
      await screen.findByRole("heading", { name: "Session complete" }),
    ).toBeVisible();
    expect(
      screen.getByText("You practised recalling 1 Name and 1 meaning."),
    ).toBeVisible();
  });

  it("single-fires in Learn too", async () => {
    const value = mockProgress({
      cards: cardsByName(reviewCard("ar-rahman")),
      nameCards: cardsByName(nameCard("ar-rahman")),
      preferences: { ...DEFAULT_PREFERENCES, nameAnswerStyle: "reveal" },
      review: vi.fn(() => new Promise<ReviewResult>(() => {})),
    });
    const { navigationState } = await import("../../navigation-mock");
    navigationState.search = "name=ar-rahman";
    renderWithProgress(<LearnSession />, value);
    await userEvent.click(screen.getByRole("button", { name: "Reveal Name" }));
    act(() => {
      swipe("right");
      swipe("right");
    });
    expect(value.review).toHaveBeenCalledTimes(1);
  });
});
