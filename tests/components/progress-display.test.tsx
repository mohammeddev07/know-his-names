import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { StatusBadge } from "@/components/learning/status-badge";
import { Mosaic, MosaicLegend } from "@/components/progress/mosaic";
import { ProgressView } from "@/components/progress/progress-view";
import { ProgressBar } from "@/components/ui/progress-bar";
import { NAMES } from "@/lib/content/names";
import {
  cardsByName,
  mockProgress,
  renderWithProgress,
  reviewCard,
} from "./test-utils";

describe("progress indicators", () => {
  it("exposes session progress to assistive technology", () => {
    render(<ProgressBar value={2} max={5} label="Review progress" />);
    const bar = screen.getByRole("progressbar", { name: "Review progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "2");
    expect(bar).toHaveAttribute("aria-valuemax", "5");
  });

  it("draws every Name in the mosaic with a text summary", () => {
    const items = NAMES.map((name, i) => ({
      id: name.id,
      order: name.order,
      label: name.transliteration,
      status: i === 0 ? ("strong" as const) : ("not-started" as const),
    }));
    const { container } = render(
      <Mosaic items={items} label="1 of 99 Names introduced" />,
    );
    expect(
      screen.getByRole("img", { name: "1 of 99 Names introduced" }),
    ).toBeInTheDocument();
    expect(container.querySelectorAll("polygon")).toHaveLength(99);
    expect(container.querySelector("title")).toHaveTextContent(
      "1. Ar-Raḥmān: Strong",
    );
  });

  it("labels statuses in words, not colour alone", () => {
    render(
      <>
        <StatusBadge status="learning" />
        <MosaicLegend
          counts={{ "not-started": 90, learning: 4, reviewing: 3, strong: 2 }}
        />
      </>,
    );
    expect(screen.getAllByText("Learning")).toHaveLength(2);
    expect(screen.getByText("Not started")).toBeVisible();
    expect(screen.getByText("90")).toBeVisible();
  });
});

describe("progress page", () => {
  it("invites a new learner to start", () => {
    renderWithProgress(<ProgressView />);
    expect(
      screen.getByRole("link", { name: "Start learning" }),
    ).toHaveAttribute("href", "/learn");
    expect(
      screen.getByText("Nothing needs extra attention right now."),
    ).toBeVisible();
  });

  it("measures Names first, and switches mosaic, counts and attention to meanings", async () => {
    const user = userEvent.setup();
    const value = mockProgress({
      cards: cardsByName(
        reviewCard("ar-rahman", { stability: 40 }),
        reviewCard("ar-rahim", { phase: "relearning", lapses: 1 }),
      ),
      nameCards: cardsByName(
        reviewCard("ar-rahman", { phase: "relearning", lapses: 1 }),
        reviewCard("ar-rahim", { stability: 40 }),
      ),
    });
    renderWithProgress(<ProgressView />, value);

    expect(screen.getByRole("radio", { name: "Names" })).toBeChecked();
    expect(
      screen.getByRole("heading", { name: "Names needing attention" }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: /Ar-Raḥmān/ })).toHaveAttribute(
      "href",
      "/names/ar-rahman",
    );
    expect(screen.getByText("1. Ar-Raḥmān: Learning")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Meanings" }));
    expect(
      screen.getByRole("heading", { name: "Meanings needing attention" }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: /Ar-Raḥīm/ })).toHaveAttribute(
      "href",
      "/names/ar-rahim",
    );
    expect(screen.queryByRole("link", { name: /Ar-Raḥmān/ })).toBeNull();
    expect(screen.getByText("1. Ar-Raḥmān: Strong")).toBeInTheDocument();
  });

  it("forecasts and counts both kinds of card", async () => {
    const value = mockProgress({
      cards: cardsByName(reviewCard("ar-rahman")),
      nameCards: cardsByName(reviewCard("ar-rahman")),
      loadHistory: async () =>
        (["meaning", "name"] as const).map((type) => ({
          id: type,
          cardId: `ar-rahman:${type}`,
          reviewedAt: new Date().toISOString(),
          rating: "good",
          previousState: reviewCard("ar-rahman").schedule,
          resultingState: reviewCard("ar-rahman").schedule,
        })),
    });
    renderWithProgress(<ProgressView />, value);
    const upcoming = screen.getByRole("list", { name: "Reviews coming up" });
    expect(upcoming).toHaveTextContent("Today: 2 reviews");
    expect(
      await screen.findByText(/You studied on 1 of the last 14 days/),
    ).toBeVisible();
    expect(screen.getByRole("list", { name: "Recent days" })).toHaveTextContent(
      /: 2 reviews$/,
    );
  });
});
