import { expect, test } from "@playwright/test";

import { selectHeaderAge, selectHeaderLanguage } from "./helpers/header";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

test("an Old Norse word shows its form on Gotland with places and its own meaning", async ({
  page,
}) => {
  await page.goto("/entry/non%2Fsteinn-1");
  const card = page.getByRole("region", { name: "On Gotland" });
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(card).toContainText("Old Gutnish");
  await expect(card).toContainText("Swedish: sten");
  await expect(card).toContainText("Why linked:");
  await expect(card).toContainText("Guta lag");

  // The Old Norse part of the page is not mixed with Old Gutnish links.
  await expect(page.locator('.cross-links-list a[href*="/entry/gmq-ogt"]')).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
  ).toBe(false);

  await card.getByRole("link", { name: "stain", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("stain");
  await expect(page.locator(".cross-links-list")).toContainText("steinn");
});

test("a word without a Gotland source has no Gotland card", async ({ page }) => {
  await page.goto("/entry/non%2Fstubbr-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("stubbr", {
    timeout: 20_000,
  });
  await expect(page.getByRole("region", { name: "On Gotland" })).toHaveCount(0);
});

test("a word known only from Gotland has its own page with the attested forms", async ({
  page,
}) => {
  await page.goto("/entry/gmq-ogt%2Fkexi-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("kexi", { timeout: 20_000 });
  await expect(page.locator(".entry-label-row")).toContainText("Old Gutnish");
  await expect(page.locator(".entry-rune-panel")).toContainText("ᚴᛁᚴᛋᛁ");
  await expect(page.locator(".entry-rune-panel")).toContainText("reconstructed");
  await expect(page.locator(".sense-list")).toContainText("boathook");
  await expect(page.locator(".sense-list")).toContainText("Swedish: båtshake");
  await expect(page.locator(".text-form-list")).toContainText("56:2");
  await expect(page.locator(".entry-aside")).toContainText("Pipping (1905–1907), p. 43");

  // The other rune rows follow the same switch as Old Norse.
  await page.getByRole("radio", { name: "Short-twig" }).click();
  await expect(page.locator(".entry-runes-large")).not.toHaveText("ᚴᛁᚴᛋᛁ");

  await page.goto("/entry/gmq-ogt%2Fthings-menn-1");
  await expect(page.getByText("The edition gives the places under")).toContainText("maþr");
});

test("search and the word list find Gutnish words with Old Norse", async ({ page }) => {
  await page.goto("/?q=stain&lang=non");
  const hit = page.locator(".search-hit-row", { hasText: "stain" }).first();
  await expect(hit).toContainText("Old Gutnish", { timeout: 20_000 });

  await page.goto("/");
  await selectHeaderLanguage(page, "Old Norse");
  await page.goto("/entry");
  if (FULL_PACK) {
    await page.getByRole("searchbox", { name: "Filter this word list" }).fill("boathook");
  }
  const row = page.locator(".word-row", { hasText: "boathook" }).filter({ hasText: "kexi" });
  await expect(row).toContainText("kexi", { timeout: 20_000 });
  await expect(row).toContainText("Old Gutnish");
});

test("Old Norse opens without the Gotland pack", async ({ page }) => {
  await page.route(/\/packs\/.*ogt.*\.wpk$/, (route) => route.abort());
  await page.goto("/entry/non%2Fsteinn-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("steinn", {
    timeout: 20_000,
  });
  await expect(page.getByRole("region", { name: "On Gotland" })).toHaveCount(0);
});

