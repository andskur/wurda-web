import { expect, test } from "@playwright/test";

import {
  expectHeaderLanguage,
  languageDropdownTrigger,
  selectHeaderLanguage,
} from "./helpers/header";

test("all pages are reachable from the header on 1280px desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });

  // No subtitle beside Wurda brand name.
  await expect(page.locator(".brand-sub")).toHaveCount(0);
  await expect(page.locator(".site-header")).not.toContainText("Proto-Germanic and Old Norse");

  const primary = page.getByRole("navigation", { name: "Primary" });
  const utilities = page.locator(".header-utilities");

  // Dictionary pages
  await page.getByRole("navigation", { name: "Dictionary pages" }).getByRole("link", { name: "All words", exact: true }).click();
  await expect(page).toHaveURL(/\/entry$/);
  await page.getByRole("navigation", { name: "Dictionary pages" }).getByRole("link", { name: "Names", exact: true }).click();
  await expect(page).toHaveURL(/\/name$/);
  await page.getByRole("navigation", { name: "Dictionary pages" }).getByRole("link", { name: "Verse", exact: true }).click();
  await expect(page).toHaveURL(/\/verse$/);
  await page.getByRole("navigation", { name: "Dictionary pages" }).getByRole("link", { name: "Metre", exact: true }).click();
  await expect(page).toHaveURL(/\/metre$/);
  await page.getByRole("navigation", { name: "Dictionary pages" }).getByRole("link", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);

  // Inscriptions
  await primary.getByRole("link", { name: "Inscriptions", exact: true }).click();
  await expect(page).toHaveURL(/\/inscriptions$/);

  // Runes split pages
  await primary.getByRole("link", { name: "Runes", exact: true }).click();
  await expect(page).toHaveURL(/\/runes$/);
  await page.getByRole("navigation", { name: "Runes pages" }).getByRole("link", { name: "Read", exact: true }).click();
  await expect(page).toHaveURL(/\/runes\/read$/);
  await page.getByRole("navigation", { name: "Runes pages" }).getByRole("link", { name: "Alphabets", exact: true }).click();
  await expect(page).toHaveURL(/\/runes\/alphabets$/);
  await page.getByRole("navigation", { name: "Runes pages" }).getByRole("link", { name: "Write", exact: true }).click();
  await expect(page).toHaveURL(/\/runes$/);

  // Saved pages
  await utilities.getByRole("link", { name: /^Saved/ }).click();
  await expect(page).toHaveURL(/\/saved$/);
  await page.getByRole("navigation", { name: "Saved pages" }).getByRole("link", { name: "Compare", exact: true }).click();
  await expect(page).toHaveURL(/\/compare$/);
  await page.getByRole("navigation", { name: "Saved pages" }).getByRole("link", { name: "Drafts", exact: true }).click();
  await expect(page).toHaveURL(/\/draft$/);

  // About
  await utilities.getByRole("link", { name: "About", exact: true }).click();
  await expect(page).toHaveURL(/\/about$/);

  // Clicking Dictionary remembers last visited Dictionary page (Search).
  await primary.getByRole("link", { name: "Dictionary", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("language dropdown works by keyboard and restores focus on Escape", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });

  const trigger = languageDropdownTrigger(page);
  await trigger.focus();
  await page.keyboard.press("ArrowDown");
  const listbox = page.getByRole("listbox", { name: "Language" });
  await expect(listbox).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");

  // Escape closes and returns focus to trigger.
  await page.keyboard.press("Escape");
  await expect(listbox).toHaveCount(0);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toBeFocused();

  // Open, press End -> Old Frisian (last released option), Enter to select.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expectHeaderLanguage(page, "Old Frisian");
  await expect(trigger).toBeFocused();
});

test("language persists across Dictionary, Runes, Inscriptions, and reload", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });

  await selectHeaderLanguage(page, "Old Norse");
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Runes", exact: true }).click();
  await expectHeaderLanguage(page, "Old Norse");

  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Inscriptions", exact: true }).click();
  await expect(page).toHaveURL(/\/inscriptions$/);

  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Dictionary", exact: true }).click();
  await expectHeaderLanguage(page, "Old Norse");

  await page.reload();
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
  await expectHeaderLanguage(page, "Old Norse");
});

test("opening an Old Norse word updates dropdown and Back restores Proto-Germanic; changing on word page opens All words", async ({
  page,
}) => {
  await page.goto("/?q=wolf");
  await expect(page.getByRole("region", { name: "Search results" })).toContainText("wulfaz", {
    timeout: 20_000,
  });
  await expectHeaderLanguage(page, "Proto-Germanic");

  await page.goto("/entry/non%2Fulfr-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ulfr", { timeout: 20_000 });
  await expectHeaderLanguage(page, "Old Norse");

  // Back returns to Proto-Germanic search.
  await page.goBack();
  await expect(page).toHaveURL(/\/\?q=wolf$/);
  await expectHeaderLanguage(page, "Proto-Germanic");

  // Forward to Old Norse word, then switch language to Proto-Germanic -> opens /entry (All words).
  await page.goForward();
  await expectHeaderLanguage(page, "Old Norse");
  await selectHeaderLanguage(page, "Proto-Germanic");
  await expect(page).toHaveURL(/\/entry$/);
  await expectHeaderLanguage(page, "Proto-Germanic");
});

