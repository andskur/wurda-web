import { expect, test, type Page } from "@playwright/test";

export const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

export type ViewportSpec = { readonly width: number; readonly height: number };

export const COMPACT_VIEWPORTS: readonly ViewportSpec[] = [
  { width: 390, height: 664 },
  { width: 320, height: 568 },
  { width: 844, height: 390 },
];

export const WIDE_VIEWPORTS: readonly ViewportSpec[] = [
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];

export const ALL_VIEWPORTS: readonly ViewportSpec[] = [...COMPACT_VIEWPORTS, ...WIDE_VIEWPORTS];

export const GEM_PRO_PAGES = [
  "/",
  "/?q=wolf",
  "/entry",
  "/entry/gem-pro%2Fharjaz-1",
  "/name",
  "/verse",
  "/metre",
  "/inscriptions",
  "/inscription/dr-207",
  "/runes",
  "/runes/read",
  "/runes/alphabets",
  "/saved",
  "/compare?words=gem-pro/harjaz-1,gem-pro/wulfaz-1",
  "/draft",
  "/about",
  "/licences",
] as const;

export const NON_PAGES = [
  "/",
  "/entry",
  "/entry/non%2Fulfr-1",
  "/name",
  "/verse",
  "/metre",
  "/inscriptions",
  "/runes",
  "/runes/read",
  "/runes/alphabets",
  "/saved",
  "/compare?words=gem-pro/harjaz-1,gem-pro/wulfaz-1",
  "/draft",
  "/about",
  "/licences",
] as const;

export const GOT_PAGES = [
  "/",
  "/entry",
  "/entry/got%2Fwulfs-1",
  "/name",
  "/verse",
  "/metre",
  "/inscriptions",
  "/runes",
  "/runes/read",
  "/runes/alphabets",
  "/saved",
  "/compare?words=gem-pro/harjaz-1,gem-pro/wulfaz-1",
  "/draft",
  "/about",
  "/licences",
] as const;

export async function waitForPageSettled(page: Page, route: string) {
  const path = route.split("?")[0];
  if (path === "/entry" || path === "/inscriptions") {
    await expect(page.locator(".compact-source-line")).toBeVisible({ timeout: 25_000 });
  } else {
    await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 25_000 });
  }
  await expect(page.locator(".page-skeleton")).toHaveCount(0, { timeout: 25_000 });
}

