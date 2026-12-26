import fs from "node:fs";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function waitForPackReady(page: Page) {
  await expect(page.locator(".footer-meta")).toContainText(/entries/, { timeout: 30_000 });
}

test("saves words, survives browser restart, handles missing IDs, exports and imports safely", async ({
  browser,
}, testInfo) => {
  const ctx1 = await browser.newContext();
  const page = await ctx1.newPage();
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.goto("/entry/gem-pro%2Fswerda-1");
  await waitForPackReady(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("swerdą");

  const saveBtn = page.getByRole("button", { name: "Save", exact: true });
  await expect(saveBtn).toHaveAttribute("aria-pressed", "false");
  await saveBtn.click();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("link", { name: /Saved/ })).toContainText("(1)");

  // Close browser context and open a fresh context with storageState (empty sessionStorage)
  // to verify both saved words and open tabs survive a full browser restart.
  const statePath = path.join(testInfo.outputDir, "storage-state.json");
  await ctx1.storageState({ path: statePath });
  await ctx1.close();

  const ctx2 = await browser.newContext({ storageState: statePath });
  const page2 = await ctx2.newPage();
  await page2.goto("/saved");
  await waitForPackReady(page2);
  await expect(page2.getByLabel("Saved words")).toContainText("swerdą");

  // Open in new tab from Saved works without losing Saved page.
  await page2.getByRole("button", { name: /Open \*swerdą in new tab/i }).click();
  await expect(page2.getByRole("tab")).toHaveCount(2);

  // Export JSON downloads a versioned file containing entry IDs only.
  const [download] = await Promise.all([
    page2.waitForEvent("download"),
    page2.getByRole("button", { name: "Export JSON" }).click(),
  ]);
  const exportPath = path.join(testInfo.outputDir, "exported.json");
  await download.saveAs(exportPath);
  const exportedRaw = fs.readFileSync(exportPath, "utf8");
  const exported = JSON.parse(exportedRaw) as {
    format: string;
    version: number;
    savedWords: Array<{ entryId: string }>;
    drafts: unknown[];
  };
  expect(exported.format).toBe("wurda-web-export");
  expect(exported.version).toBe(1);
  expect(exported.savedWords.map((w) => w.entryId)).toEqual(["gem-pro/swerda-1"]);

  // Importing the same export skips duplicates and never deletes existing items.
  await page2.getByLabel("Import saved JSON file").setInputFiles(exportPath);
  await expect(page2.getByRole("status")).toContainText("Added 0 words (1 skipped as duplicate)");

  // Importing an export with one new word and one missing ID adds both.
  const mergePath = path.join(testInfo.outputDir, "merge.json");
  fs.writeFileSync(
    mergePath,
    JSON.stringify({
      format: "wurda-web-export",
      version: 1,
      exportedAt: "2026-12-22T00:00:00Z",
      savedWords: [
        { entryId: "gem-pro/swerda-1", savedAt: "2026-12-22T00:00:00Z" },
        { entryId: "gem-pro/dagaz-1", savedAt: "2026-12-22T00:00:00Z" },
        { entryId: "gem-pro/not-in-pack-99", savedAt: "2026-12-22T00:00:00Z" },
      ],
      drafts: [],
    }),
  );
  await page2.getByLabel("Import saved JSON file").setInputFiles(mergePath);
  await expect(page2.locator(".saved-status")).toContainText("Added 2 words (1 skipped as duplicate)");
  await expect(page2.getByLabel("Saved words")).toContainText("dagaz");
  await expect(page2.getByLabel("Saved words")).toContainText("gem-pro/not-in-pack-99");
  await expect(page2.getByLabel("Saved words")).toContainText("Missing from current pack");

  // Broken file changes nothing and shows a clear error.
  const brokenPath = path.join(testInfo.outputDir, "broken.json");
  fs.writeFileSync(brokenPath, "{not valid json");
  await page2.getByLabel("Import saved JSON file").setInputFiles(brokenPath);
  await expect(page2.getByRole("alert")).toContainText("Nothing was changed");
  await expect(page2.getByLabel("Saved words")).toContainText("dagaz");

  // Removing the missing entry works cleanly.
  await page2.getByRole("button", { name: "Remove gem-pro/not-in-pack-99" }).click();
  await expect(page2.getByLabel("Saved words")).not.toContainText("gem-pro/not-in-pack-99");
  await expect(page2.getByRole("link", { name: /Saved/ })).toContainText("(2)");

  await ctx2.close();
});

test("Saved page has no sideways scroll at 390px and passes axe in both themes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/saved");
    await waitForPackReady(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    const results = await new AxeBuilder({ page })
      .withRules(["color-contrast"])
      .analyze();
    expect(results.violations).toEqual([]);
  }
});
