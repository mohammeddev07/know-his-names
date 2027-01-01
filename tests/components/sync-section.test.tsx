import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProgressProvider } from "@/components/providers/progress-provider";
import { SyncProvider } from "@/components/providers/sync-provider";
import { SyncSection } from "@/components/settings/sync-section";
import { IndexedDbProgressRepository } from "@/lib/storage/indexeddb-progress-repository";
import { createSyncCode } from "@/lib/sync/code";
import { enableSync, runSync } from "@/lib/sync/engine";
import { emptySnapshot, FakeVaults, makeCard } from "../unit/sync/fixtures";

vi.mock("@/lib/site", async (original) => ({
  ...(await original<typeof import("@/lib/site")>()),
  SYNC_ENABLED: true,
}));

let vaults: FakeVaults;
let repo: IndexedDbProgressRepository;

beforeEach(() => {
  vaults = new FakeVaults();
  repo = new IndexedDbProgressRepository(crypto.randomUUID());
});

function show() {
  // Also gives the page a working clipboard.
  const user = userEvent.setup();
  render(
    <ProgressProvider repository={repo}>
      <SyncProvider client={vaults}>
        <SyncSection />
      </SyncProvider>
    </ProgressProvider>,
  );
  return user;
}

const button = (name: string | RegExp) => screen.findByRole("button", { name });
const heading = (name: string) => screen.findByRole("heading", { name });

/** Another device that already syncs with this code and has met one Name. */
async function otherDevice(code: string) {
  const other = new IndexedDbProgressRepository(crypto.randomUUID());
  await other.saveCardState(makeCard("ar-rahman"));
  await enableSync(other, code);
  const deps = { storage: other, client: vaults, now: () => new Date() };
  await runSync(deps);
  return { repo: other, sync: () => runSync(deps) };
}

/** Moves with Tab until the control has focus, as a keyboard user would. */
async function tabTo(user: ReturnType<typeof userEvent.setup>, el: Element) {
  for (let i = 0; i < 20 && document.activeElement !== el; i++) {
    await user.tab();
  }
  expect(el).toHaveFocus();
}

describe("turning sync on", () => {
  it("creates a code, and waits until the learner has saved it", async () => {
    const user = show();
    const turnOn = await button("Turn on");
    await waitFor(() => expect(turnOn).toBeEnabled());
    await tabTo(user, turnOn);
    await user.keyboard("{Enter}");

    expect(await heading("Save your sync code")).toHaveFocus();
    const code = screen.getByLabelText("Sync code").textContent!;
    await tabTo(user, await button("Copy code"));
    await user.keyboard("{Enter}");
    expect(await screen.findByText("Copied.")).toBeVisible();
    expect(await navigator.clipboard.readText()).toBe(code);

    expect(await button("Turn on sync")).toBeDisabled();
    expect(await repo.getSyncSettings()).toBeNull();
    await tabTo(user, screen.getByRole("checkbox"));
    await user.keyboard(" ");
    await tabTo(user, await button("Turn on sync"));
    await user.keyboard("{Enter}");

    expect(await heading("Sync is on")).toHaveFocus();
    expect(await screen.findByText(/^Last synced/)).toBeVisible();
    expect(await repo.getSyncSettings()).toMatchObject({ code, enabled: true });
    expect(vaults.vaults.size).toBe(1);
  });

  it("changes nothing when cancelled", async () => {
    const user = show();
    const turnOn = await button("Turn on");
    await waitFor(() => expect(turnOn).toBeEnabled());
    await user.click(turnOn);
    await user.click(await button("Cancel"));
    expect(await button("Turn on")).toBeVisible();
    expect(await repo.getSyncSettings()).toBeNull();
    expect(vaults.calls).toEqual([]);
  });
});

describe("using a code", () => {
  async function openJoin() {
    const user = show();
    const use = await button("Use a code");
    await waitFor(() => expect(use).toBeEnabled());
    await user.click(use);
    return { user, input: screen.getByLabelText("Sync code") };
  }

  it("explains a mistyped code without sending anything", async () => {
    const { user, input } = await openJoin();
    const code = createSyncCode();
    const typo = (code[0] === "2" ? "3" : "2") + code.slice(1);
    await user.type(input, `${typo}{Enter}`);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That code has a mistake in it",
    );
    expect(input).toHaveFocus();
    expect(input).toBeInvalid();
    expect(vaults.calls).toEqual([]);
  });

  it("says when nothing was found, and creates nothing", async () => {
    const { user, input } = await openJoin();
    await user.type(input, `${createSyncCode()}{Enter}`);
    expect(
      await screen.findByText(/Nothing was found for this code/),
    ).toHaveRole("alert");
    expect(vaults.vaults.size).toBe(0);
    expect(await repo.getSyncSettings()).toBeNull();
    await user.click(await button("Go back"));
    expect(await button("Turn on")).toBeVisible();
  });

  it("joins and combines the progress of both devices", async () => {
    const code = createSyncCode();
    const other = await otherDevice(code);
    await repo.saveCardState(makeCard("al-malik"));
    const { user, input } = await openJoin();
    await user.click(input);
    await user.paste(code.toLowerCase().replaceAll("-", " "));
    await user.keyboard("{Enter}");
    expect(await heading("Sync is on")).toHaveFocus();
    await waitFor(async () =>
      expect(await repo.getAllCardStates()).toHaveLength(2),
    );
    await screen.findByText(/^Last synced/);
    await other.sync();
    expect(await other.repo.getAllCardStates()).toHaveLength(2);
  });
});

