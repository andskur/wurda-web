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

test("language choice defaults to Proto-Germanic, offers Old Norse, and searches both", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });

  const langBar = page.getByRole("region", { name: "Dictionary" });
  await expect(langBar.getByRole("radio", { name: /Proto-Germanic|PGmc/i })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByRole("region", { name: "Old Norse dictionary available" })).toBeVisible();

  await page.getByRole("button", { name: "Enable Old Norse" }).click();
  await expect(langBar.getByRole("radio", { name: "Both" })).toHaveAttribute("aria-checked", "true");

  // Search wolf in Both languages and verify language badges appear
  const searchInput = page.getByRole("searchbox");
  await expect(page.getByRole("group", { name: "Insert Old Norse letter into search" })).toBeVisible();
  await searchInput.fill("wolf");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const results = page.getByRole("region", { name: "Search results" });
  await expect(results).toBeVisible({ timeout: 15_000 });
  await expect(results).toContainText("wulfaz");
  await expect(results).toContainText("ulfr");
  await expect(results).toContainText("Old Norse");
  await expect(results).toContainText("PGmc");

  // Search sverð in Old Norse using the special letter bar
  await langBar.getByRole("radio", { name: "Old Norse" }).click();
  await searchInput.fill("sver");
  await page.getByRole("button", { name: "Insert ð" }).click();
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(results).toContainText("sverð", { timeout: 15_000 });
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

  await page.getByRole("button", { name: "Enable Old Norse" }).click();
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
