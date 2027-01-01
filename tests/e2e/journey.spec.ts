import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { completeSession, exportBackup, introduced } from "./helpers";

async function clearProgress(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase("know-his-names");
        request.onsuccess = () => resolve();
        request.onblocked = () => resolve();
        request.onerror = () => reject(request.error);
      }),
  );
  await page.evaluate(() => localStorage.clear());
}

test("a new learner learns, reviews, keeps progress, and restores it from a backup", async ({
  page,
}, testInfo) => {
  // A new user opens the app: no account, one obvious way to begin.
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Assalamu alaikum" }),
  ).toBeVisible();
  await expect(introduced(page, 0)).toBeVisible();
  await page.getByRole("link", { name: "Start learning" }).click();

  // Learns three Names, attempting recall and using all four ratings.
  await completeSession(page, ["Again", "Hard", "Good", "Easy"]);
  const summary = page.locator("dl");
  for (const rating of ["Again", "Hard", "Good", "Easy"]) {
    await expect(
      summary.locator("div", { hasText: rating }).locator("dd"),
    ).not.toHaveText("0");
  }

  // Progress survives a reload.
  await page.goto("/");
  await page.reload();
  await expect(introduced(page, 3)).toBeVisible();
  await page.goto("/progress");
  await expect(page.getByText("Names introduced")).toBeVisible();

  // Exports a backup.
  const backupPath = testInfo.outputPath("backup.json");
  expect(await exportBackup(page, backupPath)).toMatch(
    /^know-his-names-backup-\d{4}-\d{2}-\d{2}\.json$/,
  );
  const backup = JSON.parse(fs.readFileSync(backupPath, "utf8"));
  expect(backup.format).toBe("know-his-names-backup");
  // A name card and a meaning card for each.
  expect(backup.data.cards).toHaveLength(6);
  expect(backup.data.reviews.length).toBeGreaterThanOrEqual(4);

  // Test data is cleared: the app is back to a first visit.
  await clearProgress(page);
  await page.goto("/");
  await expect(introduced(page, 0)).toBeVisible();

  // Imports the backup after confirming, and progress is restored.
  await page.goto("/settings");
  await page.locator('input[type="file"]').setInputFiles(backupPath);
  const dialog = page.getByRole("dialog", { name: "Replace your progress?" });
  await expect(dialog).toContainText("3 Names introduced");
  await dialog.getByRole("button", { name: "Replace progress" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Progress imported" }),
  ).toBeVisible();

  await page.goto("/");
  await expect(introduced(page, 3)).toBeVisible();
  await page.reload();
  await expect(introduced(page, 3)).toBeVisible();
});

test("asks for each Name before its meaning, and keeps the chosen mode", async ({
  page,
}, testInfo) => {
  await page.goto("/learn");
  const asked = await completeSession(page);
  expect(asked).toEqual([
    "name",
    "name",
    "name",
    "meaning",
    "meaning",
    "meaning",
  ]);

  await page.goto("/settings");
  await page
    .getByRole("group", { name: "Review mode" })
    .locator("label", { hasText: "Meaning" })
    .click();
  await page.reload();
  await expect(
    page
      .getByRole("group", { name: "Review mode" })
      .getByRole("radio", { name: "Meaning" }),
  ).toBeChecked();

  const backupPath = testInfo.outputPath("backup.json");
  await exportBackup(page, backupPath);
  const { data } = JSON.parse(fs.readFileSync(backupPath, "utf8"));
  expect(data.preferences.reviewMode).toBe("meaning");
  expect(
    data.reviews.filter((r: { answerStyle?: string }) => r.answerStyle),
  ).toHaveLength(6);
});

test("a damaged backup is rejected without changing progress", async ({
  page,
}) => {
  await page.goto("/settings");
  await page.locator('input[type="file"]').setInputFiles({
    name: "not-a-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"format":"something-else"}'),
  });
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "isn't a Know His Names backup" }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("cancelling an import keeps current progress", async ({
  page,
}, testInfo) => {
  await page.goto("/learn");
  await completeSession(page);
  const backupPath = testInfo.outputPath("backup.json");
  await exportBackup(page, backupPath);

  await page.locator('input[type="file"]').setInputFiles(backupPath);
  const dialog = page.getByRole("dialog", { name: "Replace your progress?" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await page.goto("/");
  await expect(introduced(page, 3)).toBeVisible();
});
