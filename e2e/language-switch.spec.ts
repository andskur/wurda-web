import { expect, test } from "@playwright/test";

import { NON_WORD_OF_THE_DAY } from "../src/lib/featured";
import { selectHeaderAge, selectHeaderLanguage } from "./helpers/header";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

function fixedDateForIndex(idx: number, length: number): Date {
  const baseDay = Math.floor(Date.UTC(2026, 11, 22) / 86_400_000);
  const targetDay = baseDay + ((idx - (baseDay % length) + length) % length);
  return new Date(targetDay * 86_400_000 + 12 * 3_600_000);
}

test("Proto-Germanic Word of the day stays the same gem-pro word before and after Old Norse loads", async ({
  page,
}) => {
  await page.goto("/");
  const wotd = page.getByRole("region", { name: "Word of the day" });
  await expect(wotd).toBeVisible({ timeout: 20_000 });
  const beforeHref = await wotd.locator(".search-wotd-lemma").getAttribute("href");
  expect(beforeHref).toMatch(/^\/entry\/gem-pro%2F/);

  await selectHeaderLanguage(page, "Old Norse");
  await expect(page.getByRole("region", { name: "By meaning" }).locator('a[href^="/entry/non%2F"]').first()).toBeVisible({
    timeout: 30_000,
  });

  await selectHeaderLanguage(page, "Proto-Germanic");
  await expect(wotd).toBeVisible({ timeout: 20_000 });
  await expect(wotd.locator(".search-wotd-lemma")).toHaveAttribute("href", beforeHref!);
});

test("Old Norse shows Word of the day and Carved in runes with only non/ links and transliteration highlight", async ({
  page,
}) => {
  if (!FULL_PACK) {
    const godrIndex = NON_WORD_OF_THE_DAY.findIndex((item) => item.entryId === "non/godr-1");
    expect(godrIndex).toBeGreaterThanOrEqual(0);
    await page.clock.setFixedTime(fixedDateForIndex(godrIndex, NON_WORD_OF_THE_DAY.length));
  }

  await page.goto("/");
  await expect(page.getByRole("region", { name: "By meaning" }).locator('a[href^="/entry/gem-pro%2F"]').first()).toBeVisible({
    timeout: 20_000,
  });

  await selectHeaderLanguage(page, "Old Norse");

  const wotd = page.getByRole("region", { name: "Word of the day" });
  await expect(wotd).toBeVisible({ timeout: 30_000 });
  const wotdHrefs = await wotd.locator('a[href^="/entry/"]').evaluateAll((els) =>
    els.map((el) => el.getAttribute("href") ?? ""),
  );
  expect(wotdHrefs.length).toBeGreaterThan(0);
  for (const href of wotdHrefs) {
    expect(href).toMatch(/^\/entry\/non%2F/);
  }
  await expect(wotd.locator(".search-wotd-translit mark.inscription-highlight")).toBeVisible();
  await expect(wotd.locator(".search-wotd-runic-line mark")).toHaveCount(0);

  const carved = page.getByRole("region", { name: "Carved in runes" });
  await expect(carved).toBeVisible();
  await expect(carved.locator(".search-carved-item")).toHaveCount(FULL_PACK ? 6 : 1);
  const carvedHrefs = await carved.locator('a[href^="/entry/"]').evaluateAll((els) =>
    els.map((el) => el.getAttribute("href") ?? ""),
  );
  expect(carvedHrefs.length).toBeGreaterThan(0);
  for (const href of carvedHrefs) {
    expect(href).toMatch(/^\/entry\/non%2F/);
  }
});

