import fs from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";
const SCREENSHOTS_DIR = process.env.WURDA_SCREENSHOTS_DIR;

async function waitForPackReady(page: import("@playwright/test").Page) {
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
  await expect(page.locator("footer")).toContainText(/CC BY-SA/i);
}

async function maybeShot(page: import("@playwright/test").Page, name: string) {
  if (!SCREENSHOTS_DIR) return;
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, name), fullPage: true });
}

test("keyboard navigation shows visible focus ring", async ({ page }) => {
  await page.goto("/");
  await waitForPackReady(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const outlineStyle = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return "none";
    const style = getComputedStyle(el);
    return `${style.outlineStyle}:${style.outlineWidth}`;
  });
  expect(outlineStyle).not.toMatch(/^none:/);
});

test("walks Search, Entry, Runes, Verse, and About views", async ({ page }) => {
  await page.goto("/");
  await waitForPackReady(page);

  const searchInput = page.getByRole("searchbox");
  if (FULL_PACK) {
    await searchInput.fill("wolf");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/\?q=wolf/);
    const list = page.getByLabel("Search results");
    await expect(list).toContainText("wulfaz");
    await expect(list).toContainText(/frek[ôōǭ]/);
    await expect(list).toContainText("wargaz");
    await maybeShot(page, "search.png");

    await list.getByRole("link", { name: /wulfaz/i }).first().click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("wulfaz");
    await expect(page.getByLabel("Runic spelling")).toContainText("reconstructed");
    await expect(page.locator(".paradigm-table")).toContainText("wulfōs");
    await maybeShot(page, "entry.png");

    // Full-pack verb, adjective, and gendered determiner tables
    await page.goto("/entry/farn%C5%8Dn%C4%85");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("farnōną");
    await expect(page.locator(".paradigm-summary")).toContainText("Infinitive");
    await expect(page.locator(".paradigm-summary")).toContainText("Present participle");
    await expect(page.locator(".paradigm-summary")).toContainText("Past participle");
    await expect(page.locator(".paradigm-block-title")).toHaveText([
      "Present active",
      "Past active",
      "Present passive",
    ]);
    await expect(page.locator(".paradigm-table")).toHaveCount(3);
    await maybeShot(page, "entry-farnona.png");

    await page.goto("/entry/g%C5%8Ddaz");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("gōdaz");
    await expect(page.locator(".paradigm-summary")).toContainText("Comparative");
    await expect(page.locator(".paradigm-summary")).toContainText("batizô");
    await expect(page.locator(".paradigm-summary")).toContainText("Superlative");
    await expect(page.locator(".paradigm-summary")).toContainText("batistaz");
    await expect(page.locator(".paradigm-block-title")).toHaveText(["Strong", "Weak"]);
    await expect(page.locator(".paradigm-table")).toHaveCount(2);
    await maybeShot(page, "entry-godaz.png");

    await page.goto("/entry/sa");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("sa");
    await expect(page.locator(".paradigm-table")).toHaveCount(1);
    const saFirstRow = page.locator(".paradigm-table tbody tr").first();
    await expect(saFirstRow).toContainText("Nominative sg");
    await expect(saFirstRow).toContainText("sa");
    await expect(saFirstRow).toContainText("sō");
    await expect(saFirstRow).toContainText("þat");
    await maybeShot(page, "entry-sa.png");
  } else {
    await searchInput.fill("sword");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/\?q=sword/);
    const list = page.getByLabel("Search results");
    await expect(list).toContainText("swerdą");
    await maybeShot(page, "search.png");

    // Verify Form analysis card on an inflected form query
    await searchInput.fill("swerdą");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.getByLabel("Form analysis")).toContainText("is a form of");
    await list.getByRole("link", { name: /swerdą/i }).first().click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("swerdą");
    await expect(page.getByLabel("Runic spelling")).toContainText("reconstructed");
    await expect(page.locator(".paradigm-table")).toContainText("Nominative");
    await maybeShot(page, "entry.png");

    // Verb and adjective tables on fixture pack entries
    await page.goto("/entry/beran%C4%85");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("beraną");
    await expect(page.locator(".paradigm-block-title")).toHaveText([
      "Present active",
      "Past active",
      "Present passive",
    ]);
    await expect(page.locator(".paradigm-table")).toHaveCount(3);

    await page.goto("/entry/g%C5%8Ddaz");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("gōdaz");
    await expect(page.locator(".paradigm-block-title")).toHaveText(["Strong", "Weak"]);
    await expect(page.locator(".paradigm-table").first()).toContainText("Masculine");
    await expect(page.locator(".paradigm-table").first()).toContainText("Feminine");
    await expect(page.locator(".paradigm-table").first()).toContainText("Neuter");
  }

  // Empty search state
  await page.getByRole("link", { name: "Search", exact: true }).click();
  await page.getByRole("searchbox").fill("zzzznoentryzzz");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText(/No matching entries/i)).toBeVisible();

  // Runes view: write on /runes, read on /runes/read
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Runes", exact: true }).click();
  await page.getByLabel("Text or entry ID to write in runes").fill("hundaz");
  await page.getByRole("button", { name: "Write", exact: true }).click();
  await expect(page.locator(".runes-big")).toContainText("ᚺᚢᛞᚨᛉ");

  await page.getByRole("navigation", { name: "Runes pages" }).getByRole("link", { name: "Read", exact: true }).click();
  await page.getByLabel("Runes to read").fill("ᚺᛁᛚᛞᛁᛉ");
  await page.getByRole("button", { name: "Read", exact: true }).click();
  await expect(page.getByLabel("Read runes")).toContainText("hildiz");
  if (FULL_PACK) {
    await expect(page.locator(".reading-list").first()).toContainText(/hildiz/i);
  }
  await maybeShot(page, "runes.png");

  // Verse view
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Dictionary", exact: true }).click();
  await page.getByRole("navigation", { name: "Dictionary pages" }).getByRole("link", { name: "Verse", exact: true }).click();
  await page.getByLabel("Word for alliteration and rhyme").fill("harjaz");
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await expect(page.getByLabel("Alliterates")).toContainText(/stave h/i);
  if (FULL_PACK) {
    await expect(page.getByLabel("Rhymes")).toContainText(/full rhyme -arj-/i);
    await expect(page.getByLabel("Rhymes").locator(".verse-hit-row").first()).toBeVisible();
  }
  await maybeShot(page, "verse.png");

  if (FULL_PACK) {
    await page.getByRole("button", { name: "Half rhyme" }).click();
    await page.getByRole("button", { name: "Find", exact: true }).click();
    await expect(page.getByLabel("Rhymes")).toContainText(/half rhyme -rj-/i);
  }

  // About view + capture real-pack Chrome openMs
  await page.getByRole("link", { name: "About", exact: true }).click();
  const openMsEl = page.getByTestId("open-ms");
  await expect(openMsEl).toBeVisible();
  const openMs = await openMsEl.getAttribute("data-open-ms");
  console.log(`CHROME_OPEN_MS=${openMs} FULL_PACK=${FULL_PACK}`);
  await expect(page.getByLabel("Licence and attribution")).toContainText(/CC BY-SA/i);
  await maybeShot(page, "about.png");
});

