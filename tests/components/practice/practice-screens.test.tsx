import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MyList } from "@/components/practice/my-list";
import { PracticeView } from "@/components/practice/practice-view";
import { SetView } from "@/components/practice/set-view";
import { ToastProvider } from "@/components/ui/toast";
import {
  ProgressContext,
  type ProgressContextValue,
} from "@/hooks/use-progress";
import { NAMES } from "@/lib/content/names";
import { namesInSet, orderingGroups } from "@/lib/learning/sets";
import {
  cardsByName,
  mockProgress,
  renderWithProgress,
  reviewCard,
} from "../test-utils";
import { savedMap, StatefulProgress } from "./stateful-progress";

afterEach(() => {
  window.location.hash = "";
});

const metAll = (names: readonly { id: string }[]) =>
  cardsByName(...names.map((name) => reviewCard(name.id)));

describe("practice hub", () => {
  it("offers one clear start, nine sets and the schedule note", () => {
    const nameCards = cardsByName(
      reviewCard(NAMES[0].id),
      reviewCard(NAMES[1].id, { stability: 40 }),
    );
    renderWithProgress(
      <PracticeView />,
      mockProgress({ nameCards, saved: savedMap(NAMES[3].id) }),
    );
    expect(
      screen.getByRole("link", { name: "Start reciting" }),
    ).toHaveAttribute("href", "/practice/recite?set=1");
    expect(
      screen.getByRole("link", { name: /Set 1, Names 1–11/ }),
    ).toHaveTextContent("1 reviewing, 1 strong");
    expect(
      screen.getByRole("link", { name: /Set 9, Names 89–99/ }),
    ).toHaveAttribute("href", "/practice/9");
    expect(screen.getByRole("link", { name: /My list/ })).toHaveTextContent(
      "1 Name",
    );
    expect(screen.getByRole("link", { name: /Recite all 99/ })).toHaveAttribute(
      "href",
      "/practice/recite?scope=all",
    );
    expect(screen.getByText(/doesn't change when/)).toBeVisible();
  });

  it("suggests the furthest set that is at least half met", () => {
    const cards = metAll([...NAMES.slice(0, 17), NAMES[40]]);
    renderWithProgress(<PracticeView />, mockProgress({ cards }));
    expect(
      screen.getByRole("heading", { name: "Recite Names 12–22" }),
    ).toBeVisible();
  });

  it("suggests all 99 once every Name has been met", () => {
    renderWithProgress(
      <PracticeView />,
      mockProgress({ cards: metAll(NAMES) }),
    );
    expect(
      screen.getByRole("heading", { name: "Recite all 99 Names" }),
    ).toBeVisible();
  });

  it("puts an unfinished recitation first, and lists recent results", () => {
    renderWithProgress(
      <PracticeView />,
      mockProgress({
        recitationDraft: {
          scope: "all",
          position: 13,
          missed: [],
          startedAt: "2026-12-31T10:00:00.000Z",
        },
        recitations: [
          {
            id: "r1",
            completedAt: "2026-12-30T10:00:00.000Z",
            scope: 1,
            total: 11,
            missed: [NAMES[2].id, NAMES[5].id],
          },
        ],
      }),
    );
    expect(
      screen.getByRole("link", { name: "Resume recitation" }),
    ).toHaveAttribute("href", "/practice/recite?scope=all");
    expect(screen.getByText(/You stopped before Name 14/)).toBeVisible();
    expect(screen.getByText("9 of 11")).toBeVisible();
  });

  it("works while loading and without storage", () => {
    const { unmount } = renderWithProgress(
      <PracticeView />,
      mockProgress({ status: "loading" }),
    );
    expect(screen.getByText("Loading your practice")).toBeInTheDocument();
    unmount();
    renderWithProgress(
      <PracticeView />,
      mockProgress({ status: "unavailable" }),
    );
    expect(screen.getByText(/nothing will be saved/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Start reciting" })).toBeVisible();
  });
});

describe("a set", () => {
  it("moves through its Names and links to its neighbours", async () => {
    const user = userEvent.setup();
    renderWithProgress(<SetView set={2} />);
    const names = namesInSet(2);
    expect(
      screen.getByRole("link", { name: "Recite this set" }),
    ).toHaveAttribute("href", "/practice/recite?set=2");
    expect(
      screen.getByRole("link", { name: /Previous set\s*Names 1–11/ }),
    ).toHaveAttribute("href", "/practice/1");
    expect(
      screen.getByRole("link", { name: /Next set\s*Names 23–33/ }),
    ).toHaveAttribute("href", "/practice/3");

    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.keyboard("{ArrowRight}");
    expect(
      screen.getByRole("group", {
        name: new RegExp(`14 of 99, ${names[2].transliteration}`),
      }),
    ).toBeInTheDocument();
  });

  it("offers to resume this set only", () => {
    const recitationDraft = {
      scope: 2 as const,
      position: 2,
      missed: [],
      startedAt: "2026-12-31T10:00:00.000Z",
    };
    const { unmount } = renderWithProgress(
      <SetView set={2} />,
      mockProgress({ recitationDraft }),
    );
    expect(
      screen.getByRole("link", { name: "Resume at Name 14" }),
    ).toBeVisible();
    unmount();
    renderWithProgress(<SetView set={9} />, mockProgress({ recitationDraft }));
    expect(screen.getByRole("link", { name: "Recite this set" })).toBeVisible();
    expect(screen.queryByText("Next set")).not.toBeInTheDocument();
  });

  it("prerenders the set, never the shuffled exercise", () => {
    window.location.hash = "#order";
    const html = renderToString(
      <ProgressContext value={mockProgress()}>
        <SetView set={1} />
      </ProgressContext>,
    );
    expect(html).toContain("Recite this set");
    expect(html).not.toContain("Check order");
  });
});

describe("put in order", () => {
  const openGroup = (hash: string) => {
    window.location.hash = hash;
    return renderWithProgress(<SetView set={2} />);
  };
  const rows = () => screen.getAllByRole("listitem");

  /** Sorts the rows using only the keyboard and the move buttons. */
  async function arrange(
    user: ReturnType<typeof userEvent.setup>,
    group: { transliteration: string }[],
  ) {
    for (const [target, name] of group.entries()) {
      const up = screen.getByRole("button", {
        name: `Move ${name.transliteration} up`,
      });
      let at = rows().findIndex((row) => row.contains(up));
      up.focus();
      for (; at > target; at--) await user.keyboard("{Enter}");
    }
  }

  it("marks the order, lets it be fixed, then moves on", async () => {
    const user = userEvent.setup();
    const { value } = openGroup("#order");
    const [first, second] = orderingGroups(2);
    expect(rows()).toHaveLength(6);

    await user.click(screen.getByRole("button", { name: "Check order" }));
    expect(screen.getByText(/of 6 (is|are) in the right place/)).toBeVisible();
    expect(screen.getAllByText("Not here").length).toBeGreaterThan(1);

    await arrange(user, first);
    // Marks describe the last check, so moving a Name clears them.
    expect(screen.queryByText("Not here")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Check order" }));
    expect(screen.getByText("That's the right order.")).toBeVisible();
    expect(screen.getAllByText("Right place")).toHaveLength(6);
    const next = screen.getByRole("link", {
      name: "Continue to the next Names",
    });
    expect(next).toHaveFocus();

    window.location.hash = next.getAttribute("href")!;
    expect(await screen.findByText(/part 2 of 2/)).toBeVisible();
    expect(rows()).toHaveLength(5);
    await arrange(user, second);
    await user.click(screen.getByRole("button", { name: "Check order" }));
    expect(screen.getByRole("link", { name: "Recite this set" })).toHaveFocus();
    expect(value.review).not.toHaveBeenCalled();
    expect(value.introduce).not.toHaveBeenCalled();
  });

  it("shows the answer, and can be tried again", async () => {
    const user = userEvent.setup();
    openGroup("#order");
    const [group] = orderingGroups(2);
    await user.click(screen.getByRole("button", { name: "Show the answer" }));
    expect(screen.getByText("This is the right order.")).toBeVisible();
    rows().forEach((row, i) =>
      expect(within(row).getByText(group[i].arabic)).toBeVisible(),
    );
    expect(
      screen.getByRole("button", {
        name: `Move ${group[1].transliteration} up`,
      }),
    ).toBeDisabled();
    await user.click(
      screen.getByRole("button", { name: "Shuffle and try again" }),
    );
    expect(screen.getByRole("button", { name: "Check order" })).toBeVisible();
  });
});

describe("my list", () => {
  const ids = [NAMES[30].id, NAMES[2].id, NAMES[7].id];

  function openList(overrides: Partial<ProgressContextValue> = {}) {
    const value = mockProgress({ saved: savedMap(...ids), ...overrides });
    render(
      <ToastProvider>
        <StatefulProgress initial={value}>
          <MyList />
        </StatefulProgress>
      </ToastProvider>,
    );
    return { value, user: userEvent.setup() };
  }

  const link = (index: number) =>
    screen.queryByRole("link", {
      name: new RegExp(
        `^${NAMES[index].order}\\s*${NAMES[index].transliteration}`,
      ),
    });

  async function removeByKeyboard(
    user: ReturnType<typeof userEvent.setup>,
    index: number,
  ) {
    screen
      .getByRole("button", {
        name: `More for ${NAMES[index].transliteration}`,
      })
      .focus();
    await user.keyboard("{Enter}");
    await user.click(
      screen.getByRole("menuitem", { name: "Remove from My list" }),
    );
  }

  it("keeps list order, removes by keyboard, and Undo puts a Name back", async () => {
    const { user, value } = openList();
    const orders = screen
      .getAllByRole("link", { name: /^\d/ })
      .map((a) => parseInt(a.textContent!, 10));
    expect(orders).toEqual([3, 8, 31]);

    await removeByKeyboard(user, 7);
    await waitFor(() => expect(link(7)).not.toBeInTheDocument());
    expect(value.setSaved).toHaveBeenCalledExactlyOnceWith([ids[2]], false);
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(link(7)).toBeInTheDocument());
    expect(value.setSaved).toHaveBeenLastCalledWith([ids[2]], true);
  });

  it("keeps the Name and says so when removing fails", async () => {
    const { user } = openList({
      setSaved: vi.fn(async () => {
        throw new Error("full");
      }),
    });
    await removeByKeyboard(user, 2);
    expect(
      await screen.findByText(`${NAMES[2].transliteration} wasn't removed`),
    ).toBeVisible();
    expect(link(2)).toBeInTheDocument();
  });

  it("points to Explore when empty", async () => {
    const { user } = openList({ saved: savedMap(NAMES[2].id) });
    await removeByKeyboard(user, 2);
    expect(
      await screen.findByRole("heading", { name: "Your list is empty" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Explore the Names" }),
    ).toHaveAttribute("href", "/explore");
  });

  it("explains when a list can't be kept", () => {
    openList({ status: "unavailable" });
    expect(
      screen.getByRole("heading", { name: "Your list can't be saved here" }),
    ).toBeVisible();
  });
});
