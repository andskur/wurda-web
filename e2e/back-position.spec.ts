import { expect, test, type Page } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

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

async function waitForWindowScroll(page: Page, expectedY: number, tolerance = 4) {
  await expect
    .poll(
      async () => {
        const y = await page.evaluate(() => Math.round(window.scrollY));
        return Math.abs(y - expectedY);
      },
      { timeout: 8_000, intervals: [50, 100, 150, 250] },
    )
    .toBeLessThanOrEqual(tolerance);
}

async function waitForWindowScrollSettled(page: Page, minY = 0) {
  let prev = -1;
  await expect
    .poll(
      async () => {
        const cur = await page.evaluate(() => Math.round(window.scrollY));
        const settled = cur === prev && cur >= minY;
        prev = cur;
        return settled;
      },
      { timeout: 4_000, intervals: [80, 100, 150] },
    )
    .toBe(true);
}

interface CameraAttrs {
  zoom: number;
  cx: number;
  cy: number;
}

async function readCameraAttrs(page: Page): Promise<CameraAttrs> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const el = document.querySelector<HTMLElement>(".map-canvas");
          return Boolean(el?.dataset.cameraZoom && el?.dataset.cameraCx && el?.dataset.cameraCy);
        }),
      { timeout: 15_000, intervals: [50, 100, 150] },
    )
    .toBe(true);
  return page.evaluate(() => {
    const el = document.querySelector<HTMLElement>(".map-canvas")!;
    return {
      zoom: Number(el.dataset.cameraZoom),
      cx: Number(el.dataset.cameraCx),
      cy: Number(el.dataset.cameraCy),
    };
  });
}

async function waitForCameraSettled(page: Page): Promise<CameraAttrs> {
  let prev: CameraAttrs | null = null;
  await expect
    .poll(
      async () => {
        const cur = await readCameraAttrs(page);
        const same =
          prev !== null &&
          Math.abs(cur.zoom - prev.zoom) < 0.001 &&
          Math.abs(cur.cx - prev.cx) < 0.5 &&
          Math.abs(cur.cy - prev.cy) < 0.5;
        prev = cur;
        return same;
      },
      { timeout: 6_000, intervals: [80, 120, 160] },
    )
    .toBe(true);
  return prev!;
}

async function waitForCameraMatch(page: Page, expected: CameraAttrs) {
  await expect
    .poll(
      async () => {
        const cur = await readCameraAttrs(page);
        return (
          Math.abs(cur.zoom - expected.zoom) <= 0.02 &&
          Math.abs(cur.cx - expected.cx) <= 2 &&
          Math.abs(cur.cy - expected.cy) <= 2
        );
      },
      { timeout: 6_000, intervals: [60, 100, 150] },
    )
    .toBe(true);
}

// ---------------------------------------------------------------------------
// Core tests: run on BOTH the fixture pack and the full released packs.
// ---------------------------------------------------------------------------

