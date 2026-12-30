import { expect, test, type Page } from "@playwright/test";

import { expectHeaderAge, selectHeaderAge } from "./helpers/header";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

async function openFilterMenu(page: Page, label: "Region" | "Object" | "Material" | "Runes" | "More") {
  const trigger = page.locator(".inscriptions-filter-row-groups").getByRole("button", {
    name: new RegExp(`^${label}(?::|$)`),
  });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: `${label} filter` });
  await expect(dialog).toBeVisible();
  return { trigger, dialog };
}

test.describe("shared inscriptions filters (fixture & full pack)", () => {
  test("legacy region URL redirects cleanly and unknown values are ignored", async ({ page }) => {
    await page.goto("/inscriptions?age=early&region=british-isles,nonsense&object=fake");
    await expect(page.locator(".filter-tag")).toHaveCount(1, { timeout: 30_000 });
    await expect(page.locator(".filter-tag").first()).toContainText("Britain and Ireland");
  });

  test("falls back to legacy Age and Region dropdowns when facets file is missing", async ({ page }) => {
    await page.route("**/packs/inscriptions-facets-*.json", (route) =>
      route.fulfill({ status: 404, body: "Not found" }),
    );
    await page.goto("/inscriptions?age=early");
    await expect(page.locator("#header-age-dropdown")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("#header-region-dropdown")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".inscriptions-filter-row-groups")).toHaveCount(0);
    await expect(page.locator(".inscriptions-table")).toBeVisible({ timeout: 20_000 });
  });
});

