import fs from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

const RUNDATA_TEXT =
  "Based on the Scandinavian Runic-text Database, Uppsala University (ODbL), https://www.uu.se/institution/nordiska-sprak/forskning/projekt/samnordisk-runtextdatabas";

async function waitForPackReady(page: import("@playwright/test").Page) {
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/);
  await expect(page.locator("footer")).toContainText(/CC BY-SA/i);
}

test("builds attested, new, guessed, and feminine names via the Name page", async ({ page }) => {
  await page.goto("/");
  await waitForPackReady(page);

  const navLink = page
    .getByRole("navigation", { name: "Dictionary pages" })
    .getByRole("link", { name: "Names", exact: true });
  await expect(navLink).toBeVisible();
  await navLink.click();
  await expect(page).toHaveURL(/\/name$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Names");

  const firstInput = page.getByLabel("First element");
  const secondInput = page.getByLabel("Second element");
  const femaleToggle = page.getByLabel("Female form");
  const buildBtn = page.getByRole("button", { name: "Build name" });

  // 1. Attested: hlewaz + gastiz -> Hlewagastiz, DR 12 link
  await firstInput.fill("hlewaz");
  await secondInput.fill("gastiz");
  await buildBtn.click();

  const result = page.getByLabel("Name result");
  await expect(result).toBeVisible();
  await expect(result.locator(".name-display")).toHaveText("Hlewagastiz");
  await expect(result.locator(".pill-attested").first()).toHaveText("attested");
  await expect(result).toContainText("ᚺᛚᛖᚹᚨᚷᚨᛊᛏᛁᛉ");
  await expect(result).toContainText("hlewagastiz");
  await expect(result).toContainText(RUNDATA_TEXT);
  await expect(result.getByLabel("Name paradigm")).toContainText("Nominative");
  await expect(result.getByLabel("Spelling trace")).toContainText("eld.z");

  const dr12Link = result.getByLabel("Attested inscriptions").getByRole("link", { name: "DR 12" });
  await expect(dr12Link).toHaveAttribute("href", /\/inscription\/dr-12/i);

  // 2. New: ansuz + wulfaz -> Ansuwulfaz
  await firstInput.fill("ansuz");
  await secondInput.fill("wulfaz");
  await buildBtn.click();
  await expect(result.locator(".name-display")).toHaveText("Ansuwulfaz");
  await expect(result.locator(".pill-new")).toHaveText("new");

  // 3. Guessed: dagaz + gastiz -> Dagagastiz with a-stem rule warning
  await firstInput.fill("dagaz");
  await secondInput.fill("gastiz");
  await buildBtn.click();
  await expect(result.locator(".name-display")).toHaveText("Dagagastiz");
  await expect(result.locator(".pill-guessed")).toHaveText("guessed");
  await expect(result.getByLabel("Rule warnings")).toContainText("gem.name.first.a");

  // 4. Female toggle: ansuz + wulfaz -> Ansuwulfō with female rule warning
  await firstInput.fill("ansuz");
  await secondInput.fill("wulfaz");
  await femaleToggle.check();
  await buildBtn.click();
  await expect(result.locator(".name-display")).toHaveText("Ansuwulfō");
  await expect(result.locator(".pill-guessed")).toHaveText("guessed");
  await expect(result.getByLabel("Rule warnings")).toContainText("gem.name.female.a");

  // Navigate to DR 12 from attested name link
  await femaleToggle.uncheck();
  await firstInput.fill("hlewaz");
  await secondInput.fill("gastiz");
  await buildBtn.click();
  await result.getByLabel("Attested inscriptions").getByRole("link", { name: "DR 12" }).click();
  await expect(page).toHaveURL(/\/inscription\/dr-12/i);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("DR 12");
});

test("app works and Name page explains missing name data on a format 2.0 pack", async ({
  context,
  page,
}) => {
  const v20Path = path.resolve("public/packs/fixture-v20.wpk");
  test.skip(
    process.env.WURDA_FULL_PACK === "1" || !fs.existsSync(v20Path),
    "Unsigned fixture-v20.wpk is only loaded in WURDA_FIXTURE_BUILD=1 runs",
  );

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  await context.route("**/packs/pack-meta.json", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        file: "fixture-v20.wpk",
        inscriptions: null,
      }),
    });
  });

  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/fixture-v20\.wpk · \S+/);
  await expect(page.locator("footer")).toContainText(/CC BY-SA/i);

  const searchInput = page.getByRole("searchbox");
  await searchInput.fill("sword");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByLabel("Search results")).toContainText("swerdą");

  await page
    .getByRole("navigation", { name: "Dictionary pages" })
    .getByRole("link", { name: "Names", exact: true })
    .click();
  await expect(page).toHaveURL(/\/name$/);

  const notice = page.getByLabel("Name builder unavailable");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText(/format 2\.1/i);
  await expect(page.getByRole("button", { name: "Build name" })).toBeDisabled();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
