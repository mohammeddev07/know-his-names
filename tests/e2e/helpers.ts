import fs from "node:fs";
import { expect, type Page } from "@playwright/test";

interface Name {
  id: string;
  arabic: string;
  transliteration: string;
  shortMeaning: string;
}

export const NAMES: Name[] = JSON.parse(
  fs.readFileSync("content/names/names.json", "utf8"),
).names;

/**
 * Works through the current session, answering Name choices correctly and
 * using `ratings` in order for recalls, then Easy so that it can finish. Waits
 * for the session to move on after each step. Returns what was asked.
 */
export async function completeSession(page: Page, ratings: string[] = []) {
  const complete = page.getByRole("heading", { name: "Session complete" });
  const progress = page.getByRole("progressbar");
  const next = page.getByRole("button", { name: "Continue", exact: true });
  const reveal = page.getByRole("button", { name: /^Reveal / });
  const choices = page.getByRole("group", { name: "Choose the Name" });
  const asked: ("name" | "meaning")[] = [];

  for (let step = 0; step < 60; step++) {
    await expect(complete.or(next).or(reveal).or(choices)).toBeVisible();
    if (await complete.isVisible()) return asked;

    const before = await progress.getAttribute("aria-valuenow");
    if (await choices.isVisible()) {
      asked.push("name");
      const meaning = await page.getByRole("heading", { level: 1 }).innerText();
      const name = NAMES.find((n) => n.shortMeaning === meaning)!;
      await choices.getByRole("button", { name: name.transliteration }).click();
      await next.click();
    } else if (await reveal.isVisible()) {
      asked.push(
        (await reveal.innerText()).includes("Name") ? "name" : "meaning",
      );
      await reveal.click();
      const rating = ratings.shift() ?? "Easy";
      await page
        .getByRole("button", { name: new RegExp(`^${rating}\\b`) })
        .click();
    } else {
      await next.click();
    }

    await expect
      .poll(
        async () =>
          (await complete.isVisible()) ||
          (await progress
            .getAttribute("aria-valuenow", { timeout: 500 })
            .catch(() => before)) !== before,
      )
      .toBe(true);
  }
  throw new Error("The session did not finish");
}

export const introduced = (page: Page, n: number) =>
  page.getByText(new RegExp(`^\\s*${n}\\s+of 99 Names introduced`));

export async function exportBackup(page: Page, path: string) {
  await page.goto("/settings");
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export progress" }).click();
  const download = await downloading;
  await download.saveAs(path);
  return download.suggestedFilename();
}

/** Gives the learner 30 Names at different stages, through a real import. */
export async function importProgress(page: Page) {
  const now = Date.now();
  const day = 86_400_000;
  const iso = (time: number) => new Date(time).toISOString();
  const cards = NAMES.slice(0, 30).flatMap(({ id }, i) =>
    (["name", "meaning"] as const).map((cardType) => ({
      id: `${id}:${cardType}`,
      nameId: id,
      cardType,
      introducedAt: iso(now - (30 - i) * day),
      schedule: {
        due: iso(now + (i % 4 === 0 ? -1 : (i % 7) + 1) * day),
        stability: i < 9 ? 40 : 6,
        difficulty: 5,
        elapsedDays: 3,
        scheduledDays: 5,
        learningSteps: 0,
        reps: 5,
        lapses: i % 9 === 0 ? 2 : 0,
        phase: "review",
        lastReview: iso(now - 3 * day),
      },
    })),
  );
  const backup = {
    format: "know-his-names-backup",
    schemaVersion: 2,
    exportedAt: iso(now),
    app: { version: "test", contentVersion: "test" },
    data: {
      cards,
      reviews: [],
      preferences: {
        newNamesPerDay: 3,
        theme: "system",
        showTransliteration: true,
        reviewMode: "mixed",
        nameAnswerStyle: "auto",
      },
      saved: [2, 5, 22].map((i) => ({
        nameId: NAMES[i].id,
        saved: true,
        updatedAt: iso(now),
      })),
    },
  };
  await page.goto("/settings");
  await page.locator('input[type="file"]').setInputFiles({
    name: "progress.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Replace progress" })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Progress imported" }).first(),
  ).toBeVisible();
}
