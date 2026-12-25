import { expect, test } from "@playwright/test";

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

  // The Old Norse part of the page is not mixed with it.
  await expect(page.locator(".cross-links-list", { hasText: "stain" })).toHaveCount(0);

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
  await page.getByRole("radio", { name: "Old Norse" }).first().click();
  await page.goto("/entry");
  const row = page.locator(".word-row", { hasText: "boathook" });
  await expect(row).toContainText("kexi", { timeout: 20_000 });
  await expect(row).toContainText("Old Gutnish");
});

test("Old Norse opens without the Gotland pack", async ({ page }) => {
  await page.route("**/packs/fixture-ogt.wpk", (route) => route.abort());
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
  await expect(card.locator(".regional-carved")).toContainText("6 inscriptions", {
    timeout: 20_000,
  });

  // The whole-corpus list counts them together with the Viking Age ones.
  const carved = page.getByRole("region", { name: "Carved on" });
  await expect(carved).toContainText("8 inscriptions");
  await carved.getByRole("button", { name: "Browse and filter" }).click();
  await expect(carved.locator(".attestation-card")).toHaveCount(8, { timeout: 15_000 });
  await expect(carved).toContainText("Scandinavian Runic-text Database");

  await card.getByRole("link", { name: "stain", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("stain");
  const own = page.getByRole("region", { name: "Carved on" });
  await expect(own).toContainText("G 1");
  await expect(own).toContainText("6 inscriptions");
  await own.getByRole("button", { name: "Browse and filter" }).click();
  await expect(own.locator(".attestation-card")).toHaveCount(6, { timeout: 15_000 });
  await expect(own).toContainText("6 inscriptions");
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

test("the inscriptions of Old Norse can be browsed by period", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: "Old Norse" }).first().click();
  await page.goto("/inscriptions");
  await page.getByRole("button", { name: "Gotland (Middle Ages)" }).click({ timeout: 20_000 });
  await expect(page.locator(".inscriptions-row")).toHaveCount(6);
  await page.getByRole("button", { name: "Viking Age", exact: true }).click();
  await expect(page.locator(".inscriptions-row")).toHaveCount(3);
});

test("Old Norse opens without the inscriptions packs", async ({ page }) => {
  await page.route(/fixture-(viking-age|gotland-medieval)\.wpk/, (route) => route.abort());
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
