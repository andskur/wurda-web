import fs from "node:fs";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { openFilterMenu, toggleDesktopFilter } from "./helpers/header";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";
const SHOTS_DIR = process.env.WURDA_MAP_SHOTS_DIR ?? "";

const FIXTURE_POINTS = {
  format_version: 1,
  version: "fixture-1",
  sources: [
    {
      origin: 0,
      name: "Fixture",
      url: "https://app.wurda.net/",
      licence: "CC0-1.0",
    },
  ],
  points: {
    "dr-207": [55.39594, 10.38831, 0],
    "dr-12": [56.1572, 10.2107, 0],
    "bo-kj73": [58.3498, 11.9356, 0],
    "dr-ik26": [55.4, 10.39, 0],
    "dr-ik8": [55.6761, 12.5683, 0],
  },
};

async function serveFixtureMapData(page: Page) {
  await page.route("**/map/meta.json*", (route) =>
    route.fulfill({
      json: {
        format_version: 1,
        version: FIXTURE_POINTS.version,
        count: Object.keys(FIXTURE_POINTS.points).length,
      },
    }),
  );
  await page.route("**/map/points.json*", (route) =>
    route.fulfill({ json: FIXTURE_POINTS }),
  );
}

async function countVisibleRows(page: Page): Promise<{
  listHeight: number;
  visibleFullRows: number;
  sheetHeight: number;
}> {
  return page.evaluate(() => {
    const sheet = document.querySelector<HTMLElement>(".map-sidebar-open");
    const list = document.querySelector<HTMLElement>(".map-sidebar-list");
    if (!sheet || !list) return { listHeight: 0, visibleFullRows: 0, sheetHeight: 0 };
    const lr = list.getBoundingClientRect();
    let visible = 0;
    for (const row of list.querySelectorAll<HTMLElement>(".map-find-row")) {
      const r = row.getBoundingClientRect();
      if (r.height >= 48 && r.top >= lr.top - 1 && r.bottom <= lr.bottom + 1) {
        visible += 1;
      }
    }
    return {
      listHeight: Math.round(lr.height),
      visibleFullRows: visible,
      sheetHeight: Math.round(sheet.getBoundingClientRect().height),
    };
  });
}

async function findSpotOnCanvas(
  page: Page,
  targetPattern: RegExp,
  stepPx = 14,
): Promise<{ x: number; y: number } | null> {
  const box = (await page.locator(".map-canvas").boundingBox())!;
  for (let dy = 24; dy < box.height - 24; dy += stepPx) {
    for (let dx = 24; dx < box.width - 68; dx += stepPx) {
      await page.mouse.move(box.x + dx, box.y + dy);
      const tip = await page.evaluate(() => document.querySelector(".map-tooltip")?.textContent ?? "");
      if (tip && targetPattern.test(tip)) {
        return { x: box.x + dx, y: box.y + dy };
      }
    }
  }
  return null;
}

function attachErrorCollector(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    // GitHub Pages serves dynamic SPA routes (/entry/*, /inscription/*) via 404.html.
    if (text.includes("status of 404 (Not Found)")) return;
    errors.push(`console: ${text}`);
  });
  page.on("response", (res) => {
    if (res.status() < 400) return;
    const pathname = new URL(res.url()).pathname;
    if (res.status() === 404 && /^\/(?:entry|inscription)\//.test(pathname)) return;
    errors.push(`http ${res.status()}: ${res.url()}`);
  });
  return errors;
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

async function maybeShot(page: Page, name: string) {
  if (!SHOTS_DIR) return;
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, name), fullPage: false });
}