test("Old Norse hides Word of the day and Carved in runes when Viking Age pack cannot load", async ({
  page,
}) => {
  await page.route(/\/packs\/.*viking-age.*\.wpk$/, (route) => route.abort("failed"));
  await page.goto("/");
  await expect(page.getByRole("region", { name: "By meaning" }).locator('a[href^="/entry/gem-pro%2F"]').first()).toBeVisible({
    timeout: 20_000,
  });

  await selectHeaderLanguage(page, "Old Norse");
  await expect(page.getByRole("region", { name: "By meaning" }).locator('a[href^="/entry/non%2F"]').first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole("region", { name: "Word of the day" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Carved in runes" })).toHaveCount(0);
});

test("Attested only needs finds that link to words of the chosen language", async ({ page }) => {
  await page.route(/\/packs\/.*(viking-age|medieval).*\.wpk$/, (route) => route.abort("failed"));
  await page.goto("/");
  const box = page.getByRole("checkbox", { name: /Attested only/ });
  await expect(box).toBeEnabled({ timeout: 20_000 });

  // The finds in the Elder Futhark are open, but none of them links to an Old Norse word.
  await selectHeaderLanguage(page, "Old Norse");
  await expect(page.getByRole("region", { name: "By meaning" }).locator('a[href^="/entry/non%2F"]').first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(box).toBeDisabled();

  await selectHeaderLanguage(page, "Proto-Germanic");
  await expect(box).toBeEnabled();
});

test("no gem-pro card is visible while Old Norse downloads", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('.search-discover a[href^="/entry/gem-pro%2F"]').first()).toBeVisible({
    timeout: 20_000,
  });

  let releaseNon: () => void = () => {};
  const holdNon = new Promise<void>((resolve) => {
    releaseNon = resolve;
  });
  await page.route(/\/packs\/.*non.*\.wpk$/, async (route) => {
    await holdNon;
    await route.continue();
  });

  await selectHeaderLanguage(page, "Old Norse");
  await expect(page.locator(".download-toast")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".page-skeleton")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".search-discover")).toHaveCount(0);
  await expect(page.locator('.search-discover a[href^="/entry/gem-pro%2F"]')).toHaveCount(0);

  releaseNon();
  await expect(page.locator('.search-discover a[href^="/entry/non%2F"]').first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('.search-discover a[href^="/entry/gem-pro%2F"]')).toHaveCount(0);
});

const PGMC_WORD_INDEX_RE = /\/packs\/word-index-(?:fixture\.json|\d)/i;

test("Entry lists all Proto-Germanic words after switching to Old Norse and back, keeping the cached list", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const pgmcIndexRequests: string[] = [];
  page.on("request", (req) => {
    if (PGMC_WORD_INDEX_RE.test(req.url())) {
      pgmcIndexRequests.push(req.url());
    }
  });

  await page.goto("/entry");
  const title = page.locator(".word-browse-title");
  await expect(title).toHaveText(FULL_PACK ? "All 5,764 words" : /^All \d[\d,]* words$/, {
    timeout: 20_000,
  });
  expect(pgmcIndexRequests.length).toBe(1);

  await selectHeaderLanguage(page, "Old Norse");
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Inscriptions", exact: true }).click();
  await selectHeaderAge(page, "Middle Ages");
  await expect(page.locator(".inscriptions-count[role='status']")).toContainText(
    FULL_PACK ? "Showing 2,764 inscriptions (Middle Ages)" : "Middle Ages",
    { timeout: 30_000 },
  );

  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Dictionary", exact: true }).click();
  await page.getByRole("navigation", { name: "Dictionary pages" }).getByRole("link", { name: "All words", exact: true }).click();
  await expect(title).toHaveText(FULL_PACK ? "All 32,249 words" : /^All \d[\d,]* words$/, {
    timeout: 30_000,
  });
  await expect(page.locator('.word-row-lemma[href^="/entry/non%2F"]').first()).toBeVisible();

  await selectHeaderLanguage(page, "Proto-Germanic");
  await expect(page.getByText(/The word list does not match/)).toHaveCount(0);
  await expect(title).toHaveText(FULL_PACK ? "All 5,764 words" : /^All \d[\d,]* words$/, {
    timeout: 20_000,
  });
  await expect(page.locator('.word-row-lemma[href^="/entry/gem-pro%2F"]').first()).toBeVisible();
  expect(pgmcIndexRequests.length).toBe(1);
});

