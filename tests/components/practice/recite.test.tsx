import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReciteView } from "@/components/practice/recite-view";
import type { ProgressContextValue } from "@/hooks/use-progress";
import { namesInSet } from "@/lib/learning/sets";
import {
  DEFAULT_PREFERENCES,
  type RecitationDraft,
} from "@/lib/learning/types";
import { navigationState } from "../../navigation-mock";
import { mockProgress } from "../test-utils";
import { StatefulProgress } from "./stateful-progress";

const SET_2 = namesInSet(2);

const draftOf = (patch: Partial<RecitationDraft> = {}): RecitationDraft => ({
  scope: 2,
  position: 3,
  missed: [SET_2[1].id],
  startedAt: "2026-12-31T10:00:00.000Z",
  ...patch,
});

function recite(overrides: Partial<ProgressContextValue> = {}) {
  const value = mockProgress(overrides);
  const ui = () => (
    <StrictMode>
      <StatefulProgress initial={value}>
        <ReciteView />
      </StatefulProgress>
    </StrictMode>
  );
  const view = render(ui());
  return {
    value,
    user: userEvent.setup(),
    /** Follows a link, as the router would. */
    goTo: (search: string) => {
      navigationState.search = search;
      view.rerender(ui());
    },
  };
}

const heading = (number: number) =>
  screen.getByRole("heading", { name: `Name ${number} of 99` });

beforeEach(() => {
  navigationState.search = "set=2";
});

describe("reciting", () => {
  it("runs by keyboard and records the result exactly once", async () => {
    const { user, value } = recite();
    expect(heading(12)).toBeVisible();
    expect(screen.queryByText(SET_2[0].arabic)).not.toBeInTheDocument();

    // Marking does nothing until the Name has been revealed.
    await user.keyboard("2");
    expect(heading(12)).toBeVisible();

    for (let i = 0; i < SET_2.length; i++) {
      await user.keyboard(i % 2 === 0 ? " " : "{Enter}");
      expect(screen.getByText(SET_2[i].arabic)).toBeVisible();
      expect(screen.getByText(SET_2[i].shortMeaning)).toBeVisible();
      await user.keyboard(i === 4 ? "1" : "2");
    }

    expect(
      screen.getByRole("heading", { name: "Recitation complete" }),
    ).toBeVisible();
    expect(screen.getByText("10")).toBeInTheDocument();
    expect(screen.getByText("Longest run: 6 Names in a row.")).toBeVisible();
    expect(screen.getByText(SET_2[4].transliteration)).toBeVisible();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Recite again" }),
      ).toBeEnabled(),
    );
    expect(value.recordRecitation).toHaveBeenCalledExactlyOnceWith({
      scope: 2,
      missed: [SET_2[4].id],
    });
    expect(value.saveRecitationDraft).toHaveBeenCalledTimes(10);
    expect(value.review).not.toHaveBeenCalled();
    expect(value.introduce).not.toHaveBeenCalled();
    expect(
      screen.getByRole("group", { name: "Recitation result" }),
    ).toHaveFocus();
  });

  it("shows the previous Name only once it has been marked", async () => {
    const { user } = recite();
    await user.click(screen.getByRole("button", { name: "Reveal Name" }));
    await user.click(screen.getByRole("button", { name: "Knew it" }));
    expect(heading(13)).toBeVisible();
    expect(screen.getByText(SET_2[0].arabic)).toBeVisible();
    expect(screen.queryByText(SET_2[1].arabic)).not.toBeInTheDocument();
  });

  it("hides transliteration before the reveal only", async () => {
    const { user } = recite({
      recitationDraft: draftOf(),
      preferences: { ...DEFAULT_PREFERENCES, showTransliteration: false },
    });
    expect(screen.getByText(SET_2[2].transliteration)).toHaveClass("sr-only");
    await user.keyboard(" ");
    expect(screen.getByText(SET_2[3].transliteration)).not.toHaveClass(
      "sr-only",
    );
  });

  it("recites all 99", () => {
    navigationState.search = "scope=all";
    recite();
    expect(heading(1)).toBeVisible();
    expect(
      screen.getByRole("progressbar", { name: "Recitation progress" }),
    ).toHaveAttribute("aria-valuemax", "99");
  });

  it("asks for a scope when the address has none", () => {
    navigationState.search = "set=12";
    recite();
    expect(screen.getByRole("link", { name: "Choose a set" })).toHaveAttribute(
      "href",
      "/practice",
    );
  });

  it("undoes the last mark and lets it be marked again", async () => {
    const { user, value } = recite();
    expect(
      screen.queryByRole("button", { name: "Undo last mark" }),
    ).not.toBeInTheDocument();
    await user.keyboard(" ");
    await user.keyboard("1");
    await user.click(screen.getByRole("button", { name: "Undo last mark" }));
    expect(heading(12)).toBeVisible();
    expect(screen.getByText(SET_2[0].arabic)).toBeVisible();
    await waitFor(() =>
      expect(value.saveRecitationDraft).toHaveBeenLastCalledWith(null),
    );
    await user.keyboard("2");
    await waitFor(() =>
      expect(value.saveRecitationDraft).toHaveBeenLastCalledWith(
        expect.objectContaining({ position: 1, missed: [] }),
      ),
    );
  });
});

