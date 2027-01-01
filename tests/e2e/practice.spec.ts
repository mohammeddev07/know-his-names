import { expect, test } from "@playwright/test";
import { importProgress, NAMES } from "./helpers";

test("recites a set by keyboard, resuming where it stopped", async ({
  page,
}) => {
  await page.goto("/practice/2");
  await page.getByRole("link", { name: "Recite this set" }).click();
  const reveal = page.getByRole("button", { name: "Reveal Name" });
  const knew = page.getByRole("button", { name: /^Knew it/ });

  for (let i = 0; i < 4; i++) {
    await expect(
      page.getByRole("heading", { name: `Name ${12 + i} of 99` }),
    ).toBeVisible();
    await expect(reveal).toBeVisible();
    await page.keyboard.press("Space");
    await expect(knew).toBeVisible();
    await expect(page.getByText(NAMES[11 + i].transliteration)).toBeVisible();
    await page.keyboard.press(i === 1 ? "1" : "2");
  }
  await expect(
    page.getByRole("heading", { name: "Name 16 of 99" }),
  ).toBeVisible();

  // The place is kept, and Practice offers to carry on.
  await page.goto("/practice");
  await page
    .getByRole("link", { name: /Resume|Continue/ })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Name 16 of 99" }),
  ).toBeVisible();
  for (let i = 4; i < 11; i++) {
    await expect(reveal).toBeVisible();
    await page.keyboard.press("Space");
    await expect(knew).toBeVisible();
    await page.keyboard.press("2");
  }

  await expect(
    page.getByRole("heading", { name: "Recitation complete" }),
  ).toBeVisible();
  await expect(page.getByText("Longest run: 9 Names in a row.")).toBeVisible();
  await page.getByRole("button", { name: /Save .*My list/ }).click();
  await expect(page.getByText("Saved in My list.")).toBeVisible();
  await page.goto("/practice/list");
  await expect(page.locator("main li")).toHaveCount(1);
  await expect(page.locator("main li")).toContainText(
    NAMES[12].transliteration,
  );
});

test("puts Names in order by dragging and with the buttons", async ({
  page,
}) => {
  await page.goto("/practice/1#order");
  const rows = page.locator("main li");
  await expect(rows).toHaveCount(6);
  const order = async () =>
    (await rows.allInnerTexts()).map((text) =>
      NAMES.slice(0, 6).findIndex((n) => text.includes(n.transliteration)),
    );

  // Drag the first row below the second.
  const before = await order();
  const from = (await rows
    .nth(0)
    .getByText(NAMES[before[0]].arabic)
    .boundingBox())!;
  const first = (await rows.nth(0).boundingBox())!;
  const second = (await rows.nth(1).boundingBox())!;
  const handleX = first.x + 24;
  await page.mouse.move(handleX, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(handleX, second.y + second.height * 0.5, { steps: 12 });
  await page.mouse.move(handleX, second.y + second.height * 0.9, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => (await order()).slice(0, 2))
    .toEqual([before[1], before[0]]);

  // Sort the rest with the buttons.
  for (let target = 0; target < 6; target++) {
    for (;;) {
      const at = (await order()).indexOf(target);
      if (at === target) break;
      await rows.nth(at).getByRole("button", { name: /up/i }).click();
      await expect
        .poll(async () => (await order()).indexOf(target))
        .toBe(at - 1);
    }
  }
  await page.getByRole("button", { name: "Check order" }).click();
  await expect(page.getByText("That's the right order.")).toBeVisible();
  await page.getByRole("link", { name: /Continue/ }).click();
  await expect(rows).toHaveCount(5);

  // Back works through each part, also after visiting another page.
  await page.getByRole("button", { name: "Show the answer" }).click();
  await page.getByRole("link", { name: "Recite this set" }).click();
  await expect(
    page.getByRole("heading", { name: "Name 1 of 99" }),
  ).toBeVisible();
  await page.goBack();
  await expect(rows).toHaveCount(5);
  await page.goBack();
  await expect(rows).toHaveCount(6);
});

test("removes a Name from My list and brings it back with Undo", async ({
  page,
}) => {
  await importProgress(page);
  await page.goto("/practice/list");
  const rows = page.locator("main li");
  await expect(rows).toHaveCount(3);
  await rows.first().getByRole("button").first().click();
  await page.getByRole("menuitem", { name: /Remove/ }).click();
  await expect(rows).toHaveCount(2);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText(NAMES[2].transliteration);
});