describe("while sync is on", () => {
  let code: string;
  beforeEach(async () => {
    code = createSyncCode();
    await enableSync(repo, code);
  });

  it("syncs on demand and confirms it", async () => {
    const user = show();
    await screen.findByText(/^Last synced/);
    const before = vaults.calls.length;
    await user.click(await button("Sync now"));
    expect(await button(/Synced/)).toBeVisible();
    expect(vaults.calls.length).toBeGreaterThan(before);
  });

  it("explains a failure quietly and keeps the button usable", async () => {
    vaults.offline = true;
    const user = show();
    expect(await screen.findByText(/can't be reached/)).toHaveRole("status");
    await user.click(await button("Sync now"));
    expect(await button("Sync now")).toBeEnabled();
    vaults.offline = false;
    await user.click(await button("Sync now"));
    expect(await screen.findByText(/^Last synced/)).toBeVisible();
    expect(screen.queryByText(/can't be reached/)).not.toBeInTheDocument();
  });

  it("shows the code only when asked", async () => {
    const user = show();
    const view = await button("View code");
    expect(screen.queryByText(code)).not.toBeInTheDocument();
    await user.click(view);
    expect(screen.getByText(code)).toBeVisible();
    await user.click(await button("Hide code"));
    expect(screen.queryByText(code)).not.toBeInTheDocument();
  });

  it("turns off here, and resumes", async () => {
    const user = show();
    await user.click(await button("Turn off on this device"));
    expect(await heading("Sync is off on this device")).toHaveFocus();
    expect(await repo.getSyncSettings()).toMatchObject({
      code,
      enabled: false,
      offReason: "manual",
    });
    await user.click(await button("Resume"));
    expect(await heading("Sync is on")).toHaveFocus();
  });

  it("asks before deleting, then forgets the code but not the progress", async () => {
    await repo.saveCardState(makeCard("ar-rahman"));
    const user = show();
    await screen.findByText(/^Last synced/);
    await user.click(await button("Delete synced data"));
    const dialog = await screen.findByRole("dialog", {
      name: "Delete synced data?",
    });
    expect(vaults.calls).not.toContain("DELETE");
    await user.click(
      within(dialog).getByRole("button", { name: "Delete synced data" }),
    );
    expect(await screen.findByText(/^Synced data deleted/)).toBeVisible();
    expect(await button("Turn on")).toBeEnabled();
    expect(await repo.getSyncSettings()).toBeNull();
    expect([...vaults.vaults.values()][0].data).toBeNull();
    expect(await repo.getAllCardStates()).toHaveLength(1);
  });

  it("keeps everything when deletion fails", async () => {
    const user = show();
    await screen.findByText(/^Last synced/);
    vaults.offline = true;
    await user.click(await button("Delete synced data"));
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Delete synced data" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The synced data wasn't deleted",
    );
    expect(await repo.getSyncSettings()).toMatchObject({ code, enabled: true });
  });
});

describe("while sync is off with a code here", () => {
  it("leads with a new code after an import, and says why", async () => {
    await enableSync(repo, createSyncCode());
    await repo.replaceAll(emptySnapshot());
    const user = show();
    expect(
      await heading("Sync was turned off when your progress was replaced"),
    ).toBeVisible();
    expect(
      screen.getByText(/old code would mix in progress from before/),
    ).toBeVisible();
    expect(await button("Resume with the old code")).toBeVisible();
    expect(vaults.calls).toEqual([]);
    await user.click(await button("Use a new code"));
    expect(await heading("Save your sync code")).toHaveFocus();
    expect(screen.getByText(/This replaces the code stored/)).toBeVisible();
  });

  it("doesn't offer to resume deleted data", async () => {
    const code = createSyncCode();
    await enableSync(repo, code);
    await otherDevice(code);
    [...vaults.vaults.values()][0].data = null;
    show();
    expect(await heading("The synced data was deleted")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Resume|Delete synced data/ }),
    ).not.toBeInTheDocument();
    expect(await button("Use a code")).toBeVisible();
  });
});
