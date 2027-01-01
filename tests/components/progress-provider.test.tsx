import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProgressProvider } from "@/components/providers/progress-provider";
import { useProgress } from "@/hooks/use-progress";
import { IndexedDbProgressRepository } from "@/lib/storage/indexeddb-progress-repository";
import { reviewCard } from "./test-utils";

let repo: IndexedDbProgressRepository;

beforeEach(() => {
  repo = new IndexedDbProgressRepository(`provider-${crypto.randomUUID()}`);
  // jsdom has no matchMedia; the provider's theme code reads it on load.
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup() {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ProgressProvider repository={repo}>{children}</ProgressProvider>
  );
  return renderHook(() => useProgress(), { wrapper });
}

const nameCard = (nameId: string) => ({
  ...reviewCard(nameId),
  id: `${nameId}:name`,
  cardType: "name" as const,
});

describe("ProgressProvider name cards", () => {
  it("splits stored cards into meaning and name maps", async () => {
    await repo.saveCardState(reviewCard("ar-rahman"));
    await repo.saveCardState(nameCard("ar-rahman"));
    const { result } = setup();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.cards.get("ar-rahman")?.cardType).toBe("meaning");
    expect(result.current.nameCards.get("ar-rahman")?.cardType).toBe("name");
  });

  it("ignores name cards for Names missing from content", async () => {
    await repo.saveCardState(nameCard("gone"));
    const { result } = setup();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.nameCards.size).toBe(0);
  });

  it("creates the name card on its first review", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.status).toBe("ready"));

    await act(async () => {
      await result.current.review("ar-rahman", "good", "name");
    });
    expect((await repo.getCardState("ar-rahman:name"))?.schedule.reps).toBe(1);
    expect(result.current.nameCards.has("ar-rahman")).toBe(true);
    expect(result.current.cards.size).toBe(0);
  });

  it("still refuses to review a meaning card that doesn't exist", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    await expect(result.current.review("ar-rahman", "good")).rejects.toThrow();
  });

  it("creates both cards when a Name is met, and reviews them separately", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.status).toBe("ready"));

    await act(() => result.current.introduce("ar-rahman"));
    expect(result.current.nameCards.has("ar-rahman")).toBe(true);
    expect(result.current.cards.has("ar-rahman")).toBe(true);
    expect(result.current.preview("ar-rahman", "name")).not.toBeNull();

    await act(async () => {
      await result.current.review("ar-rahman", "good", "name", "choice");
    });
    expect((await repo.getCardState("ar-rahman:name"))?.schedule.reps).toBe(1);
    expect((await repo.getCardState("ar-rahman:meaning"))?.schedule.reps).toBe(
      0,
    );
    expect((await repo.getReviewHistory())[0].answerStyle).toBe("choice");
  });
});

describe("ProgressProvider My list and recitations", () => {
  it("adds and removes saved Names, keeping the removal for sync", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    await act(() => result.current.setSaved(["ar-rahman", "ar-rahim"], true));
    await act(() => result.current.setSaved(["ar-rahman"], false));
    expect([...result.current.saved.keys()]).toEqual(["ar-rahim"]);
    expect(await repo.getSaved()).toHaveLength(2);
    expect(result.current.changeCount).toBe(2);
  });

  it("records a recitation, clears the draft and leaves reviews alone", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    await act(() =>
      result.current.saveRecitationDraft({
        scope: 1,
        position: 4,
        missed: [],
        startedAt: new Date().toISOString(),
      }),
    );
    await act(() =>
      result.current.recordRecitation({ scope: 1, missed: ["ar-rahim"] }),
    );
    expect(result.current.recitations[0]).toMatchObject({
      scope: 1,
      total: 11,
      missed: ["ar-rahim"],
    });
    expect(result.current.recitationDraft).toBeNull();
    expect(await repo.getRecitationDraft()).toBeNull();
    expect(await repo.getReviewHistory()).toEqual([]);
    expect(await repo.getAllCardStates()).toEqual([]);
  });
});

describe("a slow read", () => {
  it("never replaces what was learned meanwhile", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.status).toBe("ready"));

    // The next read starts before the Name is met and ends after it.
    const original = repo.getAllCardStates.bind(repo);
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const read = vi
      .spyOn(repo, "getAllCardStates")
      .mockImplementationOnce(async () => {
        const cards = await original();
        await gate;
        return cards;
      });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(read).toHaveBeenCalled());
    await act(() => result.current.introduce("ar-rahman"));
    await act(async () => release());

    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    expect(result.current.nameCards.has("ar-rahman")).toBe(true);
    await act(async () => {
      await result.current.review("ar-rahman", "good", "meaning");
    });
    expect(result.current.cards.get("ar-rahman")?.schedule.reps).toBe(1);
  });
});