test("Compare can start from open word tabs", async ({ page }) => {
  await page.goto("/entry/gem-pro%2Fswerda-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("swerdą", { timeout: 15_000 });
  await page.getByRole("button", { name: "New tab", exact: true }).click();
  await page.goto("/entry/gem-pro%2Fwulfaz-1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("wulfaz", { timeout: 15_000 });
  await page.getByRole("button", { name: "New tab", exact: true }).click();

  await page.locator(".header-utilities").getByRole("link", { name: /^Saved/ }).click();
  await page.getByRole("navigation", { name: "Saved pages" }).getByRole("link", { name: "Compare", exact: true }).click();
  await page.getByRole("button", { name: "Compare open tabs" }).click();
  await expect(page).toHaveURL(/\/compare\?words=/);
  await expect(page.locator("main")).toContainText("swerdą");
  await expect(page.locator("main")).toContainText("wulfaz");
});

test("390px mobile header uses Menu, segmented areas, bottom sheet dropdown, >=44px targets, and no sideways scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  // Check touch targets in the header are >= 44px high.
  const shortTargets = await page.evaluate(() => {
    const els = document.querySelectorAll(
      ".mobile-menu-btn, .mobile-area-seg, #header-language-dropdown, #mobile-page-dropdown, .header-new-tab-btn",
    );
    const bad: string[] = [];
    for (const el of els) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height < 44) {
        bad.push(`${el.className || el.id}: ${Math.round(rect.height)}px`);
      }
    }
    return bad;
  });
  expect(shortTargets).toEqual([]);

  // Open Language dropdown bottom sheet and switch.
  await languageDropdownTrigger(page).click();
  await expect(page.getByRole("listbox", { name: "Language" })).toBeVisible();
  await page.getByRole("button", { name: "Close Language menu" }).click();

  // Navigate to Runes Read via segmented control and mobile page dropdown.
  await page.getByRole("navigation", { name: "Areas" }).getByRole("link", { name: "Runes", exact: true }).click();
  await page.locator("#mobile-page-dropdown").click();
  await page.getByRole("listbox", { name: "Runes pages" }).getByRole("option", { name: "Read" }).click();
  await expect(page).toHaveURL(/\/runes\/read$/);

  // Open Menu for Saved and About.
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("navigation", { name: "Account and info" }).getByRole("link", { name: "About", exact: true }).click();
  await expect(page).toHaveURL(/\/about$/);
});

test("area pills do not switch the header language back from a remembered query or word URL", async ({
  page,
}) => {
  await page.goto("/?q=wolf&lang=non");
  await expect(page.getByRole("region", { name: "Search results" })).toContainText("ulfr", {
    timeout: 20_000,
  });
  await expectHeaderLanguage(page, "Old Norse");

  // Go to Runes, switch to Proto-Germanic, then click Dictionary pill.
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Runes", exact: true }).click();
  await selectHeaderLanguage(page, "Proto-Germanic");
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Dictionary", exact: true }).click();

  await expectHeaderLanguage(page, "Proto-Germanic");
  await expect(page).not.toHaveURL(/lang=non/);
  await expect(page.getByRole("region", { name: "Search results" })).toContainText("wulfaz", {
    timeout: 20_000,
  });
});

test("Metre inscription page allows overriding header language without flipping back", async ({
  page,
}) => {
  await page.goto("/metre?inscription=DR%2012");
  await expect(page.getByLabel("Inscription source")).toContainText("DR 12", { timeout: 20_000 });
  await selectHeaderLanguage(page, "Old Norse");
  await page.waitForTimeout(300);
  await expectHeaderLanguage(page, "Old Norse");
});

test("Dismiss hides the Old Norse error banner and picking Old Norse again retries", async ({
  page,
}) => {
  let block = true;
  await page.route(/\/packs\/.*non.*\.wpk$/, async (route) => {
    if (block) {
      await route.abort("failed");
    } else {
      await route.continue();
    }
  });

  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });

  // Pick Old Norse while the download is blocked; it may revert before a trigger assertion polls.
  await page.locator("#header-language-dropdown").click();
  const listbox = page.getByRole("listbox", { name: "Language" });
  await expect(listbox).toBeVisible();
  await listbox.getByRole("option", { name: /^Old Norse/i }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expectHeaderLanguage(page, "Proto-Germanic");

  // Dismiss hides the banner completely.
  await alert.getByRole("button", { name: "Dismiss" }).click();
  await expect(alert).toHaveCount(0);

  // Unblock and pick Old Norse again from the dropdown -> retries and loads cleanly.
  block = false;
  await selectHeaderLanguage(page, "Old Norse");
  await expect(page.getByRole("region", { name: "By meaning" }).locator('a[href^="/entry/non%2F"]').first()).toBeVisible({
    timeout: 30_000,
  });
  await expectHeaderLanguage(page, "Old Norse");
});
