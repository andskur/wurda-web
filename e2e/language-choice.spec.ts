import fs from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

function loadNonPackFile(): string {
  const metaPath = path.resolve(process.cwd(), "public/packs/pack-meta.json");
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
    optionalPacks?: { non?: { file?: string } };
  };
  return meta.optionalPacks?.non?.file ?? "fixture-non.wpk";
}

test("language choice has three options, no duplicate dropdown, and switches cleanly to Old Norse", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });

  const langBar = page.getByRole("region", { name: "Dictionary" });
  await expect(langBar.getByRole("radio")).toHaveCount(3);
  await expect(langBar.getByRole("radio", { name: /Proto-Germanic|PGmc/i })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(langBar.getByRole("radio", { name: "Both" })).toHaveCount(0);
  await expect(page.getByRole("search").getByLabel("Language")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Old Norse dictionary available" })).toBeVisible();

  await page.getByRole("button", { name: "Switch to Old Norse" }).click();
  await expect(langBar.getByRole("radio", { name: "Old Norse" })).toHaveAttribute(
    "aria-checked",
    "true",
  );

  // Search wolf in Old Norse and verify special letter bar appears
  const searchInput = page.getByRole("searchbox");
  await expect(page.getByRole("group", { name: "Insert Old Norse letter into search" })).toBeVisible();
  await searchInput.fill("wolf");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const results = page.getByRole("region", { name: "Search results" });
  await expect(results).toBeVisible({ timeout: 15_000 });
  await expect(results).toContainText("ulfr");
  await expect(results).toContainText("Old Norse");

  // Search sverð in Old Norse using the special letter bar
  await searchInput.fill("sver");
  await page.getByRole("button", { name: "Insert ð" }).click();
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(results).toContainText("sverð", { timeout: 15_000 });

  // Switch back to Proto-Germanic and confirm wulfaz returns
  await langBar.getByRole("radio", { name: /Proto-Germanic|PGmc/i }).click();
  await searchInput.fill("wolf");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(results).toContainText("wulfaz", { timeout: 15_000 });
  await expect(results).toContainText("PGmc");
});

test("stored both language choice migrates to Proto-Germanic without errors or extra downloads", async ({
  page,
}) => {
  const optionalRequests: string[] = [];
  const errors: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (/fixture-(non|ang)\.wpk|preview-.*(non|ang).*\.wpk|word-index-(non|ang)/i.test(url)) {
      optionalRequests.push(url);
    }
  });
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  await page.addInitScript(() => {
    localStorage.setItem(
      "wurda.web.v1",
      JSON.stringify({
        version: 1,
        windows: {},
        lastActiveWindowId: null,
        savedWords: [],
        drafts: [],
        activeDraftId: null,
        recentEntries: [],
        languageChoice: "both",
      }),
    );
  });

  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });

  const langBar = page.getByRole("region", { name: "Dictionary" });
  await expect(langBar.getByRole("radio")).toHaveCount(3);
  await expect(langBar.getByRole("radio", { name: /Proto-Germanic|PGmc/i })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  expect(optionalRequests).toEqual([]);
  expect(errors).toEqual([]);
});

test("failed Old Norse download keeps Proto-Germanic working and offers Try again", async ({
  page,
}) => {
  const nonPackFile = loadNonPackFile();
  let block = true;
  await page.route((url) => url.pathname.endsWith(`/packs/${nonPackFile}`), async (route) => {
    if (block) {
      await route.abort("failed");
    } else {
      await route.continue();
    }
  });

  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });

  await page.getByRole("button", { name: "Switch to Old Norse" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(alert).toContainText("Proto-Germanic continues to work normally.");

  // Proto-Germanic search still works while Old Norse failed
  await page.getByRole("region", { name: "Dictionary" }).getByRole("radio", { name: /Proto-Germanic|PGmc/i }).click();
  await page.getByRole("searchbox").fill("wolf");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("region", { name: "Search results" })).toContainText("wulfaz", {
    timeout: 15_000,
  });

  // Unblock and retry
  block = false;
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(alert).toHaveCount(0, { timeout: 15_000 });
});