test.describe("shared inscriptions filters", () => {
  test.skip(!FULL_PACK, "Full-pack shared filter tests run with WURDA_FULL_PACK=1.");

  test("desktop light and dark: multi-facet filters, counts, URL sync, List/Map switch, Back, Clear all, 0 finds, keyboard", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/inscriptions?age=all");
    await expect(page.getByRole("heading", { name: "Inscriptions" })).toBeVisible();
    await expect(page.locator(".inscriptions-filter-row-groups")).toBeVisible({ timeout: 30_000 });
    await expectHeaderAge(page, "All ages");
    await expect(page.locator(".inscriptions-count")).toContainText("6,690", { timeout: 30_000 });

    // No horizontal overflow
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

    // One menu open at a time + Material OR (Gold or Silver)
    const { dialog: matDialog } = await openFilterMenu(page, "Material");
    await matDialog.getByLabel(/^Gold\b/).check();
    await matDialog.getByLabel(/^Silver\b/).check();
    await expect(page.locator(".inscriptions-count")).toContainText("427");
    await expect(page.locator(".filter-tag")).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Clear all" })).toBeVisible();

    // Opening Object closes Material
    const { dialog: objDialog } = await openFilterMenu(page, "Object");
    await expect(matDialog).toBeHidden();
    await expect(objDialog.getByLabel(/^Runestones\b/)).toBeDisabled();

    // Escape closes and returns focus to trigger
    await page.keyboard.press("Escape");
    await expect(objDialog).toBeHidden();
    const objTrigger = page.locator(".inscriptions-filter-row-groups").getByRole("button", { name: /^Object/ });
    await expect(objTrigger).toBeFocused();

    // Keyboard open with ArrowDown
    await page.keyboard.press("ArrowDown");
    await expect(objDialog).toBeVisible();
    await page.keyboard.press("Escape");

    // Switch to Map: filters stay set in URL and view
    await page.getByRole("button", { name: "Map", exact: true }).click();
    await expect(page).toHaveURL(/view=map/);
    await expect(page).toHaveURL(/material=gold%2Csilver|material=gold,silver/);
    await expect(page.locator(".filter-tag")).toHaveCount(2);
    await expect(page.locator(".inscriptions-map-active")).toBeVisible();

    // Reload preserves exact state
    await page.reload();
    await expect(page.locator(".inscriptions-count")).toContainText("427", { timeout: 30_000 });
    await expect(page.locator(".filter-tag")).toHaveCount(2);

    // Clear all keeps Age untouched
    await page.getByRole("button", { name: "Clear all" }).click();
    await expect(page.locator(".filter-tag")).toHaveCount(0);
    await expectHeaderAge(page, "All ages");
    await expect(page.locator(".inscriptions-count")).toContainText("6,690");

    // Back restores previous filtered state
    await page.goBack();
    await expect(page.locator(".filter-tag")).toHaveCount(2);
    await expect(page.locator(".inscriptions-count")).toContainText("427");

    // Clear all again and test Region -> Sweden -> Uppland
    await page.getByRole("button", { name: "Clear all" }).click();
    const { dialog: regDialog } = await openFilterMenu(page, "Region");
    await regDialog.getByRole("button", { name: "Parts of Sweden" }).click();
    await regDialog.getByLabel(/^Uppland\b/).check();
    await expect(page).toHaveURL(/region=sweden%2Fuppland|region=sweden\/uppland/);
    await expect(page.locator(".inscriptions-count")).toContainText("1,403");
    await page.keyboard.press("Escape");

    // Test Runes short-twig hint
    const { dialog: runDialog } = await openFilterMenu(page, "Runes");
    await expect(runDialog).toContainText("Named by the source");
    await runDialog.getByLabel(/^Short-twig\b/).check();
    await page.keyboard.press("Escape");
    await expect(page.locator(".inscriptions-count")).toBeVisible();

    // Test 0-finds empty state with search + Clear all recovery
    await page.getByRole("button", { name: "List", exact: true }).click();
    const search = page.getByPlaceholder("Signature, find place, object, or province");
    await search.fill("zzzz-no-such-find-99999");
    await expect(page.getByText("No inscriptions match.")).toBeVisible();
    await page.locator(".inscriptions-empty-state").getByRole("button", { name: "Clear all" }).click();
    await expect(page.locator(".inscriptions-count")).toContainText("6,690");

    // Test Region -> Eastern Europe on Map (Staraja Ladoga placed in Part 1 points)
    await page.getByRole("button", { name: "Map", exact: true }).click();
    const { dialog: regDialog2 } = await openFilterMenu(page, "Region");
    await regDialog2.getByLabel(/^Eastern Europe\b/).check();
    await page.keyboard.press("Escape");
    await expect(page.locator(".inscriptions-count")).toContainText("13");
    await expect(page.locator(".map-sidebar")).toContainText(/Staraja Ladoga|Melnikova2001;196|NLT2004;5/, {
      timeout: 20_000,
    });

    // Test More -> Text in Latin (250 finds = 164 latin + 86 mixed)
    await page.getByRole("button", { name: "Remove Eastern Europe" }).click();
    const { dialog: moreDialog } = await openFilterMenu(page, "More");
    await moreDialog.getByLabel(/^Text in Latin\b/).check();
    await expect(page.locator(".inscriptions-count")).toContainText("250");
    await page.keyboard.press("Escape");

    // Test dark mode
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

    // Measure filter response latency strictly in-browser under 4x CPU throttle with all ages loaded
    await page.getByRole("button", { name: "Remove Text in Latin" }).click();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const { dialog: perfDialog } = await openFilterMenu(page, "Material");
    await perfDialog.getByLabel(/^Gold\b/).waitFor({ state: "visible" });
    const elapsedMs = await page.evaluate(
      () =>
        new Promise<number>((resolve, reject) => {
          const dialog = document.querySelector('[role="dialog"][aria-label="Material filter"]');
          const countEl = document.querySelector(".inscriptions-count");
          if (!dialog || !countEl) return reject(new Error("Missing dialog or count element"));
          const inputs = Array.from(dialog.querySelectorAll<HTMLInputElement>("input[type='checkbox']"));
          const gold = inputs.find((inp) => inp.closest("label")?.textContent?.trim().startsWith("Gold"));
          if (!gold) return reject(new Error("Gold checkbox not found"));
          const start = performance.now();
          const obs = new MutationObserver(() => {
            if (countEl.textContent?.includes("177")) {
              obs.disconnect();
              resolve(performance.now() - start);
            }
          });
          obs.observe(countEl, { childList: true, characterData: true, subtree: true });
          gold.click();
          setTimeout(() => {
            obs.disconnect();
            reject(new Error(`Timed out waiting for 177 in: ${countEl.textContent}`));
          }, 5000);
        }),
    );
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    console.log(`4x CPU throttled filter response (in-browser): ${elapsedMs.toFixed(1)} ms`);
    expect(elapsedMs).toBeLessThan(100);

    expect(errors, `Console/page errors: ${errors.join("; ")}`).toEqual([]);
  });

  test("phone 390x664 light and dark: Filters sheet, 44px touch targets, horizontal tag scroll, no page overflow", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto("/inscriptions?age=viking&view=map");
    await expect(page.getByRole("button", { name: /^Filters/ })).toBeVisible({ timeout: 30_000 });

    const btnBox = await page.getByRole("button", { name: /^Filters/ }).boundingBox();
    expect(btnBox!.height).toBeGreaterThanOrEqual(44);

    // Open phone sheet
    await page.getByRole("button", { name: /^Filters/ }).click();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await expect(sheet).toBeVisible();
    const norwayBox = await sheet.getByLabel(/^Norway\b/).boundingBox();
    expect(norwayBox!.height).toBeGreaterThanOrEqual(16);
    const labelBox = await sheet.locator("label.filter-option").first().boundingBox();
    expect(labelBox!.height).toBeGreaterThanOrEqual(44);

    await sheet.getByLabel(/^Norway\b/).check();
    await expect(sheet.locator(".filter-sheet-apply")).toContainText(/Show \d+/);
    await sheet.locator(".filter-sheet-apply").click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("button", { name: "Filters (1)" })).toBeVisible();
    await expect(page.locator(".filter-tag").first()).toContainText("Norway");

    // No horizontal page overflow
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

    // Switch age via header dropdown on phone
    await selectHeaderAge(page, "Early runes");
    await expect(page.locator(".filter-tag").first()).toContainText("Norway");

    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

    // Search and Sort are reachable inside the phone Filters sheet in List view
    await page.goto("/inscriptions?age=early");
    await page.getByRole("button", { name: /^Filters/ }).click();
    const listSheet = page.getByRole("dialog", { name: "Filters" });
    await listSheet.getByLabel("Search inscriptions").fill("Vimose");
    await listSheet.getByLabel("Sort").selectOption("dating");
    await listSheet.locator(".filter-sheet-apply").click();
    await expect(listSheet).toBeHidden();
    await expect(page.locator(".inscriptions-search-tag")).toContainText("Vimose");
    await expect(page.getByRole("button", { name: "Filters (1)" })).toBeVisible();
    await expect(page.locator("li.inscriptions-narrow-row")).toHaveCount(7);
    await page.getByRole("button", { name: "Clear search Vimose" }).click();
    await expect(page.locator(".inscriptions-search-tag")).toHaveCount(0);

    expect(errors, `Console/page errors: ${errors.join("; ")}`).toEqual([]);
  });

  test("phone 390x664 map with filter tags keeps tags+count on one row and Play/age bar visible above finds in view", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.setViewportSize({ width: 390, height: 664 });
    for (const url of [
      "/inscriptions?age=viking&region=norway&view=map",
      "/inscriptions?age=viking&region=norway&material=stone&view=map",
    ]) {
      await page.goto(url);
      const tag = page.locator(".filter-tag").first();
      const count = page.locator(".inscriptions-mobile-count");
      const ageBar = page.locator(".map-age-bar");
      const sidebar = page.locator(".map-sidebar");
      const playBtn = ageBar.getByRole("button", { name: /^(Play|Stop)$/ });

      await expect(tag).toBeVisible({ timeout: 30_000 });
      await expect(count).toBeVisible();
      await expect(ageBar).toBeVisible();
      await expect(sidebar).toBeVisible();
      await expect(playBtn).toBeVisible();

      const tagBox = await tag.boundingBox();
      const countBox = await count.boundingBox();
      const ageBarBox = await ageBar.boundingBox();
      const sidebarBox = await sidebar.boundingBox();
      const playBox = await playBtn.boundingBox();
      expect(tagBox).not.toBeNull();
      expect(countBox).not.toBeNull();
      expect(ageBarBox).not.toBeNull();
      expect(sidebarBox).not.toBeNull();
      expect(playBox).not.toBeNull();

      // Tag and count share one horizontal row (no extra stacked row on phone).
      const tagCenterY = tagBox!.y + tagBox!.height / 2;
      const countCenterY = countBox!.y + countBox!.height / 2;
      expect(Math.abs(tagCenterY - countCenterY)).toBeLessThanOrEqual(16);

      // Age timeline bar sits strictly above the "finds in view" sidebar and inside the viewport.
      expect(ageBarBox!.y + ageBarBox!.height).toBeLessThanOrEqual(sidebarBox!.y + 1);
      expect(ageBarBox!.y + ageBarBox!.height).toBeLessThanOrEqual(664);

      // Play button is not occluded and responds to click.
      const hitIsPlay = await page.evaluate(
        ({ x, y }) => {
          const el = document.elementFromPoint(x, y);
          return Boolean(el && el.closest(".map-age-play"));
        },
        { x: playBox!.x + playBox!.width / 2, y: playBox!.y + playBox!.height / 2 },
      );
      expect(hitIsPlay).toBe(true);
      await playBtn.click();
      await expect(playBtn).toHaveAttribute("aria-pressed", "true");
      await playBtn.click();
      await expect(playBtn).toHaveAttribute("aria-pressed", "false");

      // No horizontal page overflow.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    }

    expect(errors, `Console/page errors: ${errors.join("; ")}`).toEqual([]);
  });
});