test("Entry lists all Proto-Germanic words after reloading with Old Norse stored and medieval packs loaded", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 20_000 });
  await selectHeaderLanguage(page, "Old Norse");
  await expect(page.getByRole("region", { name: "By meaning" }).locator('a[href^="/entry/non%2F"]').first()).toBeVisible({
    timeout: 30_000,
  });

  await page.goto("/inscriptions");
  await selectHeaderAge(page, "Middle Ages");
  await expect(page.locator(".inscriptions-count[role='status']")).toContainText(
    FULL_PACK ? "Showing 2,764 inscriptions (Middle Ages)" : "Middle Ages",
    { timeout: 30_000 },
  );

  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Dictionary", exact: true }).click();
  await selectHeaderLanguage(page, "Proto-Germanic");
  await page.getByRole("navigation", { name: "Dictionary pages" }).getByRole("link", { name: "All words", exact: true }).click();
  await expect(page.getByText(/The word list does not match/)).toHaveCount(0);
  await expect(page.locator(".word-browse-title")).toHaveText(
    FULL_PACK ? "All 5,764 words" : /^All \d[\d,]* words$/,
    { timeout: 20_000 },
  );
  await expect(page.locator('.word-row-lemma[href^="/entry/gem-pro%2F"]').first()).toBeVisible();
});