test.describe("back position core (fixture + full)", () => {
  test("fresh page load in the same tab does not reuse previous page scroll", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto("/?q=a");
    await waitForPackReady(page);
    await expect(page.getByLabel("Search results").locator("a").first()).toBeVisible({
      timeout: 15_000,
    });

    await page.evaluate(() => window.scrollTo({ top: 420, behavior: "instant" }));
    await waitForWindowScrollSettled(page, 100);
    // Flush debounced storage write before a full document load.
    await expect
      .poll(() =>
        page.evaluate(() => window.sessionStorage.getItem("wurda.history.scroll.v1") ?? ""),
      )
      .not.toBe("");

    await page.goto("/entry/gem-pro%2Fswerda-1");
    await waitForPackReady(page);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 4_000 })
      .toBeLessThanOrEqual(2);
  });

  test("search results open word at top, Back restores scroll, reload keeps scroll", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto("/?q=a");
    await waitForPackReady(page);
    const results = page.getByLabel("Search results");
    await expect(results.locator("a").first()).toBeVisible({ timeout: 15_000 });

    const maxScroll = await page.evaluate(() =>
      Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
    );
    const targetY = Math.min(360, maxScroll);
    expect(targetY).toBeGreaterThan(80);
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), targetY);
    await waitForWindowScrollSettled(page, 80);

    const visibleLink = results.locator('a[href^="/entry/"]').nth(2);
    await captureScrollOnNextClick(page);
    await visibleLink.click();
    const clickedY = await readCapturedClickY(page);
    await expect(page).toHaveURL(/\/entry\//, { timeout: 15_000 });
    await expect
      .poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 4_000 })
      .toBeLessThanOrEqual(2);

    await page.goBack();
    await expect(page).toHaveURL(/\?q=a/);
    await waitForWindowScroll(page, clickedY, 4);

    // Mid-page reload keeps window scroll position.
    await page.reload();
    await waitForPackReady(page);
    await waitForWindowScroll(page, clickedY, 4);
  });

  test("Back to a hash URL without saved scroll lands at the hash anchor", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.addInitScript(() => {
      const addAnchor = () => {
        if (document.getElementById("hash-probe")) return;
        const main = document.getElementById("main-content");
        if (!main) return;
        const spacer = document.createElement("div");
        spacer.style.height = "900px";
        const anchor = document.createElement("h2");
        anchor.id = "hash-probe";
        anchor.textContent = "Hash Probe";
        anchor.style.marginBottom = "900px";
        main.append(spacer, anchor);
      };
      document.addEventListener("DOMContentLoaded", () => {
        addAnchor();
        new MutationObserver(addAnchor).observe(document.documentElement, {
          childList: true,
          subtree: true,
        });
      });
    });
    await page.goto("/?q=a#hash-probe");
    await waitForPackReady(page);
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const el = document.getElementById("hash-probe");
            if (!el) return 9999;
            return Math.abs(el.getBoundingClientRect().top);
          }),
        { timeout: 6_000, intervals: [50, 100, 150] },
      )
      .toBeLessThanOrEqual(40);

    // Navigate away, clear saved scroll, and reload so both memory and sessionStorage
    // have no saved offset for the hash entry when pressing Back.
    await page.getByRole("link", { name: "About", exact: true }).first().click();
    await expect(page).toHaveURL(/\/about/);
    await page.evaluate(() => {
      window.sessionStorage.removeItem("wurda.history.scroll.v1");
    });
    await page.reload();
    await waitForPackReady(page);

    await page.goBack();
    await expect(page).toHaveURL(/#hash-probe$/);
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const el = document.getElementById("hash-probe");
            if (!el) return 9999;
            return Math.abs(el.getBoundingClientRect().top);
          }),
        { timeout: 6_000, intervals: [50, 100, 150] },
      )
      .toBeLessThanOrEqual(40);
  });

  test("same-page filter toggle keeps window scroll position", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto("/?q=a");
    await waitForPackReady(page);
    await expect(page.getByLabel("Search results").locator("a").first()).toBeVisible({
      timeout: 15_000,
    });

    const maxScroll = await page.evaluate(() =>
      Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
    );
    const targetY = Math.min(260, maxScroll);
    expect(targetY).toBeGreaterThan(80);
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), targetY);
    await waitForWindowScrollSettled(page, 80);
    const beforeWindowY = await page.evaluate(() => Math.round(window.scrollY));

    // Toggle a same-page filter/sort control without leaving the pathname.
    const filterToggle = page
      .locator('button[aria-pressed], input[type="checkbox"]')
      .first();
    if (await filterToggle.isVisible()) {
      await filterToggle.evaluate((el: HTMLElement) => el.click());
    } else {
      const sortSel = page.locator("select").first();
      if (await sortSel.isVisible()) {
        const cur = await sortSel.inputValue();
        const opts = await sortSel.locator("option").evaluateAll((els) =>
          els.map((o) => (o as HTMLOptionElement).value),
        );
        const next = opts.find((v) => v !== cur);
        if (next) await sortSel.selectOption(next);
      }
    }

    await expect(page).toHaveURL(/^\S+\/\?q=a/);
    await waitForWindowScroll(page, beforeWindowY, 4);
  });

  test("unreachable scroll target after taller resize clamps and clears overflow-anchor", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 420 });
    await page.goto("/?q=a");
    await waitForPackReady(page);
    const results = page.getByLabel("Search results");
    await expect(results.locator("a").first()).toBeVisible({ timeout: 15_000 });

    const bottomY = await page.evaluate(() =>
      Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
    );
    expect(bottomY).toBeGreaterThan(200);
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), bottomY);
    await waitForWindowScrollSettled(page, 150);

    await results.locator('a[href^="/entry/"]').first().click();
    await expect(page).toHaveURL(/\/entry\//, { timeout: 15_000 });

    // Make the viewport much taller so the old scrollY exceeds the new maxScroll.
    await page.setViewportSize({ width: 1280, height: 1400 });
    await page.goBack();
    await expect(page).toHaveURL(/\?q=a/);

    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
            return Math.abs(window.scrollY - maxY);
          }),
        { timeout: 6_000, intervals: [100, 200] },
      )
      .toBeLessThanOrEqual(4);

    // Wait for the safety release of overflow-anchor: none (2.5 s max) and verify user scrolling works.
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.overflowAnchor), {
        timeout: 4_000,
        intervals: [100, 250],
      })
      .not.toBe("none");

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await waitForWindowScroll(page, 0, 2);
  });

  test("map restores camera across Back and Forward between age filters", async ({ page }) => {
    if (!FULL_PACK) await serveFixtureMapData(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/inscriptions?view=map");
    await expect(page.locator(".map-canvas")).toBeVisible({ timeout: 25_000 });

    await waitForCameraSettled(page);
    await page.getByRole("button", { name: /zoom in/i }).click();
    const camEarly = await waitForCameraSettled(page);

    // Switch age filter (pushes a new history entry while map pane stays mounted).
    const allChip = page.getByRole("button", { name: /All ages|Anglo-Saxon/i }).first();
    await allChip.click();
    await waitForCameraSettled(page);
    await page.getByRole("button", { name: /zoom in/i }).click();
    await page.getByRole("button", { name: /zoom in/i }).click();
    await page.getByRole("button", { name: /zoom in/i }).click();
    const camSecond = await waitForCameraSettled(page);
    expect(Math.abs(camSecond.zoom - camEarly.zoom)).toBeGreaterThan(0.05);

    // Back returns to the first filter's exact camera instead of refitting.
    await page.goBack();
    await waitForCameraMatch(page, camEarly);

    // Forward returns to the second filter's exact camera.
    await page.goForward();
    await waitForCameraMatch(page, camSecond);
  });

  test("tabs keep their own positions across switching and background open", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto("/?q=a");
    await waitForPackReady(page);
    const results = page.getByLabel("Search results");
    await expect(results.locator("a").first()).toBeVisible({ timeout: 15_000 });
    await page.evaluate(() => window.scrollTo({ top: 320, behavior: "instant" }));
    await waitForWindowScrollSettled(page, 100);

    // Opening a result in a background tab must not move the current tab.
    const bgBtn = results.getByRole("button", { name: /Open .* in new tab/i }).first();
    if (await bgBtn.isVisible()) {
      await captureScrollOnNextClick(page);
      await bgBtn.click();
      const afterBgY = await readCapturedClickY(page);
      await waitForWindowScroll(page, afterBgY, 2);
    }

    await page.evaluate(() => window.scrollTo({ top: 320, behavior: "instant" }));
    await waitForWindowScrollSettled(page, 100);
    await page
      .getByRole("button", { name: "New tab", exact: true })
      .evaluate((el: HTMLElement) => el.click());
    await expect(page).toHaveURL(/\/$/);

    await page.getByRole("tablist").getByRole("tab").first().click();
    await expect(page).toHaveURL(/\?q=a/);
    await waitForWindowScroll(page, 320, 4);
  });
});

