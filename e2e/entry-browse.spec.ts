import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

const PRIORITY_JUMP_ORDER = ["s", "e", "o", "b", "h", "j", "-", "a", "f"];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildMixedLetterOrder(allLetters: string[]): string[] {
  const present = new Set(allLetters);
  const out: string[] = [];
  const used = new Set<string>();
  for (const letter of PRIORITY_JUMP_ORDER) {
    if (present.has(letter) && !used.has(letter)) {
      out.push(letter);
      used.add(letter);
    }
  }
  const rest = allLetters.filter((l) => !used.has(l));
  let lo = 0;
  let hi = rest.length - 1;
  let takeHigh = true;
  while (lo <= hi) {
    if (takeHigh) {
      out.push(rest[hi]);
      hi -= 1;
    } else {
      out.push(rest[lo]);
      lo += 1;
    }
    takeHigh = !takeHigh;
  }
  return out;
}

function letterButton(page: Page, letter: string) {
  return page
    .getByRole("navigation", { name: "Jump to letter" })
    .locator(".word-alpha-btn", {
      has: page.locator(".word-alpha-char", {
        hasText: new RegExp(`^${escapeRegExp(letter)}$`),
      }),
    });
}

async function waitForBrowseReady(page: Page) {
  await expect(page.locator(".word-list-attribution .compact-source-line")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator(".word-browse-title")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Jump to letter" })).toBeVisible();
}

interface LandingMetrics {
  ok: boolean;
  reason: string;
  currentLetter: string | null;
  stripBottom: number;
  sectionTop: number;
  headingBottom: number;
  firstRowTop: number;
  firstVisibleLemma: string | null;
  expectedFirstLemma: string | null;
  scrollY: number;
  maxScrollY: number;
  atBottom: boolean;
}

async function readLandingMetrics(page: Page, letter: string): Promise<LandingMetrics> {
  return page.evaluate((targetLetter) => {
    const container = document.querySelector(".word-virtual-list") as HTMLElement | null;
    const containerRect = container ? container.getBoundingClientRect() : null;
    const stripBottom = containerRect ? containerRect.top : 0;
    const section = document.querySelector(`.word-letter-section[data-letter="${targetLetter}"]`);
    const navCurrent =
      document
        .querySelector(".word-alpha-btn[aria-current='location'] .word-alpha-char")
        ?.textContent?.trim() ?? null;
    const maxScrollY = container ? Math.max(0, container.scrollHeight - container.clientHeight) : 0;
    const scrollY = container ? container.scrollTop : 0;
    const atBottom = scrollY >= maxScrollY - 2;

    if (!section) {
      return {
        ok: false,
        reason: `missing section for ${targetLetter}`,
        currentLetter: navCurrent,
        stripBottom,
        sectionTop: NaN,
        headingBottom: NaN,
        firstRowTop: NaN,
        firstVisibleLemma: null,
        expectedFirstLemma: null,
        scrollY,
        maxScrollY,
        atBottom,
      };
    }

    const heading = section.querySelector("h2");
    const firstRow = section.querySelector(".word-row");
    if (!heading || !firstRow) {
      return {
        ok: false,
        reason: `missing heading or first row for ${targetLetter}`,
        currentLetter: navCurrent,
        stripBottom,
        sectionTop: section.getBoundingClientRect().top,
        headingBottom: NaN,
        firstRowTop: NaN,
        firstVisibleLemma: null,
        expectedFirstLemma: null,
        scrollY,
        maxScrollY,
        atBottom,
      };
    }

    const sectionTop = section.getBoundingClientRect().top;
    const headingBottom = heading.getBoundingClientRect().bottom;
    const firstRowRect = firstRow.getBoundingClientRect();
    const expectedFirstLemma = firstRow.querySelector(".word-row-lemma")?.textContent?.trim() ?? null;

    // Find the first word row in the entire document visible below the sticky heading.
    let firstVisibleRow: Element | null = null;
    for (const row of document.querySelectorAll(".word-row")) {
      if (row.getBoundingClientRect().bottom > headingBottom + 1) {
        firstVisibleRow = row;
        break;
      }
    }
    const firstVisibleLemma =
      firstVisibleRow?.querySelector(".word-row-lemma")?.textContent?.trim() ?? null;

    if (navCurrent !== targetLetter) {
      return {
        ok: false,
        reason: `current letter is "${navCurrent}", expected "${targetLetter}"`,
        currentLetter: navCurrent,
        stripBottom,
        sectionTop,
        headingBottom,
        firstRowTop: firstRowRect.top,
        firstVisibleLemma,
        expectedFirstLemma,
        scrollY,
        maxScrollY,
        atBottom,
      };
    }

    if (atBottom) {
      const viewBottom = containerRect ? containerRect.bottom : window.innerHeight;
      const sectionVisible = sectionTop >= stripBottom - 4 && sectionTop < viewBottom;
      const firstRowUnderHeading =
        firstRowRect.top >= headingBottom - 2 &&
        firstRowRect.top <= headingBottom + 8 &&
        firstRowRect.top < viewBottom;
      if (!sectionVisible || !firstRowUnderHeading) {
        return {
          ok: false,
          reason: `short tail section "${targetLetter}" not cleanly visible at bottom`,
          currentLetter: navCurrent,
          stripBottom,
          sectionTop,
          headingBottom,
          firstRowTop: firstRowRect.top,
          firstVisibleLemma,
          expectedFirstLemma,
          scrollY,
          maxScrollY,
          atBottom,
        };
      }
      return {
        ok: true,
        reason: "ok (atBottom)",
        currentLetter: navCurrent,
        stripBottom,
        sectionTop,
        headingBottom,
        firstRowTop: firstRowRect.top,
        firstVisibleLemma,
        expectedFirstLemma,
        scrollY,
        maxScrollY,
        atBottom,
      };
    }

    const sectionAligned = sectionTop >= stripBottom - 4 && sectionTop <= stripBottom + 4;
    const isFirstRow =
      firstVisibleRow === firstRow &&
      firstRowRect.top >= headingBottom - 2 &&
      firstRowRect.top <= headingBottom + 8;

    const ok = sectionAligned && isFirstRow;
    const reason = ok
      ? "ok"
      : !sectionAligned
        ? `sectionTop ${sectionTop.toFixed(1)} != stripBottom ${stripBottom.toFixed(1)}`
        : `firstVisible "${firstVisibleLemma}" != "${expectedFirstLemma}" (rowTop ${firstRowRect.top.toFixed(1)}, headingBottom ${headingBottom.toFixed(1)})`;

    return {
      ok,
      reason,
      currentLetter: navCurrent,
      stripBottom,
      sectionTop,
      headingBottom,
      firstRowTop: firstRowRect.top,
      firstVisibleLemma,
      expectedFirstLemma,
      scrollY,
      maxScrollY,
      atBottom,
    };
  }, letter);
}

async function assertLandedOnLetter(page: Page, letter: string) {
  let last: LandingMetrics | null = null;
  try {
    await expect
      .poll(
        async () => {
          const m = await readLandingMetrics(page, letter);
          last = m;
          return m.ok;
        },
        {
          timeout: 4000,
          intervals: [100, 150, 200, 250],
        },
      )
      .toBe(true);
  } catch {
    throw new Error(`Failed to land on letter "${letter}": ${JSON.stringify(last)}`);
  }

  // Confirm position stays stable after settling.
  await page.waitForTimeout(250);
  const settled = await readLandingMetrics(page, letter);
  expect(
    settled.ok,
    `Position drifted after settling on letter "${letter}": ${JSON.stringify(settled)}`,
  ).toBe(true);
}

async function runAllLettersJumpCheck(page: Page, expectedCount: number) {
  const nav = page.getByRole("navigation", { name: "Jump to letter" });
  const allLetters = await nav.locator(".word-alpha-char").allTextContents();
  expect(allLetters).toHaveLength(expectedCount);

  const order = buildMixedLetterOrder(allLetters);
  expect(order).toHaveLength(expectedCount);

  for (const letter of order) {
    const btn = letterButton(page, letter);
    await btn.click();
    await expect(btn).toHaveAttribute("aria-current", "location");
    await assertLandedOnLetter(page, letter);
  }
}

async function buildGeneratedIndexBody(page: Page): Promise<string> {
  const metaResp = await page.request.get("/packs/pack-meta.json");
  expect(metaResp.ok()).toBe(true);
  const meta = (await metaResp.json()) as { wordIndex?: string };
  const resp = await page.request.get(`/packs/${meta.wordIndex ?? "word-index.json"}`);
  expect(resp.ok()).toBe(true);
  const real = (await resp.json()) as {
    lexiconRelease: string | null;
    inscriptionsRelease: string | null;
  };
  const letters = [
    "a",
    "b",
    "d",
    "e",
    "f",
    "g",
    "h",
    "i",
    "j",
    "k",
    "l",
    "m",
    "n",
    "o",
    "p",
    "r",
    "s",
    "t",
    "þ",
    "u",
    "w",
    "-",
  ];
  const entries: Array<[string, string, string, string | null, string, boolean]> = [];
  for (let li = 0; li < letters.length; li += 1) {
    const letter = letters[li];
    // Keep the final suffix section short so atBottom handling is exercised.
    const count = letter === "-" ? 4 : 210 + (li % 3) * 40;
    for (let i = 0; i < count; i += 1) {
      const lemma =
        letter === "-"
          ? `-s${String(i).padStart(3, "0")}az`
          : `${letter}w${String(i).padStart(3, "0")}az`;
      const longGloss =
        i % 3 === 0
          ? `gloss ${i} with extended explanatory description that wraps across multiple lines to force real height drift from estimated row height`
          : `gloss ${i}`;
      entries.push([
        `gem-pro/${letter === "-" ? "suf" : letter}-${i}`,
        lemma,
        i % 4 === 0 ? "verb" : "noun",
        i % 4 === 0 ? "verb.wk.1" : "a-stem",
        longGloss,
        i % 17 === 0,
      ]);
    }
  }
  return JSON.stringify({
    format: 1,
    lexiconRelease: real.lexiconRelease,
    inscriptionsRelease: real.inscriptionsRelease,
    count: entries.length,
    fields: ["id", "lemma", "pos", "class", "gloss", "attested"],
    entries,
  });
}

async function assertInputCancelsJump(page: Page) {
  // Jump to 'a' first so 'w' is far down the page.
  await letterButton(page, "a").click();
  await assertLandedOnLetter(page, "a");

  // Trigger smooth jump to 'w', then interrupt with wheel and check it does not snap to 'w'.
  const listBox = await page.locator(".word-virtual-list").boundingBox();
  await letterButton(page, "w").click();
  await page.mouse.move(
    (listBox?.x ?? 200) + Math.min(200, (listBox?.width ?? 400) / 2),
    (listBox?.y ?? 200) + Math.min(200, (listBox?.height ?? 400) / 2),
  );
  await page.waitForTimeout(40);
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(80);
  const wheelUserY = await page.evaluate(
    () => (document.querySelector(".word-virtual-list") as HTMLElement)?.scrollTop ?? 0,
  );
  const wSectionTop = await page.evaluate(() => {
    const el = document.querySelector('.word-letter-section[data-letter="w"]');
    return el ? el.getBoundingClientRect().top : Infinity;
  });
  // Sanity: we should still be far from 'w' right after cancelling.
  expect(wSectionTop).toBeGreaterThan(200);
  await page.waitForTimeout(900);
  const wheelAfterY = await page.evaluate(
    () => (document.querySelector(".word-virtual-list") as HTMLElement)?.scrollTop ?? 0,
  );
  expect(Math.abs(wheelAfterY - wheelUserY)).toBeLessThanOrEqual(40);

  // Trigger smooth jump to 'w' from 'a', then interrupt with touchstart.
  await letterButton(page, "a").click();
  await assertLandedOnLetter(page, "a");
  await letterButton(page, "w").click();
  await page.waitForTimeout(40);
  await page.evaluate(() => {
    const c = document.querySelector(".word-virtual-list") as HTMLElement;
    c.dispatchEvent(new Event("touchstart", { bubbles: true }));
    c.scrollTo({ top: 900, behavior: "instant" });
  });
  await page.waitForTimeout(100);
  const touchUserY = await page.evaluate(
    () => (document.querySelector(".word-virtual-list") as HTMLElement)?.scrollTop ?? 0,
  );
  const touchWTop = await page.evaluate(() => {
    const el = document.querySelector('.word-letter-section[data-letter="w"]');
    return el ? el.getBoundingClientRect().top : Infinity;
  });
  expect(touchWTop).toBeGreaterThan(200);
  await page.waitForTimeout(900);
  const touchAfterY = await page.evaluate(
    () => (document.querySelector(".word-virtual-list") as HTMLElement)?.scrollTop ?? 0,
  );
  expect(Math.abs(touchAfterY - touchUserY)).toBeLessThanOrEqual(40);

  // Trigger smooth jump to 'w' from 'a', then interrupt with keydown.
  await letterButton(page, "a").click();
  await assertLandedOnLetter(page, "a");
  await letterButton(page, "w").click();
  await page.waitForTimeout(40);
  await page.evaluate(() => {
    const c = document.querySelector(".word-virtual-list") as HTMLElement;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    c.scrollTo({ top: 650, behavior: "instant" });
  });
  await page.waitForTimeout(100);
  const keyUserY = await page.evaluate(
    () => (document.querySelector(".word-virtual-list") as HTMLElement)?.scrollTop ?? 0,
  );
  const keyWTop = await page.evaluate(() => {
    const el = document.querySelector('.word-letter-section[data-letter="w"]');
    return el ? el.getBoundingClientRect().top : Infinity;
  });
  expect(keyWTop).toBeGreaterThan(200);
  await page.waitForTimeout(900);
  const keyAfterY = await page.evaluate(
    () => (document.querySelector(".word-virtual-list") as HTMLElement)?.scrollTop ?? 0,
  );
  expect(Math.abs(keyAfterY - keyUserY)).toBeLessThanOrEqual(40);

  // Second click during the first jump wins.
  await letterButton(page, "w").click();
  await page.waitForTimeout(30);
  await letterButton(page, "b").click();
  await assertLandedOnLetter(page, "b");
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
  // Wait for smooth scroll and content-visibility settle check to finish.
  await assertLandedOnLetter(page, targetLetter);
  const headingTop = await targetHeading.evaluate((el) => el.getBoundingClientRect().top);
  const containerTop = await page
    .locator(".word-virtual-list")
    .evaluate((el) => el.getBoundingClientRect().top);
  expect(headingTop).toBeGreaterThanOrEqual(containerTop - 4);
  expect(headingTop).toBeLessThanOrEqual(containerTop + 48);

  // Window itself must not scroll on All words.
  const winHeightDiff = await page.evaluate(
    () => document.documentElement.scrollHeight - window.innerHeight,
  );
  expect(winHeightDiff).toBeLessThanOrEqual(1);

  // Scroll to bottom inside the list: last non-empty letter must become current.
  await page.evaluate(() => {
    const c = document.querySelector(".word-virtual-list") as HTMLElement;
    c.scrollTo({ top: c.scrollHeight, behavior: "instant" });
  });
  await page.waitForTimeout(250);
  const lastLetter = await page.evaluate(() => {
    const sections = document.querySelectorAll(".word-letter-section");
    return sections[sections.length - 1]?.getAttribute("data-letter") ?? "";
  });
  const lastBtn = nav.locator(".word-alpha-btn[aria-current='location'] .word-alpha-char");
  await expect(lastBtn).toHaveText(lastLetter);

  // Scroll back to top inside the list: current letter changes back to first letter.
  await page.evaluate(() => {
    const c = document.querySelector(".word-virtual-list") as HTMLElement;
    c.scrollTo({ top: 0, behavior: "instant" });
  });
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
  await expect(page).toHaveURL(/\/entry\/?\?.*kind=noun/);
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
  await page.route("**/packs/word-index*.json", (route) =>
    route.fulfill({ status: 404, body: "Not found" }),
  );
  await page.goto("/entry");
  await expect(page.getByRole("region", { name: "Word index unavailable" })).toContainText(
    /try again/i,
  );
  await expect(page.getByRole("region", { name: "Word index unavailable" })).not.toContainText(
    /npm run/i,
  );
  await expect(
    page.getByRole("region", { name: "Word index unavailable" }).getByRole("button", { name: "Try again" }),
  ).toBeVisible();
  const lookupTarget = FULL_PACK ? "wulfaz" : "swerdą";
  await page.getByLabel("Entry ID or lemma").fill(lookupTarget);
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(lookupTarget);

  await page.unroute("**/packs/word-index*.json");
  await page.route("**/packs/word-index*.json", (route) =>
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
    /try again/i,
  );
  await expect(page.getByRole("region", { name: "Word index unavailable" })).not.toContainText(
    /npm run/i,
  );
  await expect(
    page.getByRole("region", { name: "Word index unavailable" }).getByRole("button", { name: "Try again" }),
  ).toBeVisible();
});

