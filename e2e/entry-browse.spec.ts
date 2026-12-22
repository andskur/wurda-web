import { expect, test } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

async function waitForBrowseReady(page: import("@playwright/test").Page) {
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/);
  await expect(page.locator(".word-browse-title")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Jump to letter" })).toBeVisible();
}

test("Entry browse supports alphabet jump, scroll-spy, kind filter, Back, and recently opened", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/entry");
  await waitForBrowseReady(page);

  if (FULL_PACK) {
    await expect(page.locator(".word-browse-title")).toHaveText("All 5,764 words");
    const expectedKinds: Array<[string, string]> = [
      ["Nouns", "2,583"],
      ["Weak verbs", "1,221"],
      ["Adjectives", "811"],
      ["Strong verbs", "579"],
      ["Names", "113"],
      ["Adverbs", "98"],
      ["Pronouns", "43"],
      ["Numbers", "31"],
    ];
    for (const [label, count] of expectedKinds) {
      await expect(
        page.locator(".word-kind-btn", {
          has: page.locator(".word-kind-label", { hasText: new RegExp(`^${label}$`) }),
        }),
      ).toContainText(count);
    }
  } else {
    await expect(page.locator(".word-browse-title")).toContainText(/^All \d[\d,]* words$/);
  }

  // No history yet: Recently opened card must be hidden.
  await expect(page.getByRole("region", { name: "Recently opened" })).toHaveCount(0);

  // Jump to a later letter via side alphabet.
  const nav = page.getByRole("navigation", { name: "Jump to letter" });
  const targetLetter = FULL_PACK ? "w" : "s";
  const targetBtn = nav.locator(".word-alpha-btn", {
    has: page.locator(".word-alpha-char", { hasText: new RegExp(`^${targetLetter}$`) }),
  });
  await targetBtn.click();
  await expect(targetBtn).toHaveAttribute("aria-current", "location");
  await expect(page).toHaveURL(new RegExp(`letter=${targetLetter}`));

  const targetSection = page.locator(`.word-letter-section[data-letter="${targetLetter}"]`);
  const targetHeading = targetSection.locator("h2");
  await expect(targetHeading).toBeFocused();
  // Wait for scroll animation/content-visibility settle check to finish.
  await page.waitForTimeout(800);
  const headingTop = await targetHeading.evaluate((el) => el.getBoundingClientRect().top);
  const stripBottom = await page
    .locator(".tab-strip-shell")
    .evaluate((el) => el.getBoundingClientRect().bottom);
  expect(headingTop).toBeGreaterThanOrEqual(stripBottom - 4);
  expect(headingTop).toBeLessThanOrEqual(stripBottom + 48);

  // Scroll to bottom: last non-empty letter must become current.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(250);
  const lastLetter = await page.evaluate(() => {
    const sections = document.querySelectorAll(".word-letter-section");
    return sections[sections.length - 1]?.getAttribute("data-letter") ?? "";
  });
  const lastBtn = nav.locator(".word-alpha-btn[aria-current='location'] .word-alpha-char");
  await expect(lastBtn).toHaveText(lastLetter);

  // Scroll back to top: current letter changes back to first letter.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  const firstLetter = await page.evaluate(() => {
    return document.querySelector(".word-letter-section")?.getAttribute("data-letter") ?? "";
  });
  await expect(nav.locator(".word-alpha-btn[aria-current='location'] .word-alpha-char")).toHaveText(
    firstLetter,
  );

  // Filter by kind of word (Nouns): URL updates, 0-count letters disabled, one click clears.
  const nounsBtn = page.locator(".word-kind-btn", {
    has: page.locator(".word-kind-label", { hasText: /^Nouns$/ }),
  });
  await nounsBtn.click();
  await expect(nounsBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/kind=noun/);
  await expect(page.locator(".word-filter-bar")).toContainText(/nouns/i);

  // On full pack, jumping to suffixes works cleanly after clearing filter.
  await nounsBtn.click();
  await expect(nounsBtn).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".word-filter-bar")).toHaveCount(0);

  if (FULL_PACK) {
    // Names filter disables letters without names.
    const namesBtn = page.locator(".word-kind-btn", { hasText: "Names" });
    await namesBtn.click();
    await expect(namesBtn).toHaveAttribute("aria-pressed", "true");
    const disabledCount = await nav.locator(".word-alpha-btn:disabled").count();
    expect(disabledCount).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Clear filter" }).click();
    await expect(namesBtn).toHaveAttribute("aria-pressed", "false");
  }

  // Open a word from the list and navigate Back: URL restored and Recently opened appears.
  const filterBtn = page.locator(".word-kind-btn", {
    has: page.locator(".word-kind-label", { hasText: /^Nouns$/ }),
  });
  await filterBtn.click();
  await expect(page.locator(".word-filter-bar")).toBeVisible();
  const firstRowLink = page.locator(".word-row-lemma").first();
  const openedLemma = (await firstRowLink.innerText()).replace(/^\*/, "");
  await firstRowLink.click();
  await expect(page).toHaveURL(/\/entry\/.+/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(openedLemma);

  await page.goBack();
  await waitForBrowseReady(page);
  await expect(page).toHaveURL(/\/entry\?.*kind=noun/);
  const recentCard = page.getByRole("region", { name: "Recently opened" });
  await expect(recentCard).toBeVisible();
  await expect(recentCard).toContainText(openedLemma);
});

test("Entry browse works at 390 px phone width with no sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/entry");
  await waitForBrowseReady(page);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);

  const firstCountDisplay = await page
    .locator(".word-alpha-count")
    .first()
    .evaluate((el) => getComputedStyle(el).display);
  expect(firstCountDisplay).toBe("none");

  const btnBox = await page.locator(".word-alpha-btn").first().boundingBox();
  expect(btnBox).not.toBeNull();
  expect(btnBox!.width).toBeGreaterThanOrEqual(24);
  expect(btnBox!.height).toBeGreaterThanOrEqual(24);
});

test("Entry browse handles missing and stale word-index.json gracefully", async ({ page }) => {
  await page.route("**/packs/word-index.json", (route) =>
    route.fulfill({ status: 404, body: "Not found" }),
  );
  await page.goto("/entry");
  await expect(page.getByRole("region", { name: "Word index unavailable" })).toContainText(
    "npm run setup",
  );
  const lookupTarget = FULL_PACK ? "wulfaz" : "swerdą";
  await page.getByLabel("Entry ID or lemma").fill(lookupTarget);
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(lookupTarget);

  await page.unroute("**/packs/word-index.json");
  await page.route("**/packs/word-index.json", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        format: 1,
        lexiconRelease: "2020.01.01-0",
        inscriptionsRelease: null,
        count: 0,
        fields: ["id", "lemma", "pos", "class", "gloss", "attested"],
        entries: [],
      }),
    }),
  );
  await page.goto("/entry");
  await expect(page.getByRole("region", { name: "Word index unavailable" })).toContainText(
    "npm run setup",
  );
});
