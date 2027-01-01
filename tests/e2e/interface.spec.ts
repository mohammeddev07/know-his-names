import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { importProgress } from "./helpers";

const ROUTES = [
  "/",
  "/learn?more=1",
  "/review",
  "/practice",
  "/practice/2",
  "/practice/2#order",
  "/practice/recite?set=2",
  "/practice/list",
  "/explore",
  "/names/al-ghaffar",
  "/progress",
  "/settings",
  "/sources",
];

for (const colorScheme of ["light", "dark"] as const) {
  test(`every screen is accessible and fits a small phone (${colorScheme})`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({
      colorScheme,
      // Settled colours, not ones caught halfway through a fade.
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(e.message));
    await importProgress(page);

    for (const route of ROUTES) {
      await page.goto(route);
      await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
      await expect(page.getByRole("heading").first()).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect
        .soft(
          violations.map(({ id, nodes }) => [
            id,
            nodes.slice(0, 3).map((n) => n.html.slice(0, 160)),
          ]),
          route,
        )
        .toEqual([]);

      const size = page.viewportSize()!;
      await page.setViewportSize({ width: 320, height: 640 });
      // Polled: the layout may take a frame to settle after the resize.
      // Compared with clientWidth, as some systems' scrollbars take up space.
      await expect
        .soft(async () => {
          const overflow = await page.evaluate(() => {
            const { scrollWidth, clientWidth } = document.documentElement;
            return scrollWidth - clientWidth;
          });
          expect(overflow, `${route} at 320px`).toBeLessThanOrEqual(0);
        })
        .toPass({ timeout: 5_000 });
      await page.setViewportSize(size);
    }
    expect(errors).toEqual([]);
    await context.close();
  });
}

test("the theme toggle changes and keeps the theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "light");
  await page
    .getByRole("banner")
    .getByRole("button", { name: /dark|theme/i })
    .click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
});

test("swiping a revealed card rates it once", async ({ page }) => {
  await importProgress(page);
  await page.goto("/review");
  const progress = page.getByRole("progressbar");
  await page.getByRole("button", { name: /^Reveal/ }).click();
  await expect(page.getByRole("button", { name: /^Good/ })).toBeVisible();

  const card = (await page.locator("article").boundingBox())!;
  const x = card.x + card.width / 2;
  const y = card.y + 60;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 220, y, { steps: 15 });
  await page.mouse.up();
  await expect(progress).toHaveAttribute("aria-valuenow", "1");
  await expect(page.getByRole("button", { name: /^Reveal/ })).toBeVisible();
  await expect(progress).toHaveAttribute("aria-valuenow", "1");
});