export async function runViewportAudit(
  page: Page,
  lang: "gem-pro" | "non" | "got",
  sampleRoutes: readonly string[],
  viewports: readonly ViewportSpec[],
) {
  const consoleErrors: string[] = [];
  const badResponses: string[] = [];
  const pageErrors: string[] = [];
  const isDynamicSpaDoc = (rawUrl: string) => {
    try {
      const p = new URL(rawUrl).pathname;
      return p.startsWith("/entry/") || p.startsWith("/inscription/");
    } catch {
      return false;
    }
  };
  page.on("response", (res) => {
    if (res.status() < 400) return;
    if (res.status() === 404 && res.request().resourceType() === "document" && isDynamicSpaDoc(res.url())) {
      return;
    }
    badResponses.push(`${res.status()} ${res.url()}`);
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const url = msg.location().url ?? "";
    if (msg.text().includes("404 (Not Found)") && isDynamicSpaDoc(url)) {
      return;
    }
    consoleErrors.push(`${msg.text()} (${url})`);
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  await page.addInitScript((choice) => {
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
        languageChoice: choice,
      }),
    );
  }, lang);

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const isPhone = vp.width <= 600;

    for (const route of sampleRoutes) {
      await page.goto(route);
      await waitForPageSettled(page, route);

      const checks = await page.evaluate((phone) => {
        const overflowX = document.documentElement.scrollWidth - window.innerWidth;

        // Check header trigger & pill text truncation.
        const truncatedHeader: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>(
          ".header-dropdown-trigger-text, .area-pill, .mobile-area-seg",
        )) {
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          if (el.scrollWidth > el.clientWidth + 1) {
            truncatedHeader.push(
              `${el.className}:"${el.innerText.trim()}"(${el.scrollWidth}>${el.clientWidth})`,
            );
          }
        }

        // Check All words panel overlap & card containment.
        const overlapIssues: string[] = [];
        const browseAside = document.querySelector<HTMLElement>(".word-browse-aside");
        const browseContent = document.querySelector<HTMLElement>(".word-browse-content");
        if (browseAside && browseContent) {
          const ar = browseAside.getBoundingClientRect();
          const cr = browseContent.getBoundingClientRect();
          if (ar.width > 0 && cr.width > 0) {
            if (ar.height < 20) {
              overlapIssues.push(`word-browse-aside collapsed (${ar.height}px)`);
            }
            const overlapX = Math.min(ar.right, cr.right) - Math.max(ar.left, cr.left);
            const overlapY = Math.min(ar.bottom, cr.bottom) - Math.max(ar.top, cr.top);
            if (overlapX > 2 && overlapY > 2) {
              overlapIssues.push(
                `word-browse-aside overlaps word-browse-content (${overlapX.toFixed(1)}x${overlapY.toFixed(1)})`,
              );
            }
          }
        }
        const wordCard = document.querySelector<HTMLElement>(".word-list-card");
        const wordList = document.querySelector<HTMLElement>(".word-virtual-list");
        if (wordCard && wordList) {
          const cardR = wordCard.getBoundingClientRect();
          const listR = wordList.getBoundingClientRect();
          if (listR.bottom > cardR.bottom + 2) {
            overlapIssues.push(
              `word-virtual-list overflows card bottom (${listR.bottom.toFixed(1)}>${cardR.bottom.toFixed(1)})`,
            );
          }
        }

        // Check touch target sizes on phones (<= 600px).
        const smallTargets: string[] = [];
        if (phone) {
          const chipSelectors =
            ".example-btn, .name-chip, .flag-chip, .compare-chip-remove, .draft-add-btn, .tab-close, .word-alpha-btn";
          const controls = document.querySelectorAll<HTMLElement>(
            'button, input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select, textarea, a.btn-primary, a.btn-secondary, a.saved-btn, a.draft-bar-link, a.not-found-link, a.example-btn',
          );
          for (const el of controls) {
            const style = getComputedStyle(el);
            if (style.display === "none" || style.visibility === "hidden") continue;
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            // Skip inline text links styled as buttons (e.g. Zoëga "Show all", "and N more").
            if (el.classList.contains("gloss-toggle-btn")) continue;
            const isChip = el.matches(chipSelectors);
            if (isChip) {
              if (rect.width < 23.5 || rect.height < 23.5) {
                smallTargets.push(
                  `chip ${el.tagName}.${el.className} "${(el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 24)}" ${rect.width.toFixed(1)}x${rect.height.toFixed(1)}`,
                );
              }
            } else if (rect.height < 43.5) {
              smallTargets.push(
                `btn ${el.tagName}.${el.className} "${(el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 24)}" ${rect.width.toFixed(1)}x${rect.height.toFixed(1)}`,
              );
            }
          }
        }

        return { overflowX, truncatedHeader, overlapIssues, smallTargets };
      }, isPhone);

      const ctx = `[${lang} ${vp.width}x${vp.height} ${route}]`;
      expect(checks.overflowX, `${ctx} sideways scroll`).toBeLessThanOrEqual(1);
      expect(checks.truncatedHeader, `${ctx} truncated header`).toEqual([]);
      expect(checks.overlapIssues, `${ctx} overlap`).toEqual([]);
      expect(checks.smallTargets, `${ctx} small touch targets`).toEqual([]);
    }
  }

  expect(badResponses, `[${lang}] HTTP errors`).toEqual([]);
  expect(pageErrors, `[${lang}] page errors`).toEqual([]);
  expect(consoleErrors, `[${lang}] console errors`).toEqual([]);
}

export function registerLanguageViewportAudit(
  lang: "gem-pro" | "non" | "got",
  sampleRoutes: readonly string[],
  splitBySizeGroup = false,
) {
  test.describe(`multi-viewport audit (${lang})`, () => {
    test.skip(!FULL_PACK, "Runs against the released packs");
    test.setTimeout(240_000);

    if (splitBySizeGroup) {
      test(`all pages at compact sizes with stored language ${lang}`, async ({ page }) => {
        await runViewportAudit(page, lang, sampleRoutes, COMPACT_VIEWPORTS);
      });
      test(`all pages at wide sizes with stored language ${lang}`, async ({ page }) => {
        await runViewportAudit(page, lang, sampleRoutes, WIDE_VIEWPORTS);
      });
    } else {
      test(`all pages at all 5 sizes with stored language ${lang}`, async ({ page }) => {
        await runViewportAudit(page, lang, sampleRoutes, ALL_VIEWPORTS);
      });
    }
  });
}