test("List / Map switch syncs with URL, back/forward, reload, and preserves filters", async ({
  page,
}) => {
  const errors = attachErrorCollector(page);
  if (!FULL_PACK) await serveFixtureMapData(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/inscriptions?age=early");

  const listBtn = page.getByRole("button", { name: "List", exact: true });
  const mapBtn = page.getByRole("button", { name: "Map", exact: true });
  await expect(listBtn).toBeVisible({ timeout: 20_000 });
  await expect(mapBtn).toBeVisible();
  await expect(listBtn).toHaveAttribute("aria-pressed", "true");

  // Set filter before switching to Map.
  await toggleDesktopFilter(page, "More", /^Attests a word\b/, true);
  await mapBtn.click();
  await expect(page).toHaveURL(/view=map/);
  await expect(mapBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".map-canvas")).toBeVisible({ timeout: 20_000 });
  // Sort dropdown belongs to List only.
  await expect(page.getByLabel("Sort")).toHaveCount(0);
  await expect(page.locator(".filter-tag", { hasText: "Attests a word" })).toBeVisible();

  // Reload keeps Map view.
  await page.reload();
  await expect(page.locator(".map-canvas")).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(/view=map/);

  // Accessibility scan in light theme on desktop map view.
  const lightAxe = await new AxeBuilder({ page }).analyze();
  expect(lightAxe.violations, "axe violations on desktop map view (light)").toEqual([]);

  // Back returns to List view.
  await page.goBack();
  await expect(page.locator(".inscriptions-table")).toBeVisible({ timeout: 20_000 });
  await expect(listBtn).toHaveAttribute("aria-pressed", "true");

  await assertNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("Map controls, phone bottom sheet, and dark theme render without errors or overflow", async ({
  page,
}) => {
  const errors = attachErrorCollector(page);
  if (!FULL_PACK) await serveFixtureMapData(page);
  await page.setViewportSize({ width: 390, height: 664 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/inscriptions?age=early&view=map");
  await expect(page.locator(".map-canvas")).toBeVisible({ timeout: 20_000 });

  // Touch targets on phone >= 44px.
  const ctrlBox = await page.getByRole("button", { name: "Zoom in" }).boundingBox();
  expect(ctrlBox).not.toBeNull();
  expect(ctrlBox!.width).toBeGreaterThanOrEqual(44);
  expect(ctrlBox!.height).toBeGreaterThanOrEqual(44);

  // Toggle phone sheet open, check Escape closes it and restores focus.
  const sheetBtn = page
    .getByRole("complementary", { name: "Finds on the map" })
    .getByRole("button", { name: /^(List|Hide)$/ });
  if (await sheetBtn.isVisible()) {
    await sheetBtn.click();
    await expect(page.locator(".map-sidebar-open")).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Finds on the map" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator(".map-sidebar-open")).toHaveCount(0);
    await expect(sheetBtn).toBeFocused();
  }

  // Accessibility scan in dark theme on phone map view.
  const darkAxe = await new AxeBuilder({ page }).analyze();
  expect(darkAxe.violations, "axe violations on phone map view (dark)").toEqual([]);

  // Play button is removed on all viewports.
  await expect(page.getByRole("button", { name: /^(Play|Stop)$/ })).toHaveCount(0);

  await assertNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("reloads updated points.json when meta.json version changes despite max-age=600", async ({
  page,
}) => {
  const errors = attachErrorCollector(page);
  let activeVersion = "cache-v1";
  const requestedPointsUrls: string[] = [];

  await page.route("**/map/meta.json*", (route) =>
    route.fulfill({
      headers: { "content-type": "application/json", "cache-control": "public, max-age=600" },
      body: JSON.stringify({
        format_version: 1,
        version: activeVersion,
        count: activeVersion === "cache-v1" ? 1 : 2,
      }),
    }),
  );
  await page.route("**/map/points.json*", (route) => {
    const url = new URL(route.request().url());
    requestedPointsUrls.push(`${url.pathname}${url.search}`);
    const points =
      url.searchParams.get("v") === "cache-v2"
        ? { "dr-207": [55.39594, 10.38831, 0], "dr-12": [56.1572, 10.2107, 0] }
        : { "dr-207": [55.39594, 10.38831, 0] };
    return route.fulfill({
      headers: { "content-type": "application/json", "cache-control": "public, max-age=600" },
      body: JSON.stringify({ format_version: 1, version: url.searchParams.get("v"), points }),
    });
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/inscriptions?age=early&view=map");
  await expect(page.locator(".map-canvas")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".map-sidebar-count")).toContainText(/finds? in view/, {
    timeout: 20_000,
  });
  const countV1Text = await page.locator(".map-sidebar-count").innerText();
  const countV1 = Number.parseInt(countV1Text.replace(/,/g, ""), 10);

  activeVersion = "cache-v2";
  await page.reload();
  await expect(page.locator(".map-canvas")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".map-sidebar-count")).toContainText(
    `${(countV1 + 1).toLocaleString("en-US")} finds in view`,
    { timeout: 20_000 },
  );
  expect(requestedPointsUrls).toContain("/map/points.json?v=cache-v1");
  expect(requestedPointsUrls).toContain("/map/points.json?v=cache-v2");
  expect(errors).toEqual([]);
});

test("hides the Map switch when map points are unavailable", async ({ page }) => {
  const errors = attachErrorCollector(page);
  await page.route("**/map/meta.json", (route) =>
    route.fulfill({
      json: { format_version: 1, version: "none", count: 0 },
    }),
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/inscriptions?age=early");
  await expect(page.locator(".inscriptions-table")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Map", exact: true })).toHaveCount(0);
  await assertNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test.describe("full-pack map checks", () => {
  test.skip(!FULL_PACK, "Requires WURDA_FULL_PACK=1 with full released packs and points.json");

  test("big map light/dark/phone screenshots, missing finds, spot click, and 4x CPU drag FPS", async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const errors = attachErrorCollector(page);

    // Desktop light, all ages.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/inscriptions?age=all&view=map");
    await expect(page.locator(".map-canvas")).toBeVisible({ timeout: 45_000 });
    await expect(page.locator(".map-sidebar-count")).toContainText(/finds in view/, {
      timeout: 45_000,
    });
    // Wait briefly for medieval deferred pack and canvas frame settle.
    await page.waitForTimeout(2500);
    await expect(page.getByRole("button", { name: /^(Play|Stop)$/ })).toHaveCount(0);
    await expect(page.locator(".map-missing-bar")).toHaveCount(0);
    await page.locator(".map-sidebar-list").evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(page.locator(".map-missing-note")).toContainText(
      /finds are not on the map, because we don't know exactly where they were found\./,
    );
    await assertNoHorizontalOverflow(page);
    await maybeShot(page, "big-map-light.png");

    // Measure 4x CPU throttled drag FPS with all ages loaded.
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const canvasBox = (await page.locator(".map-canvas").boundingBox())!;
    const cx = canvasBox.x + canvasBox.width / 2;
    const cy = canvasBox.y + canvasBox.height / 2;

    const rafStart = page.evaluate(
      () =>
        new Promise<{ frames: number; ms: number; fps: number }>((resolve) => {
          const start = performance.now();
          let frames = 0;
          function tick() {
            frames += 1;
            const elapsed = performance.now() - start;
            if (elapsed >= 1200) {
              resolve({ frames, ms: elapsed, fps: (frames * 1000) / elapsed });
              return;
            }
            requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        }),
    );

    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 1; i <= 24; i += 1) {
      await page.mouse.move(cx + Math.sin(i * 0.4) * 90, cy + Math.cos(i * 0.4) * 50, {
        steps: 2,
      });
      await page.waitForTimeout(30);
    }
    await page.mouse.up();
    const perf = await rafStart;
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    console.log(`MAP_DRAG_FPS_4X=${perf.fps.toFixed(1)} (${perf.frames} frames in ${perf.ms.toFixed(0)}ms)`);
    expect(perf.fps).toBeGreaterThanOrEqual(30);

    // Search typing does not reset map or break view.
    await page.getByLabel("Search inscriptions").fill("Lund");
    await page.waitForTimeout(200);
    await page.getByLabel("Search inscriptions").fill("");

    // Shared filters: Region, Object, More -> With photo.
    await toggleDesktopFilter(page, "Region", /^Denmark\b/, true);
    await expect(page.locator(".map-sidebar-count")).toContainText(/finds in view/, {
      timeout: 20_000,
    });
    const { dialog: objDialog } = await openFilterMenu(page, "Object");
    const runestonesBox = objDialog.getByLabel(/^Runestones\b/);
    await runestonesBox.check();
    await page.keyboard.press("Escape");
    await expect(page.locator(".map-sidebar-count")).toBeVisible();
    await toggleDesktopFilter(page, "Object", /^Runestones\b/, false);

    await toggleDesktopFilter(page, "More", /^With photo\b/, true);
    await expect(page.locator(".map-sidebar-count")).toBeVisible();
    await toggleDesktopFilter(page, "More", /^With photo\b/, false);

    await toggleDesktopFilter(page, "Region", /^Denmark\b/, false);
    await expect(page.locator(".map-sidebar-count")).toContainText(/finds in view/, {
      timeout: 20_000,
    });

    // Open missing finds list from end-of-list note and return.
    await page.locator(".map-sidebar-list").evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await page.getByRole("button", { name: "See the list" }).click();
    await expect(page.locator(".map-sidebar-count")).toContainText(/^Not on the map \(\d[\d,]*\)$/);
    await page.getByRole("button", { name: "All finds in view" }).click();
    await expect(page.locator(".map-sidebar-count")).toContainText(/finds in view/);

    // Dark desktop screenshot.
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForTimeout(300);
    await maybeShot(page, "big-map-dark.png");

    // Phone light screenshot (fresh collapsed sheet state).
    await page.setViewportSize({ width: 390, height: 664 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/inscriptions?age=all&view=map");
    await expect(page.locator(".map-canvas")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".map-sidebar-count")).toContainText(/finds in view/, {
      timeout: 30_000,
    });
    await page.waitForTimeout(800);
    await assertNoHorizontalOverflow(page);
    await maybeShot(page, "phone-map-light.png");

    expect(errors).toEqual([]);
  });

  test("steinn, harjaz, and Old English word pages show small maps and Open the map link", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ colorScheme: "light" });

    // steinn
    await page.goto("/entry/non%2Fsteinn-1");
    await expect(page.locator(".word-map-card")).toBeVisible({ timeout: 45_000 });
    await page.waitForTimeout(1500);
    await maybeShot(page, "steinn-light.png");
    await page.getByRole("link", { name: "Open the map" }).click();
    await expect(page).toHaveURL(/view=map.*word=non%2Fsteinn-1|word=non%2Fsteinn-1.*view=map/);
    await expect(page.locator(".inscriptions-word-tag")).toBeVisible({ timeout: 30_000 });

    // harjaz
    await page.goto("/entry/gem-pro%2Fharjaz-1");
    await expect(page.locator(".word-map-card")).toBeVisible({ timeout: 30_000 });

    // Old English attested word: small map, Open the map, spot tap, and removable word tag in Map and List.
    await page.goto("/entry/ang%2Ffisc-1");
    await expect(page.getByLabel("Attested in")).toContainText("OE-F-3", { timeout: 30_000 });
    await expect(page.locator(".word-map-card")).toBeVisible({ timeout: 30_000 });
    await page.getByRole("link", { name: "Open the map" }).click();
    await expect(page).toHaveURL(/view=map.*word=ang%2Ffisc-1|word=ang%2Ffisc-1.*view=map/);
    await expect(page.locator(".inscriptions-word-tag")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".map-canvas")).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(900);

    // Click the centered spot for this word and verify "All finds in view" returns.
    const box = (await page.locator(".map-canvas").boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByRole("button", { name: "All finds in view" })).toBeVisible({
      timeout: 10_000,
    });
    await page.getByRole("button", { name: "All finds in view" }).click();

    // Switch to List while word tag is set, then remove the word tag.
    await page.getByRole("button", { name: "List", exact: true }).click();
    await expect(page.locator(".inscriptions-table")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".inscriptions-word-tag")).toBeVisible();
    await page.locator(".inscriptions-word-tag-remove").click();
    await expect(page.locator(".inscriptions-word-tag")).toHaveCount(0);
    await expect(page).not.toHaveURL(/word=/);

    await assertNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });

  test("U 344 and Greenland find show Where it was found; unknown provenance has no map", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ colorScheme: "light" });

    await page.goto("/inscription/u-344");
    const whereCard = page.locator(".where-found-card");
    await expect(whereCard).toBeVisible({ timeout: 45_000 });
    await whereCard.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    await maybeShot(page, "u344-light.png");
    const nearbyText = await whereCard.innerText();
    expect(nearbyText).not.toMatch(/\b\d+\s*(km|m)\b/i);

    // GR 10 (Herjolfsnes) uses a Wikidata town/site coordinate (origin 3).
    await page.goto("/inscription/gr-10");
    const grCard = page.locator(".where-found-card");
    await expect(grCard).toBeVisible({ timeout: 30_000 });
    await expect(grCard).toContainText("placed by town or site");

    // Find an inscription without a point (dr-m1 is a coin without a find place).
    await page.goto("/inscription/dr-m1");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("DR M1", {
      timeout: 30_000,
    });
    await page.waitForTimeout(600);
    await expect(page.locator(".where-found-card")).toHaveCount(0);

    await assertNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });

  test("phone 390x664 and 390x700 (light & dark): open list rows, spot taps, Eastern Europe, no Play", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const errors = attachErrorCollector(page);

    for (const vp of [
      { width: 390, height: 664, scheme: "light" as const },
      { width: 390, height: 700, scheme: "dark" as const },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.emulateMedia({ colorScheme: vp.scheme });
      await page.goto("/inscriptions?age=all&view=map");
      await expect(page.locator(".map-canvas")).toBeVisible({ timeout: 30_000 });
      await expect(page.locator(".map-sidebar-count")).toContainText(/finds in view/, {
        timeout: 30_000,
      });
      await expect(page.getByRole("button", { name: /^(Play|Stop)$/ })).toHaveCount(0);
      await expect(page.locator(".map-missing-bar")).toHaveCount(0);

      // Open "List" and measure actually visible rows (not just DOM presence).
      const sidebar = page.getByRole("complementary", { name: "Finds on the map" });
      await sidebar.getByRole("button", { name: "List" }).click();
      await expect(page.locator(".map-sidebar-open")).toBeVisible();
      await page.waitForTimeout(250);
      const listStats = await countVisibleRows(page);
      expect(listStats.listHeight).toBeGreaterThanOrEqual(120);
      expect(listStats.visibleFullRows).toBeGreaterThanOrEqual(2);
      expect(listStats.sheetHeight).toBeLessThanOrEqual(Math.round(vp.height * 0.45) + 2);
      if (vp.width === 390 && vp.height === 700) {
        await maybeShot(page, "phone-open-list-700.png");
      }

      // Scroll the list and jump to the "not on the map" list and back.
      const scrolled = await page.locator(".map-sidebar-list").evaluate((el) => {
        el.scrollTop = 200;
        return el.scrollTop;
      });
      expect(scrolled).toBeGreaterThan(0);
      await page.locator(".map-sidebar-list").evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      const seeListBtn = page.getByRole("button", { name: "See the list" });
      await expect(seeListBtn).toBeVisible();
      await expect(page.locator(".map-missing-note")).toContainText(
        /finds are not on the map, because we don't know exactly where they were found\./,
      );
      await seeListBtn.click();
      await expect(page.locator(".map-sidebar-count")).toContainText(/^Not on the map \(\d[\d,]*\)$/);
      await page.getByRole("button", { name: "All finds in view" }).click();
      await expect(page.locator(".map-sidebar-count")).toContainText(/finds in view/);
      await sidebar.getByRole("button", { name: "Hide" }).click();
      await expect(page.locator(".map-sidebar-open")).toHaveCount(0);
      await assertNoHorizontalOverflow(page);
    }

    // Eastern Europe shows 13 finds (with Staraja Ladoga and Novgorod), and no "not on the map" note.
    await page.setViewportSize({ width: 390, height: 700 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/inscriptions?age=all&region=eastern-europe&view=map");
    await expect(page.locator(".map-sidebar-count")).toContainText("13 finds in view", {
      timeout: 30_000,
    });
    await page.waitForTimeout(500);
    await page.getByRole("complementary", { name: "Finds on the map" }).getByRole("button", { name: "List" }).click();
    await expect(page.locator(".map-sidebar-open")).toBeVisible();
    await expect(page.locator(".map-missing-note")).toHaveCount(0);
    const eeAllText = await page.locator(".map-sidebar-list").evaluate((el) => {
      el.scrollTop = 0;
      return el.textContent ?? "";
    });
    expect(eeAllText).toMatch(/Staraja Ladoga|Melnikova2001;196|NLT2004;5/);
    expect(eeAllText).toMatch(/Novgorod|Melnikova2001;251/);
    await maybeShot(page, "phone-eastern-europe-700.png");
    await page.getByRole("complementary", { name: "Finds on the map" }).getByRole("button", { name: "Hide" }).click();

    // Tap a 1-find spot (Novgorod) on phone and verify single row + note hidden + opens inscription.
    const novgorodPt = await findSpotOnCanvas(page, /Novgorod.*1 find/i, 12);
    if (novgorodPt) {
      await page.mouse.click(novgorodPt.x, novgorodPt.y);
      await expect(page.locator(".map-sidebar-open")).toBeVisible({ timeout: 10_000 });
      await expect(page.locator(".map-sidebar-count")).toContainText(/\(1\)/);
      await expect(page.locator(".map-missing-note")).toHaveCount(0);
      await page.waitForTimeout(350);
      const oneStats = await countVisibleRows(page);
      expect(oneStats.visibleFullRows).toBe(1);
      expect(oneStats.sheetHeight).toBeLessThanOrEqual(Math.round(700 * 0.45) + 2);
      await maybeShot(page, "phone-spot-1-find-700.png");
      await page.locator(".map-find-row").first().click();
      await expect(page).toHaveURL(/\/inscription\//);
    }

    // Tap a multi-find spot (Bergen, medieval Norway) on phone, verify >=2 visible rows + opens inscription.
    await page.goto("/inscriptions?age=medieval&region=norway&view=map");
    await expect(page.locator(".map-sidebar-count")).toContainText(/finds in view/, {
      timeout: 30_000,
    });
    await page.waitForTimeout(600);
    const multiPt = await findSpotOnCanvas(page, /finds/i, 16);
    expect(multiPt, "Expected to locate a multi-find spot in medieval Norway").not.toBeNull();
    await page.mouse.click(multiPt!.x, multiPt!.y);
    await expect(page.locator(".map-sidebar-open")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(".map-missing-note")).toHaveCount(0);
    await page.waitForTimeout(350);
    const multiStats = await countVisibleRows(page);
    expect(multiStats.listHeight).toBeGreaterThanOrEqual(120);
    expect(multiStats.visibleFullRows).toBeGreaterThanOrEqual(2);
    expect(multiStats.sheetHeight).toBeLessThanOrEqual(Math.round(700 * 0.45) + 2);
    await maybeShot(page, "phone-spot-multi-find-700.png");
    await page.locator(".map-find-row").first().click();
    await expect(page).toHaveURL(/\/inscription\//);

    expect(errors).toEqual([]);
  });
});