describe("an unfinished recitation", () => {
  it("resumes where it stopped, and can start over", async () => {
    const { user, value } = recite({ recitationDraft: draftOf() });
    expect(heading(15)).toBeVisible();
    expect(screen.getByText("Picking up at Name 15.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Start over" }));
    expect(heading(12)).toBeVisible();
    await waitFor(() =>
      expect(value.saveRecitationDraft).toHaveBeenCalledWith(null),
    );
  });

  it("asks before another set replaces it, and resumes it", () => {
    navigationState.search = "set=1";
    const { goTo, value } = recite({ recitationDraft: draftOf() });
    expect(
      screen.getByRole("heading", {
        name: "You have an unfinished recitation",
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Resume at Name 15" }),
    ).toHaveAttribute("href", "/practice/recite?set=2");
    goTo("set=2");
    expect(heading(15)).toBeVisible();
    expect(value.saveRecitationDraft).not.toHaveBeenCalled();
  });

  it("is kept when discarding fails, and discarded on a second try", async () => {
    navigationState.search = "set=1";
    const saveRecitationDraft = vi
      .fn<ProgressContextValue["saveRecitationDraft"]>()
      .mockRejectedValueOnce(new Error("full"))
      .mockResolvedValue(undefined);
    const { user } = recite({
      recitationDraft: draftOf(),
      saveRecitationDraft,
    });
    const discard = { name: "Discard it and recite Names 1–11" };
    await user.click(screen.getByRole("button", discard));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "It wasn't discarded",
    );
    await user.click(screen.getByRole("button", discard));
    await waitFor(() => expect(heading(1)).toBeVisible());
    expect(saveRecitationDraft).toHaveBeenLastCalledWith(null);
  });
});

describe("saving", () => {
  const lastName = () =>
    draftOf({ position: 10, missed: [SET_2[1].id, SET_2[2].id] });

  it("retries a result that failed to save, without recording it twice", async () => {
    const recordRecitation = vi
      .fn<ProgressContextValue["recordRecitation"]>()
      .mockRejectedValueOnce(new Error("full"))
      .mockResolvedValue(undefined);
    const { user } = recite({ recitationDraft: lastName(), recordRecitation });
    await user.keyboard(" ");
    await user.keyboard("2");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This result wasn't saved",
    );
    await user.dblClick(
      screen.getByRole("button", { name: "Save the result again" }),
    );
    expect(
      await screen.findByRole("button", { name: "Recite again" }),
    ).toBeEnabled();
    expect(recordRecitation).toHaveBeenCalledTimes(2);
  });

  it("carries on when the place can't be saved, and says so", async () => {
    const { user, value } = recite({
      saveRecitationDraft: vi.fn(async () => {
        throw new Error("full");
      }),
    });
    await user.keyboard(" ");
    await user.keyboard("2");
    expect(heading(13)).toBeVisible();
    expect(await screen.findByText(/Your place wasn't saved/)).toBeVisible();
    expect(value.recordRecitation).not.toHaveBeenCalled();
  });

  it("still works without storage, and never tries to save", async () => {
    const { user, value } = recite({ status: "unavailable" });
    expect(screen.getByText(/isn't letting the app save/)).toBeVisible();
    for (let i = 0; i < SET_2.length; i++) {
      await user.keyboard(" ");
      await user.keyboard("1");
    }
    expect(screen.getByText(/This result isn't kept/)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Save/ }),
    ).not.toBeInTheDocument();
    expect(value.saveRecitationDraft).not.toHaveBeenCalled();
    expect(value.recordRecitation).not.toHaveBeenCalled();
  });

  it("saves the missed Names to My list, then recites again", async () => {
    const setSaved = vi
      .fn<ProgressContextValue["setSaved"]>()
      .mockRejectedValueOnce(new Error("full"))
      .mockResolvedValue(undefined);
    const { user } = recite({ recitationDraft: lastName(), setSaved });
    await user.keyboard(" ");
    await user.keyboard("2");
    const saveAll = screen.getByRole("button", { name: "Save all to My list" });
    await user.click(saveAll);
    expect(await screen.findByText(/That wasn't saved/)).toBeVisible();
    await user.click(saveAll);
    await waitFor(() => expect(saveAll).toHaveTextContent("Saved in My list"));
    expect(saveAll).toHaveFocus();
    expect(setSaved).toHaveBeenLastCalledWith([SET_2[1].id, SET_2[2].id], true);

    await user.click(screen.getByRole("button", { name: "Recite again" }));
    expect(heading(12)).toBeVisible();
  });

  it("keeps the order of saves when one is slow", async () => {
    let finishFirst = () => {};
    const saveRecitationDraft = vi
      .fn<ProgressContextValue["saveRecitationDraft"]>()
      .mockImplementationOnce(
        () => new Promise<void>((resolve) => (finishFirst = resolve)),
      )
      .mockResolvedValue(undefined);
    const { user } = recite({ saveRecitationDraft });
    for (const key of [" ", "2", " ", "2"]) await user.keyboard(key);
    expect(saveRecitationDraft).toHaveBeenCalledTimes(1);
    await act(async () => finishFirst());
    expect(saveRecitationDraft).toHaveBeenCalledTimes(2);
    expect(within(document.body).getByText(SET_2[1].arabic)).toBeVisible();
  });
});
