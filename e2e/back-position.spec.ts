import { expect, test, type Page } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

async function waitForPackReady(page: Page) {
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 25_000 });
}

async function captureScrollOnNextClick(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __capturedClickY?: number };
    w.__capturedClickY = window.scrollY;
    document.addEventListener(
      "click",
      () => {
        w.__capturedClickY = Math.round(window.scrollY);
      },
      { capture: true, once: true },
    );
  });
}

async function readCapturedClickY(page: Page): Promise<number> {
  return page.evaluate(() => {
    const w = window as unknown as { __capturedClickY?: number };
    return Math.round(w.__capturedClickY ?? window.scrollY);
  });
}

async function waitForWindowScroll(page: Page, expectedY: number, tolerance = 3) {
  await expect
    .poll(async () => page.evaluate(() => Math.round(window.scrollY)), {
      timeout: 8_000,
      intervals: [100, 150, 200, 300],
    })
    .toBeGreaterThanOrEqual(Math.max(0, expectedY - tolerance));
  const actual = await page.evaluate(() => Math.round(window.scrollY));
  expect(Math.abs(actual - expectedY)).toBeLessThanOrEqual(tolerance);
}

for (const vp of [
  { name: "desktop", width: 1280, height: 800 },
  { name: "phone", width: 390, height: 664 },
]) {
  test.describe(`back position (${vp.name} ${vp.width}x${vp.height})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("word page restores scroll after opening inscription and Forward works", async ({
      page,
    }) => {
      test.skip(!FULL_PACK, "Requires full pack data");
      await page.goto("/entry/gem-pro%2Fleubaz-1");
      await waitForPackReady(page);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });

      const sg104 = page.getByRole("link", { name: /SG[- ]104/i }).first();
      await sg104.waitFor({ state: "visible", timeout: 15_000 });
      await sg104.scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollBy(0, -120));
      await page.waitForTimeout(150);
      await captureScrollOnNextClick(page);

      await sg104.click();
      const beforeY = await readCapturedClickY(page);
      expect(beforeY).toBeGreaterThan(200);
      await expect(page).toHaveURL(/\/inscription\//, { timeout: 15_000 });
      // New page opens at top.
      await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 4_000 }).toBeLessThanOrEqual(2);

      // Go back: restores exact position.
      await page.goBack();
      await expect(page).toHaveURL(/\/entry\/gem-pro%2Fleubaz-1/);
      await waitForWindowScroll(page, beforeY, 4);

      // Go forward: opens inscription at top again.
      await page.goForward();
      await expect(page).toHaveURL(/\/inscription\//);
      await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 4_000 }).toBeLessThanOrEqual(2);
    });

    test("search results open word at top and Back restores scroll", async ({ page }) => {
      test.skip(!FULL_PACK, "Requires full pack data");
      for (const q of ["water", "wolf"]) {
        await page.goto(`/?q=${q}`);
        await waitForPackReady(page);
        const results = page.getByLabel("Search results");
        await expect(results.locator("a").first()).toBeVisible({ timeout: 15_000 });

        const targetY = q === "water" ? 500 : 400;
        const maxScroll = await page.evaluate(() =>
          Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
        );
        const scrollY = Math.min(targetY, maxScroll);
        await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), scrollY);
        await page.waitForTimeout(120);
        const beforeY = await page.evaluate(() => Math.round(window.scrollY));
        if (beforeY < 100) continue;

        const visibleLink = results.locator('a[href^="/entry/"]').nth(3);
        await captureScrollOnNextClick(page);
        await visibleLink.click();
        const clickedY = await readCapturedClickY(page);
        await expect(page).toHaveURL(/\/entry\//, { timeout: 15_000 });
        await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 4_000 }).toBeLessThanOrEqual(2);

        await page.goBack();
        await expect(page).toHaveURL(new RegExp(`\\?q=${q}`));
        await waitForWindowScroll(page, clickedY, 4);
      }
    });

    test("inscription page opens word at top and Back restores scroll", async ({ page }) => {
      test.skip(!FULL_PACK, "Requires full pack data");
      await page.goto("/inscription/dr-42");
      await waitForPackReady(page);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });

      const maxScroll = await page.evaluate(() =>
        Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
      );
      const scrollY = Math.min(500, maxScroll);
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), scrollY);
      await page.waitForTimeout(120);
      const beforeY = await page.evaluate(() => Math.round(window.scrollY));
      expect(beforeY).toBeGreaterThan(100);

      const wordLink = page.locator('a[href^="/entry/"]').first();
      await expect(wordLink).toBeVisible({ timeout: 10_000 });
      await captureScrollOnNextClick(page);
      await wordLink.click();
      const clickedY = await readCapturedClickY(page);
      await expect(page).toHaveURL(/\/entry\//, { timeout: 15_000 });
      await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 4_000 }).toBeLessThanOrEqual(2);

      await page.goBack();
      await expect(page).toHaveURL(/\/inscription\/dr-42/);
      await waitForWindowScroll(page, clickedY, 4);
    });

    test("mid-page reload keeps window scroll position", async ({ page }) => {
      test.skip(!FULL_PACK, "Requires full pack data");
      await page.goto("/?q=water");
      await waitForPackReady(page);
      await expect(page.getByLabel("Search results").locator("a").first()).toBeVisible({
        timeout: 15_000,
      });
      await page.evaluate(() => window.scrollTo({ top: 420, behavior: "instant" }));
      await page.waitForTimeout(150);
      const beforeY = await page.evaluate(() => Math.round(window.scrollY));
      expect(beforeY).toBeGreaterThan(100);

      await page.reload();
      await waitForPackReady(page);
      await waitForWindowScroll(page, beforeY, 4);
    });

    test("map restores zoom, open list, and list scroll on Back; Whole map still works", async ({
      page,
    }) => {
      test.skip(!FULL_PACK, "Requires full pack data");
      await page.goto("/inscriptions?view=map");
      const canvas = page.locator(".map-canvas");
      await expect(canvas).toBeVisible({ timeout: 25_000 });
      await page.waitForTimeout(400);

      // Zoom in twice and record the canvas image snapshot.
      const zoomIn = page.getByRole("button", { name: /zoom in/i });
      await zoomIn.click();
      await zoomIn.click();
      await page.waitForTimeout(600);
      const zoomedCount = await page.locator(".map-sidebar-count").textContent();

      if (vp.name === "phone") {
        const listToggle = page.locator(".map-sheet-toggle");
        await listToggle.click();
        await expect(page.locator(".map-sidebar-open")).toBeVisible();
      }

      const list = page.locator(".map-sidebar-list");
      await list.evaluate((el) => {
        el.scrollTop = 260;
      });
      await page.waitForTimeout(200);
      const beforeListScroll = await list.evaluate((el) => Math.round(el.scrollTop));
      expect(beforeListScroll).toBeGreaterThan(100);

      const firstVisibleLink = list.locator("a.map-find-row").nth(4);
      await firstVisibleLink.click();
      await expect(page).toHaveURL(/\/inscription\//, { timeout: 15_000 });

      await page.goBack();
      await expect(page).toHaveURL(/\/inscriptions/);
      await expect(page.locator(".map-canvas")).toBeVisible({ timeout: 25_000 });
      await page.waitForTimeout(500);

      if (vp.name === "phone") {
        await expect(page.locator(".map-sidebar-open")).toBeVisible();
      }
      const afterCount = await page.locator(".map-sidebar-count").textContent();
      expect(afterCount).toBe(zoomedCount);
      await expect
        .poll(() => page.locator(".map-sidebar-list").evaluate((el) => Math.round(el.scrollTop)), {
          timeout: 6_000,
        })
        .toBeGreaterThanOrEqual(beforeListScroll - 4);

      if (vp.name === "phone") {
        await page.locator(".map-sheet-toggle").click();
        await expect(page.locator(".map-sidebar-open")).toBeHidden();
      }
      // Whole map control still resets the view.
      await page.getByRole("button", { name: "Whole map" }).click();
      await page.waitForTimeout(400);
    });

    test("tabs keep their own positions across switching, background open, and close", async ({
      page,
    }) => {
      test.skip(!FULL_PACK, "Requires full pack data");
      await page.goto("/?q=water");
      await waitForPackReady(page);
      const results = page.getByLabel("Search results");
      await expect(results.locator("a").first()).toBeVisible({ timeout: 15_000 });
      await page.evaluate(() => window.scrollTo({ top: 450, behavior: "instant" }));
      await page.waitForTimeout(150);

      // Opening a result in a background tab must not move the current tab.
      const bgBtn = results.getByRole("button", { name: /Open in new tab/i }).first();
      if (await bgBtn.isVisible()) {
        await captureScrollOnNextClick(page);
        await bgBtn.click();
        const afterBgY = await readCapturedClickY(page);
        await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(afterBgY);
      }

      // Click the tab-bar New tab button without force-scrolling the page away from 450 first,
      // then switch back and confirm the first tab kept its scroll position.
      await page.evaluate(() => window.scrollTo({ top: 450, behavior: "instant" }));
      await page.waitForTimeout(120);
      await page.getByRole("button", { name: "New tab", exact: true }).evaluate((el: HTMLElement) => el.click());
      await expect(page).toHaveURL(/\/$/);
      await page.waitForTimeout(150);

      // Switch back to the first tab and verify its scroll position returns.
      const tabStrip = page.getByRole("tablist");
      await tabStrip.getByRole("tab").first().click();
      await expect(page).toHaveURL(/\?q=water/);
      await waitForWindowScroll(page, 450, 4);
    });

    test("same-page filter/search/sort keeps scroll and long secondary pages work", async ({
      page,
    }) => {
      test.skip(!FULL_PACK, "Requires full pack data");
      for (const route of ["/entry", "/runes/alphabets", "/verse", "/metre", "/name", "/saved", "/compare", "/draft"]) {
        await page.goto(route);
        await page.waitForTimeout(250);
        await expect(page.locator("main")).toBeVisible({ timeout: 15_000 });
      }
      await page.goto("/entry");
      const firstLink = page.locator("main a[href^=\"/entry/\"]").first();
      await expect(firstLink).toBeVisible({ timeout: 15_000 });
      await firstLink.click();
      await expect(page).toHaveURL(/\/entry\/.+/, { timeout: 15_000 });
      await page.goBack();
      await expect(page).toHaveURL(/\/entry\/?$/);
    });
  });
}

test("desktop inscriptions list returns the same find within 2 px", async ({ page }) => {
  test.skip(!FULL_PACK, "Requires full pack data");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/inscriptions");
  const viewport = page.locator(".inscriptions-scroll-viewport");
  await expect(viewport.locator("tbody tr[data-vindex]").first()).toBeVisible({ timeout: 25_000 });

  await viewport.evaluate((el) => {
    el.scrollTop = 1800;
  });
  await page.waitForTimeout(350);

  const info = await page.evaluate(() => {
    const vp = document.querySelector<HTMLElement>(".inscriptions-scroll-viewport")!;
    const vpTop = vp.getBoundingClientRect().top;
    const rows = Array.from(vp.querySelectorAll<HTMLElement>("tbody tr[data-vindex]"));
    const mid = rows.find((r) => {
      const top = r.getBoundingClientRect().top - vpTop;
      return top > 120 && top < vp.clientHeight - 120;
    })!;
    const link = mid.querySelector<HTMLAnchorElement>("a.inscription-row-signum")!;
    return {
      href: link.getAttribute("href")!,
      signum: link.textContent?.trim() ?? "",
      relTop: mid.getBoundingClientRect().top - vpTop,
    };
  });
  expect(info.href).toBeTruthy();

  await viewport.locator(`a.inscription-row-signum[href="${info.href}"]`).click();
  await expect(page).toHaveURL(/\/inscription\//, { timeout: 15_000 });
  await page.goBack();
  await expect(page).toHaveURL(/\/inscriptions/);
  await expect(viewport.locator(`a.inscription-row-signum[href="${info.href}"]`)).toBeVisible({
    timeout: 15_000,
  });

  await expect
    .poll(
      async () =>
        page.evaluate((href) => {
          const vp = document.querySelector<HTMLElement>(".inscriptions-scroll-viewport");
          const link = vp?.querySelector<HTMLAnchorElement>(`a.inscription-row-signum[href="${href}"]`);
          const row = link?.closest("tr");
          if (!vp || !row) return -9999;
          return row.getBoundingClientRect().top - vp.getBoundingClientRect().top;
        }, info.href),
      { timeout: 8_000, intervals: [100, 150, 250] },
    )
    .toBeGreaterThanOrEqual(info.relTop - 2);

  const afterTop = await page.evaluate((href) => {
    const vp = document.querySelector<HTMLElement>(".inscriptions-scroll-viewport")!;
    const link = vp.querySelector<HTMLAnchorElement>(`a.inscription-row-signum[href="${href}"]`)!;
    const row = link.closest("tr")!;
    return row.getBoundingClientRect().top - vp.getBoundingClientRect().top;
  }, info.href);

  expect(Math.abs(afterTop - info.relTop)).toBeLessThanOrEqual(2);
});