test("Proto-Germanic and Gothic switch cleanly there and back on Search and Entry", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const pgmcIndexRequests: string[] = [];
  page.on("request", (req) => {
    if (PGMC_WORD_INDEX_RE.test(req.url())) {
      pgmcIndexRequests.push(req.url());
    }
  });

  await page.goto("/");
  const wotd = page.getByRole("region", { name: "Word of the day" });
  await expect(wotd).toBeVisible({ timeout: 20_000 });
  const beforeHref = await wotd.locator(".search-wotd-lemma").getAttribute("href");
  expect(beforeHref).toMatch(/^\/entry\/gem-pro%2F/);

  let releaseGot: () => void = () => {};
  const holdGot = new Promise<void>((resolve) => {
    releaseGot = resolve;
  });
  await page.route(/\/packs\/.*got.*\.wpk$/, async (route) => {
    await holdGot;
    await route.continue();
  });

  await selectHeaderLanguage(page, "Gothic");
  await expect(page.locator(".download-toast")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".page-skeleton")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".search-discover")).toHaveCount(0);
  releaseGot();

  await expect(page.getByRole("region", { name: "By meaning" }).locator('a[href^="/entry/got%2F"]').first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole("region", { name: "Word of the day" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Carved in runes" })).toHaveCount(0);

  await selectHeaderLanguage(page, "Proto-Germanic");
  await expect(wotd).toBeVisible({ timeout: 20_000 });
  await expect(wotd.locator(".search-wotd-lemma")).toHaveAttribute("href", beforeHref!);

  await page
    .getByRole("navigation", { name: "Dictionary pages" })
    .getByRole("link", { name: "All words", exact: true })
    .click();
  const title = page.locator(".word-browse-title");
  await expect(title).toHaveText(FULL_PACK ? "All 5,764 words" : /^All \d[\d,]* words$/, {
    timeout: 20_000,
  });
  expect(pgmcIndexRequests.length).toBe(1);

  await selectHeaderLanguage(page, "Gothic");
  await expect(page.locator('.word-row-lemma[href^="/entry/got%2F"]').first()).toBeVisible({
    timeout: 30_000,
  });

  await selectHeaderLanguage(page, "Proto-Germanic");
  await expect(page.getByText(/The word list does not match/)).toHaveCount(0);
  await expect(title).toHaveText(FULL_PACK ? "All 5,764 words" : /^All \d[\d,]* words$/, {
    timeout: 20_000,
  });
  await expect(page.locator('.word-row-lemma[href^="/entry/gem-pro%2F"]').first()).toBeVisible();
  expect(pgmcIndexRequests.length).toBe(1);
});

test("Proto-Germanic and Old English switch cleanly there and back on Search and Entry", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const pgmcIndexRequests: string[] = [];
  page.on("request", (req) => {
    if (PGMC_WORD_INDEX_RE.test(req.url())) {
      pgmcIndexRequests.push(req.url());
    }
  });

  await page.goto("/");
  const wotd = page.getByRole("region", { name: "Word of the day" });
  await expect(wotd).toBeVisible({ timeout: 20_000 });
  const beforeHref = await wotd.locator(".search-wotd-lemma").getAttribute("href");
  expect(beforeHref).toMatch(/^\/entry\/gem-pro%2F/);

  let releaseAng: () => void = () => {};
  const holdAng = new Promise<void>((resolve) => {
    releaseAng = resolve;
  });
  await page.route(/\/packs\/.*ang.*\.wpk$/, async (route) => {
    await holdAng;
    await route.continue();
  });

  await selectHeaderLanguage(page, "Old English");
  await expect(page.locator(".download-toast")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".page-skeleton")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".search-discover")).toHaveCount(0);
  releaseAng();

  await expect(page.getByRole("region", { name: "By meaning" }).locator('a[href^="/entry/ang%2F"]').first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole("region", { name: "Word of the day" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Carved in runes" })).toHaveCount(0);

  await selectHeaderLanguage(page, "Proto-Germanic");
  await expect(wotd).toBeVisible({ timeout: 20_000 });
  await expect(wotd.locator(".search-wotd-lemma")).toHaveAttribute("href", beforeHref!);

  await page
    .getByRole("navigation", { name: "Dictionary pages" })
    .getByRole("link", { name: "All words", exact: true })
    .click();
  const title = page.locator(".word-browse-title");
  await expect(title).toHaveText(FULL_PACK ? "All 5,764 words" : /^All \d[\d,]* words$/, {
    timeout: 20_000,
  });
  expect(pgmcIndexRequests.length).toBe(1);

  await selectHeaderLanguage(page, "Old English");
  await expect(page.locator('.word-row-lemma[href^="/entry/ang%2F"]').first()).toBeVisible({
    timeout: 30_000,
  });

  await selectHeaderLanguage(page, "Proto-Germanic");
  await expect(page.getByText(/The word list does not match/)).toHaveCount(0);
  await expect(title).toHaveText(FULL_PACK ? "All 5,764 words" : /^All \d[\d,]* words$/, {
    timeout: 20_000,
  });
  await expect(page.locator('.word-row-lemma[href^="/entry/gem-pro%2F"]').first()).toBeVisible();
  expect(pgmcIndexRequests.length).toBe(1);
});

test("Proto-Germanic and Old Frisian switch cleanly there and back on Search and Entry", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const pgmcIndexRequests: string[] = [];
  page.on("request", (req) => {
    if (PGMC_WORD_INDEX_RE.test(req.url())) {
      pgmcIndexRequests.push(req.url());
    }
  });

  await page.goto("/");
  const wotd = page.getByRole("region", { name: "Word of the day" });
  await expect(wotd).toBeVisible({ timeout: 20_000 });
  const beforeHref = await wotd.locator(".search-wotd-lemma").getAttribute("href");
  expect(beforeHref).toMatch(/^\/entry\/gem-pro%2F/);

  let releaseOfs: () => void = () => {};
  const holdOfs = new Promise<void>((resolve) => {
    releaseOfs = resolve;
  });
  await page.route(/\/packs\/.*ofs.*\.wpk$/, async (route) => {
    await holdOfs;
    await route.continue();
  });

  await selectHeaderLanguage(page, "Old Frisian");
  await expect(page.locator(".search-discover")).toHaveCount(0);
  releaseOfs();

  await expect(page.getByRole("region", { name: "By meaning" }).locator('a[href^="/entry/ofs%2F"]').first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole("region", { name: "Word of the day" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Carved in runes" })).toHaveCount(0);

  await selectHeaderLanguage(page, "Proto-Germanic");
  await expect(wotd).toBeVisible({ timeout: 20_000 });
  await expect(wotd.locator(".search-wotd-lemma")).toHaveAttribute("href", beforeHref!);

  await page
    .getByRole("navigation", { name: "Dictionary pages" })
    .getByRole("link", { name: "All words", exact: true })
    .click();
  const title = page.locator(".word-browse-title");
  await expect(title).toHaveText(FULL_PACK ? "All 5,764 words" : /^All \d[\d,]* words$/, {
    timeout: 20_000,
  });
  expect(pgmcIndexRequests.length).toBe(1);

  await selectHeaderLanguage(page, "Old Frisian");
  await expect(page.locator('.word-row-lemma[href^="/entry/ofs%2F"]').first()).toBeVisible({
    timeout: 30_000,
  });

  await selectHeaderLanguage(page, "Proto-Germanic");
  await expect(page.getByText(/The word list does not match/)).toHaveCount(0);
  await expect(title).toHaveText(FULL_PACK ? "All 5,764 words" : /^All \d[\d,]* words$/, {
    timeout: 20_000,
  });
  await expect(page.locator('.word-row-lemma[href^="/entry/gem-pro%2F"]').first()).toBeVisible();
  expect(pgmcIndexRequests.length).toBe(1);
});