for (const cfg of [
  { width: 1280, height: 900, reducedMotion: "no-preference" as const, label: "1280px normal motion" },
  { width: 390, height: 844, reducedMotion: "no-preference" as const, label: "390px normal motion" },
  { width: 1280, height: 900, reducedMotion: "reduce" as const, label: "1280px reduced motion" },
  { width: 390, height: 844, reducedMotion: "reduce" as const, label: "390px reduced motion" },
]) {
  test(`Full pack: all 22 letters land at section start (${cfg.label})`, async ({ page }) => {
    test.skip(!FULL_PACK, "Full pack letter jump matrix runs only with WURDA_FULL_PACK=1");
    test.setTimeout(120_000);
    await page.setViewportSize({ width: cfg.width, height: cfg.height });
    await page.emulateMedia({ reducedMotion: cfg.reducedMotion });
    await page.goto("/entry");
    await waitForBrowseReady(page);
    await runAllLettersJumpCheck(page, 22);
  });
}

test("Full pack: direct ?letter= link, Back from entry, cancel on input, and second click wins", async ({
  page,
}) => {
  test.skip(!FULL_PACK, "Full pack letter jump test runs only with WURDA_FULL_PACK=1");
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.goto("/entry?letter=s");
  await waitForBrowseReady(page);
  await assertLandedOnLetter(page, "s");

  await page.goto("/entry?letter=b");
  await waitForBrowseReady(page);
  await assertLandedOnLetter(page, "b");

  // Jump to 's', open its first entry, then navigate Back.
  await letterButton(page, "s").click();
  await assertLandedOnLetter(page, "s");
  const firstSRow = page.locator('.word-letter-section[data-letter="s"] .word-row-lemma').first();
  const sLemma = (await firstSRow.innerText()).replace(/^\*/, "");
  await firstSRow.click();
  await expect(page).toHaveURL(/\/entry\/.+/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(sLemma);

  await page.goBack();
  await waitForBrowseReady(page);
  await expect(page).toHaveURL(/\/entry\/?\?letter=s/);
  await assertLandedOnLetter(page, "s");

  // User input cancels pending jump correction and second click wins.
  await assertInputCancelsJump(page);
});

for (const cfg of [
  { width: 1280, height: 900, reducedMotion: "no-preference" as const, label: "1280px normal motion" },
  { width: 1280, height: 900, reducedMotion: "reduce" as const, label: "1280px reduced motion" },
  { width: 390, height: 844, reducedMotion: "no-preference" as const, label: "390px normal motion" },
]) {
  test(`Generated rows: all 22 letters land at section start (${cfg.label})`, async ({ page }) => {
    test.setTimeout(120_000);
    const body = await buildGeneratedIndexBody(page);
    await page.route("**/packs/word-index*.json", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body,
      }),
    );
    await page.setViewportSize({ width: cfg.width, height: cfg.height });
    await page.emulateMedia({ reducedMotion: cfg.reducedMotion });
    await page.goto("/entry");
    await waitForBrowseReady(page);
    await runAllLettersJumpCheck(page, 22);
    if (cfg.width === 1280 && cfg.reducedMotion === "no-preference") {
      const domCount = await page.evaluate(() => document.querySelectorAll("*").length);
      expect(domCount).toBeLessThan(5000);
      await assertInputCancelsJump(page);
    }
  });
}

