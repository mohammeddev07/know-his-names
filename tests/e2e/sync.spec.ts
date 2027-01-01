import { expect, test, type Page } from "@playwright/test";
import { completeSession, importProgress, introduced } from "./helpers";

const syncNow = async (page: Page) => {
  await page.goto("/settings");
  const saved = page.waitForResponse(
    (r) => r.url().includes("/api/vault/") && r.ok(),
  );
  await page.getByRole("button", { name: "Sync now" }).click();
  await saved;
  await expect(page.getByText(/Last synced/)).toBeVisible();
};

test("two devices share progress, which the service never sees", async ({
  browser,
}) => {
  const bodies: Buffer[] = [];
  const open = async () => {
    const page = await (await browser.newContext()).newPage();
    page.on("request", (request) => {
      if (request.url().includes("/api/vault/") && request.method() === "PUT")
        bodies.push(request.postDataBuffer()!);
    });
    return page;
  };
  const phone = await open();
  const laptop = await open();

  // The phone turns sync on with existing progress.
  await importProgress(phone);
  await phone.getByRole("button", { name: /^Turn on/ }).click();
  const code = (await phone.locator("main").innerText()).match(
    /(?:[0-9A-Z]{4}[-‐‑–\s]+){6}[0-9A-Z]{4}/,
  )![0];
  await phone.getByText("I've saved this code").click();
  await phone.getByRole("button", { name: /^Turn on/ }).click();
  await expect(phone.getByText(/Last synced/)).toBeVisible();

  // The laptop has its own progress, and joins with the code.
  await laptop.goto("/learn");
  await completeSession(laptop);
  await laptop.goto("/settings");
  await laptop.getByRole("button", { name: /Use a code/ }).click();
  await laptop.getByRole("textbox", { name: /code/i }).fill(code.toLowerCase());
  await laptop.getByRole("textbox", { name: /code/i }).press("Enter");
  await expect(laptop.getByText(/Last synced/)).toBeVisible();
  await laptop.goto("/");
  await expect(introduced(laptop, 30)).toBeVisible();

  // Learning on the laptop reaches the phone.
  await laptop.goto("/learn?more=1");
  await completeSession(laptop);
  await syncNow(laptop);
  await syncNow(phone);
  await phone.goto("/");
  await expect(introduced(phone, 33)).toBeVisible();

  expect(bodies.length).toBeGreaterThan(1);
  for (const body of bodies) {
    expect(body.toString("latin1")).not.toMatch(/ar-rahman|nameId|schedule/);
  }

  // Deleting the synced data turns sync off everywhere and loses no progress.
  await phone.goto("/settings");
  await phone.getByRole("button", { name: "Delete synced data" }).click();
  await phone
    .getByRole("dialog")
    .getByRole("button", { name: /Delete/ })
    .click();
  await expect(phone.getByRole("button", { name: /^Turn on/ })).toBeVisible();
  await laptop.goto("/settings");
  await expect(laptop.getByRole("button", { name: "Sync now" })).toHaveCount(0);
  await laptop.goto("/");
  await expect(introduced(laptop, 33)).toBeVisible();
});

test("an unknown code is refused without creating anything", async ({
  page,
}) => {
  let uploads = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/vault/") && r.method() === "PUT") uploads += 1;
  });
  await page.goto("/settings");
  await page.getByRole("button", { name: /Use a code/ }).click();
  const field = page.getByRole("textbox", { name: /code/i });
  await field.fill("0000-0000-0000-0000-0000-0000-0001");
  await field.press("Enter");
  await expect(page.getByRole("alert").first()).toBeVisible();
  expect(uploads).toBe(0);
});
