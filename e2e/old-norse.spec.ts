import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

test.describe("Old Norse full-pack checks", () => {
  test.skip(!FULL_PACK, "Set WURDA_FULL_PACK=1 with both full packs staged.");

  for (const scheme of ["light", "dark"] as const) {
    for (const vp of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      test(`search, cross-links, tables, variants, and axe at ${vp.width}px (${scheme})`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize(vp);

        // First visit defaults to Proto-Germanic with three options and no duplicate dropdown.
        await page.goto("/?q=wolf");
        const langBar = page.getByRole("region", { name: "Search in" });
        await expect(langBar.getByRole("radio")).toHaveCount(4);
        await expect(langBar.getByRole("radio", { name: "Both" })).toHaveCount(0);
        await expect(page.getByRole("search").getByLabel("Language")).toHaveCount(0);
        const results = page.getByLabel("Search results");
        await expect(results).toContainText("wulfaz", { timeout: 20_000 });

        await page.goto("/?q=sword");
        await expect(results).toContainText("swerdą");

        // Switch to Old Norse and measure load-to-first-result time.
        const t0 = Date.now();
        await langBar.getByRole("radio", { name: /Old Norse/i }).click();
        await expect(results).toContainText("sverð", { timeout: 30_000 });
        const nonLoadMs = Date.now() - t0;
        console.log(`OLD_NORSE_FIRST_RESULT_MS=${nonLoadMs} (${vp.width}px ${scheme})`);

        // Search wolf in Old Norse, then switch back to Proto-Germanic.
        await page.getByRole("searchbox").fill("wolf");
        await page.getByRole("button", { name: "Search", exact: true }).click();
        await expect(results).toContainText("ulfr");

        await langBar.getByRole("radio", { name: /Proto-Germanic|PGmc/i }).click();
        await expect(results).toContainText("wulfaz");

        // Bidirectional navigation: ulfr -> *wulfaz -> ulfr (via cross-links and family tree).
        await page.goto("/entry/non%2Fulfr-1");
        await expect(page.getByRole("heading", { level: 1 })).toContainText("ulfr", {
          timeout: 20_000,
        });
        await expect(page.getByLabel("Related entries")).toContainText("*wulfaz");
        await page.getByLabel("Related entries").getByRole("link", { name: /\*wulfaz/ }).click();
        await expect(page.getByRole("heading", { level: 1 })).toContainText("wulfaz");
        await expect(page.getByLabel("Related entries")).toContainText("ulfr");

        // Family tree descendant link for Old Norse ulfr inside *wulfaz.
        const treeLink = page.locator(".desc-list a", { hasText: "ulfr" }).first();
        await expect(treeLink).toHaveAttribute("href", "/entry/non%2Fulfr-1");
        await treeLink.click();
        await expect(page.getByRole("heading", { level: 1 })).toContainText("ulfr");

        // Axe check on the page content (wcag2a + wcag2aa).
        // Scoped to `main` because the pre-existing TabStrip places close/new buttons inside role="tablist".
        const entryAxe = await new AxeBuilder({ page })
          .include("main")
          .withTags(["wcag2a", "wcag2aa"])
          .analyze();
        expect(entryAxe.violations).toEqual([]);

        // Verify zero horizontal page overflow.
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(overflow).toBe(false);
      });
    }
  }

  test("tables, Zoëga truncation, konungr variants, staveless font, draft prompt, and offline", async ({
    page,
    context,
  }) => {
    // Direct deep link to non/ulfr-1.
    await page.goto("/entry/non%2Fulfr-1");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("ulfr", {
      timeout: 20_000,
    });
    await expect(page.getByLabel("Zoëga (1910)")).toContainText("wolf");

    // dagr: definite table + long Zoëga gloss with Show all toggle.
    await page.goto("/entry/non%2Fdagr-1");
    await expect(page.locator(".paradigm-table--definite")).toContainText("dagrinn");
    const zoega = page.getByLabel("Zoëga (1910)");
    await expect(zoega).toBeVisible();
    const showAllBtn = zoega.getByRole("button", { name: "Show all" }).first();
    await expect(showAllBtn).toBeVisible();
    await showAllBtn.click();
    await expect(zoega.getByRole("button", { name: "Show less" }).first()).toBeVisible();

    // kona, bera (-sk), kaldr, stubbr (no table).
    await page.goto("/entry/non%2Fkona-1");
    await expect(page.locator(".paradigm-table--definite")).toContainText("konan");

    await page.goto("/entry/non%2Fbera-2");
    const mid = page.locator(".paradigm-mid-details");
    await mid.locator("summary").click();
    await expect(mid).toContainText("berask");

    await page.goto("/entry/non%2Fkaldr-1");
    await expect(page.locator(".paradigm-block-title")).toHaveText(["Strong", "Weak"]);

    await page.goto("/entry/non%2Fstubbr-1");
    await expect(page.locator(".paradigm-no-table")).toContainText("No inflection table:");
    await expect(page.locator(".paradigm-table")).toHaveCount(0);

    // konungr in all three Younger Futhark variants with bundled staveless font.
    await page.goto("/entry/non%2Fkonungr-1");
    const panel = page.getByLabel("Runic spelling");
    await expect(panel.locator(".entry-runes-large")).toHaveText("ᚴᚢᚾᚢᚴᛦ");
    await panel.getByRole("radio", { name: "Short-twig" }).click();
    await expect(panel.locator(".entry-runes-large")).toHaveText("ᚴᚢᚿᚢᚴᛧ");
    await panel.getByRole("radio", { name: "Staveless" }).click();
    await expect(panel.locator(".entry-runes-large")).toHaveText("ᚴᚢᚿᚢᚴᛦ");
    await expect(panel.locator(".entry-runes-large")).toHaveClass(/runes-staveless/);
    const loadedStaveless = await page.evaluate(async () => {
      await document.fonts.ready;
      return Array.from(document.fonts).some(
        (f) => f.family.includes("BabelStone Runic Staveless") && f.status === "loaded",
      );
    });
    expect(loadedStaveless).toBe(true);

    // Draft cross-language confirmation prompt.
    await page.getByRole("button", { name: "Add to draft" }).click();
    await page.goto("/entry/gem-pro%2Fwulfaz-1");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("wulfaz");
    await page.getByRole("button", { name: "Add to draft" }).click();
    const dlg = page.getByRole("alertdialog", { name: "Start new draft" });
    await expect(dlg).toBeVisible();
    await dlg.getByRole("button", { name: "Cancel" }).click();

    // Offline navigation and pack cache verification after first visit.
    const cachedKeys = await page.evaluate(async () => {
      const cache = await caches.open("wurda-packs-v1");
      const reqs = await cache.keys();
      return reqs.map((r) => new URL(r.url).pathname);
    });
    expect(cachedKeys.some((k) => k.includes("non") && k.endsWith(".wpk"))).toBe(true);

    await context.setOffline(true);
    try {
      await page.getByRole("link", { name: "Search", exact: true }).click();
      const langBar = page.getByRole("region", { name: "Search in" });
      await langBar.getByRole("radio", { name: /Old Norse/i }).click();
      await page.getByRole("searchbox").fill("wolf");
      await page.getByRole("button", { name: "Search", exact: true }).click();
      await expect(page.getByLabel("Search results")).toContainText("ulfr");
      await langBar.getByRole("radio", { name: /Proto-Germanic|PGmc/i }).click();
      await expect(page.getByLabel("Search results")).toContainText("wulfaz");
      await page.getByRole("link", { name: "Runes", exact: true }).click();
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Runes");
    } finally {
      await context.setOffline(false);
    }
  });

  test("runic spellings surface on steinn, search finds steinn, old ID redirects, and Entry groups Runes and signs", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    // 1. Searching for ᛋᛏᛅᛁᚾ in Old Norse finds steinn.
    await page.goto("/?lang=non&q=%E1%9B%8B%E1%9B%8F%E1%9B%85%E1%9B%81%E1%9A%BE");
    const results = page.getByLabel("Search results");
    await expect(results).toContainText("steinn", { timeout: 30_000 });

    // 2. steinn entry shows Runic spellings in Wiktionary with links.
    await page.goto("/entry/non%2Fsteinn-1");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("steinn", {
      timeout: 20_000,
    });
    const runicLine = page.locator(".entry-runic-spellings");
    await expect(runicLine).toContainText("Runic spellings in Wiktionary:");
    await expect(runicLine).toContainText("ᛋᛏᛁᚾ");
    await expect(runicLine).toContainText("ᛋᛏᛅᛁᚾ");
    await expect(runicLine).toContainText("ᛋᛏᛡᛁᚾ");
    await expect(runicLine.getByRole("link", { name: "Wiktionary" }).first()).toHaveAttribute(
      "href",
      /^https:\/\/en\.wiktionary\.org\//,
    );

    // 3. Old folded ID redirects cleanly to steinn.
    await page.goto("/entry/non%2Fentry-27");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("steinn", {
      timeout: 20_000,
    });
    await expect(page.locator(".entry-id")).toHaveText("non/steinn-1");

    // 4. Old Norse Entry word list groups remaining 8 rune/sign entries under Runes and signs.
    await page.goto("/entry");
    await page.getByRole("region", { name: "Search in" }).getByRole("radio", { name: /Old Norse/i }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("32,249", {
      timeout: 20_000,
    });
    const nav = page.getByRole("navigation", { name: "Jump to letter" });
    const runesBtn = nav.getByRole("button", { name: /Runes and signs, 8 words/ });
    await expect(runesBtn).toBeVisible();
    const lastBtn = nav.getByRole("button").last();
    await expect(lastBtn).toHaveAttribute("aria-label", "Runes and signs, 8 words");
    await runesBtn.click();
    await expect(page).toHaveURL(/letter=runes/);
    const heading = page.locator("#word-letter-runes");
    await expect(heading).toContainText("Runes and signs");
    await expect(heading).toContainText("8 words");
    // Ensure folded ᛋᛏᛅᛁᚾ is gone from Runes and signs.
    const runesSection = page.locator('.word-letter-section[data-letter="runes"]');
    await expect(runesSection).toContainText("ᚢᛁᚦᛒᛁᛅᚱᚾ");
    await expect(runesSection).toContainText("ꝥ");
    await expect(runesSection).not.toContainText("ᛋᛏᛅᛁᚾ");

    // 5. Direct ?letter=runes link works cleanly.
    await page.goto("/entry?letter=runes");
    await expect(page.locator("#word-letter-runes")).toContainText("Runes and signs", {
      timeout: 20_000,
    });

    // 6. Verify 390px and 1440px, light and dark, axe and zero overflow on steinn and Runes and signs.
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const vp of [
        { width: 390, height: 844 },
        { width: 1440, height: 900 },
      ]) {
        await page.setViewportSize(vp);
        for (const path of ["/entry/non%2Fsteinn-1", "/entry?letter=runes"]) {
          await page.goto(path);
          if (path.includes("steinn")) {
            await expect(page.locator(".entry-runic-spellings")).toBeVisible({ timeout: 20_000 });
          } else {
            await expect(page.locator("#word-letter-runes")).toBeVisible({ timeout: 20_000 });
          }
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth > window.innerWidth,
          );
          expect(overflow, `overflow at ${vp.width}px ${scheme} ${path}`).toBe(false);
          const axe = await new AxeBuilder({ page })
            .include("main")
            .withTags(["wcag2a", "wcag2aa"])
            .analyze();
          expect(axe.violations, `axe at ${vp.width}px ${scheme} ${path}`).toEqual([]);
        }
      }
    }
  });
});
