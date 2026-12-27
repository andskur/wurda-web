import { expect, test } from "@playwright/test";

import { expectHeaderLanguage, selectHeaderAge, selectHeaderLanguage } from "./helpers/header";

const FULL_PACK = Boolean(process.env.WURDA_FULL_PACK);

test("search offers Old English, downloads only that pack, and finds words by meaning and spelling", async ({
  page,
}) => {
  const nonRequests: string[] = [];
  page.on("request", (req) => {
    if (/fixture-non\.wpk|preview-.*non.*\.wpk|word-index-non/i.test(req.url())) {
      nonRequests.push(req.url());
    }
  });
  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
  await selectHeaderLanguage(page, "Old English");
  await expectHeaderLanguage(page, "Old English");
  await expect(
    page.getByRole("group", { name: "Insert Old English letter into search" }),
  ).toBeVisible();

  const results = page.getByRole("region", { name: "Search results" });
  const search = page.getByRole("searchbox");
  await search.fill("wolf");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(results).toContainText("wulf", { timeout: 20_000 });
  await expect(results).toContainText("Old English");

  // An inflected form and another spelling of the word both find it.
  for (const spelling of ["cyninges", "kyning"]) {
    await search.fill(spelling);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(results).toContainText("cyning", { timeout: 15_000 });
    await expect(results).toContainText("king");
  }
  expect(nonRequests).toEqual([]);
});

test("entry shows Anglo-Saxon runes, forms, other spellings, and the Clark Hall section", async ({
  page,
}) => {
  await page.goto("/entry/ang%2Fcyning-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("cyning", {
    timeout: 20_000,
  });
  const main = page.locator("main");
  await expect(main).toContainText("ᚳᚣᚾᛁᛝ");
  await expect(main).toContainText("Also spelled");
  await expect(main).toContainText("kyning");
  await expect(main).toContainText("cyninges");
  await expect(main).toContainText("Clark Hall (1916)");

  // A word that only Clark Hall has.
  await page.goto("/entry/ang%2Fburhwita-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("burhwita", {
    timeout: 20_000,
  });
  await expect(main).toContainText("town councillor");
  await expect(main).toContainText("ᛒᚢᚱᚻᚹᛁᛏᚪ");
});

test("Old English and Proto-Germanic entries link to each other", async ({ page }) => {
  await page.goto("/entry/ang%2Fwulf-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("wulf", { timeout: 20_000 });
  await page.getByLabel("Related entries").getByRole("link", { name: /\*wulfaz/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("wulfaz", {
    timeout: 15_000,
  });
  await page.getByLabel("Related entries").getByRole("link", { name: /wulf\b/ }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("wulf", { timeout: 15_000 });
  await expect(page).toHaveURL(/ang%2Fwulf-1/);
});

test("Runes writes the futhorc and lists its signs", async ({ page }) => {
  await page.goto("/runes?write=ang%2Fsingan-1&pairing=ang.futhorc");
  await expect(page.locator(".runes-big").first()).toHaveText("ᛋᛁᛝᚪᚾ", { timeout: 20_000 });
});

test("Browse, Compare, Draft, and Metre accept Old English", async ({ page }) => {
  await page.goto("/entry");
  await selectHeaderLanguage(page, "Old English");
  await expect(page.locator(".word-alpha-nav")).toContainText("þ", { timeout: 20_000 });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
  ).toBe(false);
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto("/compare?words=gem-pro%2Fwulfaz-1,non%2Fulfr-1,ang%2Fwulf-1");
  await expect(page.locator(".compare-table, .compare-grid").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator("main")).toContainText("wulfaz");
  await expect(page.locator("main")).toContainText("ulfr");
  await expect(page.locator("main")).toContainText("ᚹᚢᛚᚠ");

  await page.goto("/entry/ang%2Fhring-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("hring", {
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "Add to draft" }).click();
  await page.getByRole("link", { name: "Open draft" }).click();
  await expect(page.getByLabel("Draft script")).toHaveValue("ang.futhorc");
  await expect(page.getByLabel("Draft words")).toContainText("hring");

  await page.goto("/metre");
  await page.getByRole("button", { name: /Beowulf/ }).click();
  await expect(page.locator("main")).toContainText("cyning");
  await expect(page.locator("main")).toContainText("Jakob Schipper");
  await expect(page.locator("main")).toContainText("Notes and assumptions", { timeout: 20_000 });
});

test("full pack: Old English words of Wiktionary and of Clark Hall alone", async ({ page }) => {
  test.skip(!FULL_PACK, "Requires the full Old English pack");
  await page.goto("/entry/ang%2Fcyning-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("cyning", {
    timeout: 60_000,
  });
  await expect(page.locator("main")).toContainText("cyningas");
});

test("the Old English finds are a corpus of their own, linked to the dictionary", async ({ page }) => {
  test.skip(!FULL_PACK, "requires WURDA_FULL_PACK=1");
  const nonRequests: string[] = [];
  await page.route(/\/packs\/.*(non|viking-age|medieval|gotland).*\.wpk$/i, (route) => {
    nonRequests.push(route.request().url());
    return route.abort("failed");
  });

  await page.goto("/inscriptions");
  await expect(page.locator(".inscriptions-count[role='status']")).toContainText("Showing 433 inscriptions (Early runes)", { timeout: 30_000 });
  await expect(page.locator(".inscriptions-sub")).not.toContainText(/Anglo-Saxon|Old English/i);

  // Anglo-Saxon runes opens directly from the startup pack without Old Norse.
  await selectHeaderAge(page, "Anglo-Saxon runes");
  await expect(page.locator(".inscriptions-count[role='status']")).toContainText("Showing 93 inscriptions (Anglo-Saxon runes)", {
    timeout: 30_000,
  });
  await expect(page.locator(".inscriptions-sub")).toContainText("Anglo-Saxon runic finds");
  const list = page.getByLabel("Inscriptions list");
  await expect(list).toContainText("RunesDB.de");
  await expect(list).not.toContainText("Uppsala");
  expect(nonRequests).toEqual([]);

  // Check the age menu fits at 390 x 664 with no sideways scroll.
  await page.setViewportSize({ width: 390, height: 664 });
  await page.locator("#header-age-dropdown").click();
  const ageMenu = page.getByRole("listbox", { name: "Age" });
  await expect(ageMenu.getByRole("option", { name: /^Anglo-Saxon runes/i })).toContainText("93");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
  ).toBe(false);
  await page.getByRole("button", { name: "Close Age menu" }).click();
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto("/inscription/oe-gb-52");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("OE-GB-52", { timeout: 30_000 });
  await expect(page.getByLabel("Inscription text")).toContainText("ᛒᛠᚷᚾᚩᚦ");
  const linked = page.getByLabel("Linked words");
  await expect(linked).toContainText("RunesDB.de");

  // The word page downloads the Old English dictionary and shows the find.
  await page.goto("/entry/ang%2Ffisc-1");
  const attested = page.getByLabel("Attested in");
  await expect(attested).toContainText("OE-F-3", { timeout: 30_000 });
  await expect(attested).toContainText("RunesDB.de");

  await page.goto("/?lang=ang&attested=1");
  const results = page.getByRole("region", { name: "Search results" });
  await expect(results).toContainText("Bēagnōþ", { timeout: 30_000 });
});