test("supports selectable forms, Copy table TSV, Show runes, copy buttons, and phone scroll", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const targetPath = FULL_PACK ? "/entry/wulfaz" : "/entry/swerd%C4%85";
  const expectedLemma = FULL_PACK ? "wulfaz" : "swerdą";

  await page.goto(targetPath);
  await waitForPackReady(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(expectedLemma);
  await expect(page.locator(".paradigm-table tbody td button:not(.draft-add-btn)")).toHaveCount(0);

  const word = page.locator(".paradigm-table tbody td .form-word").first();
  await expect(word).toBeVisible();
  const wordText = (await word.innerText()).trim();
  const userSelect = await word.evaluate((el) => getComputedStyle(el).userSelect);
  expect(userSelect).not.toBe("none");

  const box = await word.boundingBox();
  if (!box) throw new Error("Expected bounding box for form word");
  await page.mouse.move(box.x + 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  const selected = await page.evaluate(() => window.getSelection()?.toString() ?? "");
  expect(selected).toContain(wordText);
  await page.keyboard.press("ControlOrMeta+c");
  const copiedWord = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedWord).toContain(wordText);

  const copyTableBtn = page.getByRole("button", { name: "Copy table" }).first();
  await copyTableBtn.click();
  await expect(copyTableBtn).toHaveText("Copied");
  const tsv = await page.evaluate(() => navigator.clipboard.readText());
  const tsvLines = tsv.split("\n");
  expect(tsvLines[0]).toMatch(/^Case\tSingular\tPlural$/);
  expect(tsvLines[1]).toContain("\t");
  expect(tsvLines[1]).toContain(wordText);

  await expect(page.locator(".paradigm-table .form-runes")).toHaveCount(0);
  const toggle = page.getByLabel("Show runes");
  await toggle.check();
  const firstRunes = page.locator(".paradigm-table .form-runes").first();
  await expect(firstRunes).toContainText(/[\u16A0-\u16FF]/);
  await expect(page.locator(".paradigm-runes-note")).toContainText("draft spelling rules");
  await expect(page.locator(".paradigm-runes-note")).toContainText("reconstructed");
  if (FULL_PACK) {
    await expect(page.locator(".paradigm-table .form-runes").last()).toContainText(/[\u16A0-\u16FF]/);
    await maybeShot(page, "entry-wulfaz-runes.png");
  }
  await toggle.uncheck();
  await expect(page.locator(".paradigm-table .form-runes")).toHaveCount(0);
  await expect(page.locator(".paradigm-runes-note")).toHaveCount(0);

  await page.getByRole("button", { name: "Copy headword and runes" }).click();
  const headwordCopied = await page.evaluate(() => navigator.clipboard.readText());
  expect(headwordCopied).toContain(expectedLemma);
  expect(headwordCopied).toMatch(/[\u16A0-\u16FF]/);

  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Runes", exact: true }).click();
  await page.getByRole("navigation", { name: "Runes pages" }).getByRole("link", { name: "Write", exact: true }).click();
  await page.getByLabel("Text or entry ID to write in runes").fill("hundaz");
  await page.getByRole("button", { name: "Write", exact: true }).click();
  await expect(page.locator(".runes-big")).toContainText("ᚺᚢᛞᚨᛉ");
  await page.getByRole("button", { name: "Copy runes" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("ᚺᚢᛞᚨᛉ");

  // Narrow phone viewport: tables scroll inside card, not the whole page
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(FULL_PACK ? "/entry/farn%C5%8Dn%C4%85" : "/entry/beran%C4%85");
  await expect(page.locator(".paradigm-table").first()).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