test("carved words from Gotland stand on the entry and lead to the inscription", async ({
  page,
}) => {
  await page.goto("/entry/non%2Fsteinn-1");
  const card = page.getByRole("region", { name: "On Gotland" });
  const ogtSteinnCount = FULL_PACK ? 45 : 6;
  const allSteinnCount = FULL_PACK ? 980 : 8;
  await expect(card.locator(".regional-carved")).toContainText(`${ogtSteinnCount} inscriptions`, {
    timeout: 20_000,
  });

  // The whole-corpus list counts them together with the Viking Age ones.
  const carved = page.getByRole("region", { name: "Carved on" });
  await expect(carved).toContainText(`${allSteinnCount} inscriptions`);
  await carved.getByRole("button", { name: "Browse and filter" }).click();
  if (FULL_PACK) {
    await expect(carved).toContainText(`Showing ${allSteinnCount} inscriptions`, {
      timeout: 15_000,
    });
    await expect(carved.locator(".attestation-card")).toHaveCount(allSteinnCount);
  } else {
    await expect(carved.locator(".attestation-card")).toHaveCount(allSteinnCount, {
      timeout: 15_000,
    });
  }
  await expect(carved).toContainText("Scandinavian Runic-text Database");

  await card.getByRole("link", { name: "stain", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("stain");
  const own = page.getByRole("region", { name: "Carved on" });
  await expect(own).toContainText("G 1");
  await expect(own).toContainText(`${ogtSteinnCount} inscriptions`);
  await own.getByRole("button", { name: "Browse and filter" }).click();
  if (FULL_PACK) {
    await expect(own).toContainText(`Showing ${ogtSteinnCount} inscriptions`, {
      timeout: 15_000,
    });
    await expect(own.locator(".attestation-card")).toHaveCount(ogtSteinnCount);
  } else {
    await expect(own.locator(".attestation-card")).toHaveCount(ogtSteinnCount, {
      timeout: 15_000,
    });
  }
  await expect(own).toContainText(`${ogtSteinnCount} inscriptions`);
});

test("a medieval inscription opens from its address with its medieval runes", async ({
  page,
}) => {
  await page.goto("/inscription/g-102");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("G 102", { timeout: 20_000 });
  const text = page.getByLabel("Inscription text");
  await expect(text).toContainText("botolfr");
  await expect(text).toContainText("ᛒᚮᛏᚮᛚᚠᚱ");
  await expect(text).toContainText("Rendered from the transliteration in medieval runes");
  await expect(page.getByRole("region", { name: "Object and context" })).toContainText(
    "Medieval period, 1400s",
  );
  await expect(page.getByRole("region", { name: "Linked words" })).toContainText("steinn");
});

test("the inscriptions of Old Norse can be browsed by age", async ({ page }) => {
  await page.goto("/");
  await selectHeaderLanguage(page, "Old Norse");
  await page.goto("/inscriptions");
  await selectHeaderAge(page, "Middle Ages");
  if (FULL_PACK) {
    await expect(page.locator(".inscriptions-count[role='status']")).toContainText(
      "Showing 2,764 inscriptions (Middle Ages)",
      { timeout: 30_000 },
    );
    await expect(page.locator(".inscriptions-table")).toHaveAttribute("aria-rowcount", "2765");
    expect(await page.locator(".inscriptions-row").count()).toBeLessThan(80);
  } else {
    await expect(page.locator(".inscriptions-row")).toHaveCount(6);
  }
  await selectHeaderAge(page, "Viking Age");
  if (FULL_PACK) {
    await expect(page.locator(".inscriptions-count[role='status']")).toContainText(
      "Showing 3,400 inscriptions (Viking Age)",
      { timeout: 30_000 },
    );
    await expect(page.locator(".inscriptions-table")).toHaveAttribute("aria-rowcount", "3401");
    expect(await page.locator(".inscriptions-row").count()).toBeLessThan(80);
  } else {
    await expect(page.locator(".inscriptions-row")).toHaveCount(5);
  }
});

test("Old Norse opens without the inscriptions packs", async ({ page }) => {
  await page.route(/\/packs\/.*(viking-age|medieval|gotland-medieval).*\.wpk$/, (route) =>
    route.abort(),
  );
  await page.goto("/entry/non%2Fsteinn-1");
  const card = page.getByRole("region", { name: "On Gotland" });
  await expect(card).toContainText("Guta lag", { timeout: 20_000 });
  await expect(card.locator(".regional-carved")).toHaveCount(0);
});

test("a Proto-Germanic visit does not download the Gotland pack", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto("/entry/gem-pro%2Fwulfaz-1");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });
  expect(requests.filter((u) => /ogt|viking-age|gotland/.test(u))).toEqual([]);
});
