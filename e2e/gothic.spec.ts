import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { expectHeaderLanguage, selectHeaderLanguage } from "./helpers/header";

test("Gothic downloads on demand and searches by meaning, letters, and form", async ({ page }) => {
  const packRequests: string[] = [];
  page.on("request", (req) => {
    if (/got.*(\.wpk|\.json)$/i.test(req.url())) packRequests.push(req.url());
  });
  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
  await expect(page.getByRole("region", { name: "Gothic dictionary available" })).toHaveCount(0);
  expect(packRequests).toEqual([]);

  await selectHeaderLanguage(page, "Gothic");
  await expectHeaderLanguage(page, "Gothic");
  await expect(page.getByRole("group", { name: "Insert Gothic letter into search" })).toBeVisible();
  // No inscription is linked to a Gothic word, so the filter has nothing to offer.
  await expect(page.getByText("Attested only")).toHaveCount(0);

  const results = page.getByRole("region", { name: "Search results" });
  await page.getByRole("searchbox").fill("sword");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(results).toContainText("hairus", { timeout: 15_000 });
  for (const [query, lemma] of [
    ["𐍅𐌿𐌻𐍆𐍃", "wulfs"],
    ["wulfs", "wulfs"],
    ["hwas", "ƕas"],
  ]) {
    await page.goto(`/?q=${encodeURIComponent(query)}&lang=got`);
    await expect(results).toContainText(lemma, { timeout: 15_000 });
  }

  // A link that asks for carved words still searches all of them.
  await page.goto("/?q=wulfs&lang=got&attested=1");
  await expect(results).toContainText("wulfs", { timeout: 15_000 });

  // An inflected form leads to its word.
  await page.getByRole("searchbox").fill("dagis");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const analysis = page.getByRole("region", { name: "Form analysis" });
  await expect(analysis).toContainText("dags");
});

