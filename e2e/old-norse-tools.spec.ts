import { expect, test } from "@playwright/test";

import { selectHeaderLanguage } from "./helpers/header";

test("Runes supports Younger Futhark variants, staveless font, yf.r note, and reading note", async ({
  page,
}) => {
  await page.goto("/runes?write=non%2Fkonungr-1&pairing=non.younger-futhark.staveless");
  await expect(page.locator(".runes-big")).toHaveText("ᚴᚢᚿᚢᚴᛦ", { timeout: 20_000 });
  await expect(page.locator(".runes-big")).toHaveClass(/runes-staveless/);
  await expect(page.locator(".entry-copy-note").first()).toContainText(
    "Copied text uses standard short-twig Unicode characters.",
  );

  // Confirm bundled BabelStone Runic Staveless font loaded successfully.
  const fontLoaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(document.fonts).some(
      (f) => f.family.includes("BabelStone Runic Staveless") && f.status === "loaded",
    );
  });
  expect(fontLoaded).toBe(true);

  // Switch to long-branch and test plain-text final r note + dictionary offer.
  const variantSelect = page.getByLabel("Write runes").getByLabel("Variant");
  await variantSelect.selectOption("long-branch");
  await page.getByLabel("Text or entry ID to write in runes").fill("dagr");
  await page.getByRole("button", { name: "Write", exact: true }).click();
  await expect(page.getByLabel("Spelling note")).toContainText("final r");
  await expect(page.getByLabel("Spelling note")).toContainText("non/dagr-1");

  // Read page has the Younger Futhark reading note.
  await page.getByRole("navigation", { name: "Runes pages" }).getByRole("link", { name: "Read", exact: true }).click();
  await expect(page.getByLabel("Younger Futhark reading note")).toContainText("16 runes");

  // Alphabets page has the Rundata script note.
  await page.getByRole("navigation", { name: "Runes pages" }).getByRole("link", { name: "Alphabets", exact: true }).click();
  await expect(page.getByLabel("Selected script notes")).toContainText("Rundata");
});

test("Draft keeps one script and prompts before switching languages", async ({ page }) => {
  // Start a Proto-Germanic draft with swerdą.
  await page.goto("/entry/swerd%C4%85");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("swerdą", {
    timeout: 15_000,
  });
  await page.getByRole("button", { name: "Add to draft" }).click();
  await expect(page.getByLabel("Current draft inscription")).toBeVisible();

  // Adding an Old Norse entry triggers confirmation instead of mixing scripts.
  await page.goto("/entry/non%2Fdagr-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("dagr", {
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "Add to draft" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Start new draft" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Old Norse");

  // Confirm starts a fresh Old Norse draft containing dagr.
  await dialog.getByRole("button", { name: "Start new draft" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("link", { name: "Open draft" }).click();
  await expect(page.getByLabel("Draft script")).toHaveValue(/non\.younger-futhark\./);
  await expect(page.getByLabel("Draft words")).toContainText("dagr");
});

test("Browse shows Old Norse letters, Names shows PGmc notice with switch button, Compare supports both", async ({
  page,
}) => {
  await page.goto("/entry");
  await selectHeaderLanguage(page, "Old Norse");
  await expect(page.locator(".word-alpha-nav")).toContainText("þ", { timeout: 20_000 });
  await expect(page.locator(".word-alpha-nav")).toContainText("ǫ");
  await expect(page.locator(".word-alpha-nav")).toContainText("ø");

  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto("/name");
  const notice = page.getByRole("note", { name: "Proto-Germanic only" });
  await expect(notice).toContainText("Proto-Germanic only");
  await notice.getByRole("button", { name: "Switch to Proto-Germanic" }).click();
  await expect(page.getByLabel("Name builder form")).toBeVisible();

  await page.goto("/compare?words=gem-pro%2Fswerda-1,non%2Fsverd-1");
  await expect(page.locator(".compare-table, .compare-grid").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator("main")).toContainText("swerdą");
  await expect(page.locator("main")).toContainText("sverð");
});