test("Entry browse shows loading skeleton and progress while word index downloads", async ({
  page,
}) => {
  const gate: { release: (() => void) | null } = { release: null };
  const held = new Promise<void>((resolve) => {
    gate.release = resolve;
  });
  await page.route("**/packs/word-index*.json", async (route) => {
    await held;
    await route.continue();
  });

  await page.goto("/entry");
  await expect(page.locator(".word-skeleton")).toBeVisible({ timeout: 5_000 });
  const loadingStatus = page.locator('.word-browse-page [role="status"]');
  await expect(loadingStatus).toContainText(/loading|downloading/i);

  gate.release?.();
  await waitForBrowseReady(page);
  await expect(page.locator(".word-skeleton")).toHaveCount(0);
});

test("Entry browse filter box filters lemmas and glosses, updates URL, and clears cleanly", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/entry");
  await waitForBrowseReady(page);

  const filterBox = page.getByLabel("Filter this word list");
  await expect(filterBox).toBeVisible();

  const target = FULL_PACK ? "wulfaz" : "swerda";
  const expectedMatch = FULL_PACK ? "wulfaz" : "swerdą";
  await filterBox.fill(target);
  await expect(page).toHaveURL(new RegExp(`filter=${target}`));
  await expect(page.locator(".word-filter-bar")).toContainText(/matching/i);
  await expect(page.locator(".word-row-lemma").first()).toContainText(expectedMatch);

  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(filterBox).toHaveValue("");
  await expect(page.locator(".word-filter-bar")).toHaveCount(0);

  // Also test keyboard and axe on 390px and 1440px in light and dark themes
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const vp of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
      const axe = await new AxeBuilder({ page })
        .include("main")
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      expect(axe.violations).toEqual([]);
    }
  }
});

