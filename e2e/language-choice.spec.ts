import fs from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

import {
  expectHeaderLanguage,
  languageDropdownTrigger,
  selectHeaderLanguage,
} from "./helpers/header";

function loadNonPackFile(): string {
  const metaPath = path.resolve(process.cwd(), "public/packs/pack-meta.json");
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
    optionalPacks?: { non?: { file?: string } };
  };
  return meta.optionalPacks?.non?.file ?? "fixture-non.wpk";
}

test("language dropdown has five released options, no duplicate bar or offer card, and switches cleanly to Old Norse", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });

  await expect(page.getByRole("region", { name: "Search in" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Old Norse dictionary available" })).toHaveCount(0);
  await expect(page.getByRole("search").getByLabel("Language")).toHaveCount(0);

  const trigger = languageDropdownTrigger(page);
  await expectHeaderLanguage(page, "Proto-Germanic");
  await trigger.click();
  const listbox = page.getByRole("listbox", { name: "Language" });
  await expect(listbox.getByRole("option")).toHaveCount(5);
  await expect(listbox.getByRole("option", { name: /Proto-Germanic/i })).toContainText(
    "Elder Futhark",
  );
  await expect(listbox.getByRole("option", { name: /Old Norse/i })).toContainText(
    "Younger Futhark and medieval runes",
  );
  await expect(listbox.getByRole("option", { name: /Gothic/i })).toContainText(
    "Gothic alphabet and Elder Futhark",
  );
  await expect(listbox.getByRole("option", { name: /Old English/i })).toContainText(
    "Anglo-Saxon runes",
  );
  await expect(listbox.getByRole("option", { name: /Old Frisian/i })).toContainText(
    "Anglo-Frisian runes (convention)",
  );
  await listbox.getByRole("option", { name: /Old Norse/i }).click();
  await expectHeaderLanguage(page, "Old Norse");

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
  await selectHeaderLanguage(page, "Proto-Germanic");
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
    if (/fixture-(non|ang|ofs)\.wpk|preview-.*(non|ang|ofs).*\.wpk|word-index-(non|ang|ofs)/i.test(url)) {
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

  await expectHeaderLanguage(page, "Proto-Germanic");
  expect(optionalRequests).toEqual([]);
  expect(errors).toEqual([]);
});

test("failed Old Norse download reverts to Proto-Germanic and offers Try again", async ({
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

  // Pick Old Norse while the download is blocked; fast local abort may revert before polling.
  await page.locator("#header-language-dropdown").click();
  const listbox = page.getByRole("listbox", { name: "Language" });
  await expect(listbox).toBeVisible();
  await listbox.getByRole("option", { name: /^Old Norse/i }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(alert).toContainText("Proto-Germanic continues to work normally.");
  await expectHeaderLanguage(page, "Proto-Germanic");

  // Proto-Germanic search still works while Old Norse failed
  await page.getByRole("searchbox").fill("wolf");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("region", { name: "Search results" })).toContainText("wulfaz", {
    timeout: 15_000,
  });

  // Unblock and retry
  block = false;
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(alert).toHaveCount(0, { timeout: 15_000 });
  await expectHeaderLanguage(page, "Old Norse");
});