test("a Gothic entry shows both scripts, and verses when the pack has them", async ({ page }) => {
  await page.goto("/entry/got%2Fwulfs-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("wulfs", { timeout: 20_000 });

  const panel = page.getByLabel("Gothic spelling");
  await expect(panel.locator(".entry-runes-large")).toHaveText("𐍅𐌿𐌻𐍆𐍃");
  await expect(panel.locator(".entry-runes-large")).toHaveClass(/gothic-script/);
  await expect(panel.locator(".entry-runes-large")).toHaveAttribute("lang", "got");
  const convention = panel.getByLabel("Elder Futhark convention");
  await expect(convention).toContainText("ᚹᚢᛚᚠᛊ");
  await expect(convention).toContainText("convention of Wurda");
  const gothicFontLoaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(document.fonts).some(
      (f) => f.family.includes("Noto Sans Gothic") && f.status === "loaded",
    );
  });
  expect(gothicFontLoaded).toBe(true);

  const form = page.locator(".form-cell", { hasText: "wulfōs" }).first();
  await expect(form).toBeVisible();
  if (process.env.WURDA_FULL_PACK) {
    // The published pack has no verses, and the page says nothing about them.
    await expect(page.locator(".form-verse, .verse-legend")).toHaveCount(0);
  } else {
    await expect(form).toContainText("Matthew 7:15");
    await expect(page.locator(".paradigm-block-meta").first()).toContainText("forms attested");
    await expect(page.locator(".verse-legend")).toContainText("Streitberg");
  }

  await page.getByLabel("Show letters").check();
  await expect(page.locator(".form-runes.gothic-script").first()).toContainText("𐍅𐌿𐌻𐍆");

  // The word and its Proto-Germanic ancestor link to each other.
  await page.getByLabel("Related entries").getByRole("link", { name: /\*wulfaz/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("wulfaz");
  await page.getByRole("button", { name: "Show full tree" }).click();
  await expect(page.locator(".desc-list a.gothic").first()).toHaveAttribute(
    "href",
    "/entry/got%2Fwulfs-1",
  );
});

test("names, verse, and metre say that they do not cover Gothic", async ({ page }) => {
  await page.goto("/verse");
  await selectHeaderLanguage(page, "Gothic");
  const verseNote = page.getByRole("note", { name: "Not available for Gothic" });
  await expect(verseNote).toBeVisible();
  await expect(verseNote).not.toContainText("Proto-Germanic instead");
  await expect(page.getByLabel("Word for alliteration and rhyme")).toHaveCount(0);
  await expect(verseNote.getByRole("button", { name: "Switch to Proto-Germanic" })).toBeVisible();
  await expect(verseNote.getByRole("button", { name: "Switch to Old Norse" })).toBeVisible();
  await verseNote.getByRole("button", { name: "Switch to Proto-Germanic" }).click();
  await expectHeaderLanguage(page, "Proto-Germanic");
  await expect(page.getByLabel("Word for alliteration and rhyme")).toBeVisible();

  await page.goto("/metre");
  await selectHeaderLanguage(page, "Gothic");
  const metreNote = page.getByRole("note", { name: "Not available for Gothic" });
  await expect(metreNote).toBeVisible();
  await expect(metreNote).not.toContainText("Proto-Germanic instead");
  await expect(page.getByLabel("Metre checker input")).toHaveCount(0);
  await expect(metreNote.getByRole("button", { name: "Switch to Proto-Germanic" })).toBeVisible();
  await expect(metreNote.getByRole("button", { name: "Switch to Old Norse" })).toBeVisible();
  await metreNote.getByRole("button", { name: "Switch to Old Norse" }).click();
  await expectHeaderLanguage(page, "Old Norse");
  await expect(page.getByLabel("Metre checker input")).toBeVisible();

  await page.goto("/name");
  await selectHeaderLanguage(page, "Gothic");
  const nameNote = page.getByRole("note", { name: "Proto-Germanic only" });
  await expect(nameNote).toBeVisible();
  await expect(nameNote).toContainText("Gothic name building is not included.");
  await expect(page.getByLabel("Name builder form")).toHaveCount(0);
  await expect(nameNote.getByRole("button", { name: "Switch to Proto-Germanic" })).toBeVisible();
});

test("switching between all three languages works across Dictionary and Runes, reload, Back, scroll to last Gothic word, and 390px header", async ({
  page,
}) => {
  const optionalPackRequests: string[] = [];
  page.on("request", (req) => {
    if (/(non|got).*(\.wpk)$/i.test(req.url())) optionalPackRequests.push(req.url());
  });

  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
  await expectHeaderLanguage(page, "Proto-Germanic");
  expect(optionalPackRequests).toEqual([]);

  // Opening a Gothic URL sets the dropdown to Gothic, and Back restores Proto-Germanic.
  await page.goto("/?lang=got");
  await expectHeaderLanguage(page, "Gothic");
  await page.goBack();
  await expectHeaderLanguage(page, "Proto-Germanic");

  await page.goto("/entry/got%2Fwulfs-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("wulfs", { timeout: 20_000 });
  await expectHeaderLanguage(page, "Gothic");

  // Switch across all three languages on Dictionary and Runes pages.
  for (const path of ["/", "/entry", "/name", "/verse", "/metre", "/runes", "/runes/read", "/runes/alphabets"]) {
    await page.goto(path);
    for (const lang of ["Proto-Germanic", "Old Norse", "Gothic"] as const) {
      await selectHeaderLanguage(page, lang);
      await expectHeaderLanguage(page, lang);
    }
  }

  // Reload keeps Gothic selected.
  await page.reload();
  await expectHeaderLanguage(page, "Gothic");

  // All words with Gothic fills the viewport and scrolls to the last word.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/entry");
  await selectHeaderLanguage(page, "Gothic");
  const list = page.locator(".word-virtual-list");
  await expect(list).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".word-browse-title")).toContainText(/^All \d[\d,]* words$/, {
    timeout: 20_000,
  });
  const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(pageHeight).toBe(900);
  await list.focus();
  await list.press("End");
  await expect(list.locator(".word-row").last()).toBeVisible();
  await expect
    .poll(() => list.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 4))
    .toBe(true);

  // Header fits at 390px with no sideways scroll across all three languages.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  for (const lang of ["Proto-Germanic", "Old Norse", "Gothic"] as const) {
    await selectHeaderLanguage(page, lang);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  }
});