test("Entry browse restores scroll position when going Back from a word far down the generated list", async ({
  page,
}) => {
  const body = await buildGeneratedIndexBody(page);
  await page.route("**/packs/word-index*.json", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body,
    }),
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/entry");
  await waitForBrowseReady(page);

  await letterButton(page, "r").click();
  await assertLandedOnLetter(page, "r");
  const scrollBeforeOpen = await page.evaluate(
    () => (document.querySelector(".word-virtual-list") as HTMLElement)?.scrollTop ?? 0,
  );
  expect(scrollBeforeOpen).toBeGreaterThan(5000);

  const row = page.locator('.word-letter-section[data-letter="r"] .word-row-lemma').first();
  await row.click();
  await expect(page).toHaveURL(/\/entry\/.+/);

  await page.goBack();
  await waitForBrowseReady(page);
  await expect
    .poll(
      async () =>
        page.evaluate(
          () => (document.querySelector(".word-virtual-list") as HTMLElement)?.scrollTop ?? 0,
        ),
      { timeout: 5_000 },
    )
    .toBeGreaterThan(scrollBeforeOpen - 120);
  const scrollAfterBack = await page.evaluate(
    () => (document.querySelector(".word-virtual-list") as HTMLElement)?.scrollTop ?? 0,
  );
  expect(Math.abs(scrollAfterBack - scrollBeforeOpen)).toBeLessThanOrEqual(120);
});