// ---------------------------------------------------------------------------
// Full-pack tests: verify real released data (long words, dr-42, full map).
// ---------------------------------------------------------------------------

for (const vp of [
  { name: "desktop", width: 1280, height: 800 },
  { name: "phone", width: 390, height: 664 },
]) {
  test.describe(`back position full pack (${vp.name} ${vp.width}x${vp.height})`, () => {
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
      await waitForWindowScrollSettled(page, 100);
      await captureScrollOnNextClick(page);

      await sg104.click();
      const beforeY = await readCapturedClickY(page);
      expect(beforeY).toBeGreaterThan(200);
      await expect(page).toHaveURL(/\/inscription\//, { timeout: 15_000 });
      await expect
        .poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 4_000 })
        .toBeLessThanOrEqual(2);

      await page.goBack();
      await expect(page).toHaveURL(/\/entry\/gem-pro%2Fleubaz-1/);
      await waitForWindowScroll(page, beforeY, 4);

      await page.goForward();
      await expect(page).toHaveURL(/\/inscription\//);
      await expect
        .poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 4_000 })
        .toBeLessThanOrEqual(2);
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
      await waitForWindowScrollSettled(page, 100);

      const wordLink = page.locator('a[href^="/entry/"]').first();
      await expect(wordLink).toBeVisible({ timeout: 10_000 });
      await captureScrollOnNextClick(page);
      await wordLink.click();
      const clickedY = await readCapturedClickY(page);
      await expect(page).toHaveURL(/\/entry\//, { timeout: 15_000 });
      await expect
        .poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 4_000 })
        .toBeLessThanOrEqual(2);

      await page.goBack();
      await expect(page).toHaveURL(/\/inscription\/dr-42/);
      await waitForWindowScroll(page, clickedY, 4);
    });

    test("map restores exact zoom, open list, and list scroll on Back; Whole map still works", async ({
      page,
    }) => {
      test.skip(!FULL_PACK, "Requires full pack data");
      await page.goto("/inscriptions?view=map");
      await expect(page.locator(".map-canvas")).toBeVisible({ timeout: 25_000 });
      await waitForCameraSettled(page);

      const zoomIn = page.getByRole("button", { name: /zoom in/i });
      await zoomIn.click();
      await zoomIn.click();
      const zoomedCam = await waitForCameraSettled(page);

      if (vp.name === "phone") {
        await page.locator(".map-sheet-toggle").click();
        await expect(page.locator(".map-sidebar-open")).toBeVisible();
      }

      const list = page.locator(".map-sidebar-list");
      const beforeListScroll = await list.evaluate((el) => {
        el.scrollTop = 260;
        return Math.round(el.scrollTop);
      });
      expect(beforeListScroll).toBeGreaterThan(100);

      await list.locator("a.map-find-row").nth(4).click();
      await expect(page).toHaveURL(/\/inscription\//, { timeout: 15_000 });

      await page.goBack();
      await expect(page).toHaveURL(/\/inscriptions/);
      await waitForCameraMatch(page, zoomedCam);

      if (vp.name === "phone") {
        await expect(page.locator(".map-sidebar-open")).toBeVisible();
      }
      await expect
        .poll(() => page.locator(".map-sidebar-list").evaluate((el) => Math.round(el.scrollTop)), {
          timeout: 6_000,
        })
        .toBeGreaterThanOrEqual(beforeListScroll - 4);

      if (vp.name === "phone") {
        await page.locator(".map-sheet-toggle").click();
        await expect(page.locator(".map-sidebar-open")).toBeHidden();
      }
      await page.getByRole("button", { name: "Whole map" }).click();
      const resetCam = await waitForCameraSettled(page);
      expect(resetCam.zoom).toBeLessThan(zoomedCam.zoom);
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
  await expect
    .poll(() => viewport.evaluate((el) => Math.round(el.scrollTop)), { timeout: 4_000 })
    .toBeGreaterThan(1000);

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
          if (!vp || !row) return 9999;
          return Math.abs(row.getBoundingClientRect().top - vp.getBoundingClientRect().top);
        }, info.href),
      { timeout: 8_000, intervals: [80, 120, 200] },
    )
    .toBeGreaterThanOrEqual(0);

  await expect
    .poll(
      async () =>
        page.evaluate(
          ({ href, expected }) => {
            const vp = document.querySelector<HTMLElement>(".inscriptions-scroll-viewport");
            const link = vp?.querySelector<HTMLAnchorElement>(`a.inscription-row-signum[href="${href}"]`);
            const row = link?.closest("tr");
            if (!vp || !row) return 9999;
            return Math.abs(row.getBoundingClientRect().top - vp.getBoundingClientRect().top - expected);
          },
          { href: info.href, expected: info.relTop },
        ),
      { timeout: 8_000, intervals: [80, 120, 200] },
    )
    .toBeLessThanOrEqual(2);
});