test("the Runes page writes and reads Gothic, and a draft uses its letters", async ({ page }) => {
  await page.goto("/runes?write=got%2Fwulfs-1&pairing=got.gothic");
  const write = page.getByRole("region", { name: "Write Gothic" });
  await expect(write.locator(".runes-big")).toHaveText("𐍅𐌿𐌻𐍆𐍃", { timeout: 20_000 });
  await expect(write.locator(".runes-big")).toHaveClass(/gothic-script/);

  await page
    .getByRole("navigation", { name: "Runes pages" })
    .getByRole("link", { name: "Read", exact: true })
    .click();
  const read = page.getByRole("region", { name: "Read Gothic" });
  const readInput = read.getByLabel("Gothic letters to read");
  await expect(readInput).toHaveAttribute("placeholder", "Type or click letters below…");
  await readInput.fill("𐍅𐌿𐌻𐍆𐍃");
  await read.getByRole("button", { name: "Read", exact: true }).click();
  await expect(read).toContainText("wulfs");

  await page
    .getByRole("navigation", { name: "Runes pages" })
    .getByRole("link", { name: "Alphabets", exact: true })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gothic alphabet");
  await expect(page.getByRole("region", { name: "Gothic alphabet table" })).toContainText("27 letters");
  await page.getByLabel("Gothic script").selectOption("got.elder-futhark");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Runic alphabets");
  await expect(page.getByLabel("Selected script notes")).toContainText("convention of Wurda");
  await page
    .getByRole("navigation", { name: "Runes pages" })
    .getByRole("link", { name: "Write", exact: true })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Write runes");
  await expect(page.getByRole("note", { name: "Gothic Elder Futhark note" })).toContainText(
    "convention of Wurda",
  );
  await page
    .getByRole("navigation", { name: "Runes pages" })
    .getByRole("link", { name: "Read", exact: true })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Read runes");
  await expect(page.getByRole("note", { name: "Gothic Elder Futhark note" })).toContainText(
    "convention of Wurda",
  );

  await page.goto("/entry/got%2Fdags-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("dags", { timeout: 20_000 });
  await page.getByRole("button", { name: "Add to draft" }).click();
  await page.goto("/draft");
  await expect(page.getByLabel("Draft letters")).toContainText("𐌳𐌰𐌲𐍃", { timeout: 20_000 });
  await expect(page.getByText("4 letters (without separators)")).toBeVisible();
  await expect(page.getByRole("button", { name: "Check metre" })).toHaveCount(0);
});

for (const width of [390, 1440]) {
  test(`the Gothic word list and entry are accessible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/entry/got%2Fgiban-1");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("giban", {
      timeout: 20_000,
    });
    await expect(page.locator(".paradigm-table").first()).toBeVisible();
    for (const target of ["entry", "list"]) {
      if (target === "list") {
        await page.goto("/entry");
        await selectHeaderLanguage(page, "Gothic");
        // The full list draws only the rows near the screen, so go to the letter first.
        await page
          .getByRole("navigation", { name: "Jump to letter" })
          .getByRole("button", { name: /^(letter )?ƕ/i })
          .click({ timeout: 20_000 });
        await expect(page.locator("#word-letter-hwair")).toBeVisible();
        if (width <= 600) {
          await page.getByRole("button", { name: /^Filters/ }).click();
        }
        const filter = page.getByRole("searchbox", { name: "Filter this word list" });
        await filter.fill("𐍅𐌿𐌻𐍆𐍃");
        await expect(page.locator(".word-list-card")).toContainText("wulfs");
        await filter.fill("");
      }
      const axe = await new AxeBuilder({ page })
        .include("main")
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();
      expect(axe.violations).toEqual([]);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
    }
  });
}
