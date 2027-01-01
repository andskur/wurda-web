import fs from "node:fs";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const SCREENSHOT_DIR = process.env.WURDA_SCREENSHOT_DIR;

async function waitForPackReady(page: Page) {
  const path = new URL(page.url()).pathname.replace(/\/+$/, "") || "/";
  if (path === "/entry" || path === "/inscriptions") {
    await expect(page.locator(".compact-source-line")).toBeVisible({ timeout: 15_000 });
  } else {
    await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
    await expect(page.locator("footer")).toContainText(/CC BY-SA/i);
  }
  await expect(page.locator("[data-prerender='true']")).toHaveCount(0, { timeout: 15_000 });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

async function assertNoContrastViolations(page: Page, viewName: string, scheme: "light" | "dark") {
  const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
  const details = results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    nodes: v.nodes.map((n) => ({
      target: n.target,
      summary: n.failureSummary,
    })),
  }));
  expect(
    results.violations,
    `axe color-contrast violations on ${viewName} (${scheme}):\n${JSON.stringify(details, null, 2)}`,
  ).toHaveLength(0);
}

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

async function compareOrCapture(
  page: Page,
  viewName: string,
  scheme: "light" | "dark",
  fullPage = true,
) {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  if (SCREENSHOT_DIR) {
    const outDir = path.join(SCREENSHOT_DIR, scheme);
    fs.mkdirSync(outDir, { recursive: true });
    await page.screenshot({ path: path.join(outDir, `${viewName}.png`), fullPage });
    return;
  }
  if (FULL_PACK) {
    return;
  }
  await expect(page).toHaveScreenshot([scheme, `${viewName}.png`], {
    fullPage,
    maxDiffPixelRatio: 0.02,
  });
}

interface ViewSpec {
  name: string;
  fullPage?: boolean;
  open: (page: Page) => Promise<void>;
}

const VIEWS: ViewSpec[] = [
  {
    name: "search-empty",
    open: async (page) => {
      await page.goto("/");
      await waitForPackReady(page);
      await expect(page.getByRole("region", { name: "By meaning" })).toBeVisible();
    },
  },
  {
    name: "search",
    open: async (page) => {
      await page.goto("/?q=wolf");
      await waitForPackReady(page);
      await expect(page.getByLabel("Search results")).toBeVisible();
    },
  },
  {
    name: "search-no-results",
    open: async (page) => {
      const q = FULL_PACK ? "wulfs" : "wulfx";
      await page.goto(`/?q=${q}`);
      await waitForPackReady(page);
      await expect(page.getByRole("region", { name: "No results" })).toBeVisible();
      await expect(page.getByLabel("Close words")).toBeVisible();
    },
  },
  {
    name: "entry",
    open: async (page) => {
      await page.goto("/entry/gem-pro%2Fwulfaz-1");
      await waitForPackReady(page);
      await expect(page.getByRole("heading", { level: 1 })).toContainText("wulfaz");
    },
  },
  {
    name: "entry-browse",
    fullPage: false,
    open: async (page) => {
      await page.goto("/entry");
      await waitForPackReady(page);
      await expect(page.locator(".word-browse-title")).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Jump to letter" })).toBeVisible();
    },
  },
  {
    name: "entry-harjaz",
    open: async (page) => {
      await page.goto("/entry/gem-pro%2Fharjaz-1");
      await waitForPackReady(page);
      await expect(page.getByRole("heading", { level: 1 })).toContainText("harjaz");
      await expect(page.getByLabel("Attested in")).toBeVisible();
    },
  },
  {
    name: "inscriptions",
    open: async (page) => {
      await page.goto("/inscriptions");
      await waitForPackReady(page);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Inscriptions");
    },
  },
  {
    name: "inscription-dr-207",
    open: async (page) => {
      await page.goto("/inscription/dr-207");
      await waitForPackReady(page);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("DR 207");
    },
  },
  {
    name: "runes-empty",
    open: async (page) => {
      await page.goto("/runes/alphabets");
      await waitForPackReady(page);
      await expect(page.getByLabel("Elder Futhark (G 88 Kylver order)")).toBeVisible();
    },
  },
  {
    name: "runes",
    open: async (page) => {
      await page.goto("/runes?write=gem-pro%2Fwulfaz-1");
      await waitForPackReady(page);
      await expect(page.getByLabel("Runes output").or(page.locator(".runes-output-panel")).first()).toBeVisible();
    },
  },
  {
    name: "verse-empty",
    open: async (page) => {
      await page.goto("/verse");
      await waitForPackReady(page);
      await expect(page.getByRole("region", { name: "Easy to rhyme" })).toBeVisible();
    },
  },
  {
    name: "verse",
    open: async (page) => {
      await page.goto("/verse");
      await waitForPackReady(page);
      const wordInput = page.getByLabel(/word/i).first();
      if (await wordInput.isVisible()) {
        await wordInput.fill("wulfaz");
        const submit = page.getByRole("button", { name: /find|search|go/i }).first();
        if (await submit.isVisible()) {
          await submit.click();
          await expect(page.locator(".verse-grid").or(page.locator(".verse-empty")).first()).toBeVisible();
        }
      }
    },
  },
  {
    name: "metre-empty",
    open: async (page) => {
      await page.goto("/metre");
      await waitForPackReady(page);
      await expect(page.getByRole("region", { name: "Example texts" })).toBeVisible();
    },
  },
  {
    name: "metre",
    open: async (page) => {
      await page.goto("/metre");
      await waitForPackReady(page);
      await page.getByLabel("Example texts").getByRole("button", { name: /Gallehus horn/i }).click();
      await expect(
        page.locator('[data-metre-id="germanic_long_line"] .metre-verdict'),
      ).toHaveText("Fits");
    },
  },
  {
    name: "name",
    open: async (page) => {
      await page.goto("/name");
      await waitForPackReady(page);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Names");
      const unavailable = page.getByLabel("Name builder unavailable");
      if (await unavailable.isVisible()) {
        // Format 2.0 full pack lacks NAME_ELEMENTS; still audit contrast on the unavailable state.
        return;
      }
      await page.getByLabel("First element").fill("hlewaz");
      await page.getByLabel("Second element").fill("gastiz");
      await page.getByRole("button", { name: "Build name" }).click();
      await expect(page.getByLabel("Name result")).toBeVisible();
    },
  },
  {
    name: "saved",
    open: async (page) => {
      await page.goto("/saved");
      await waitForPackReady(page);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Saved");
    },
  },
  {
    name: "compare",
    open: async (page) => {
      await page.goto("/compare?words=harjaz,wulfaz");
      await waitForPackReady(page);
      await expect(page.getByLabel("Comparison table")).toBeVisible();
    },
  },
  {
    name: "draft",
    open: async (page) => {
      await page.goto("/draft");
      await waitForPackReady(page);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Draft inscription");
      await page.getByLabel("Name or word not in dictionary").fill("harjaz");
      await page.getByRole("button", { name: "Add word" }).click();
      await expect(page.getByLabel("Draft words")).toContainText("harjaz");
    },
  },
  {
    name: "about",
    open: async (page) => {
      await page.goto("/about");
      await waitForPackReady(page);
      await expect(page.getByRole("heading", { level: 1 }).or(page.locator(".about-page")).first()).toBeVisible();
    },
  },
  {
    name: "licences",
    fullPage: false,
    open: async (page) => {
      await page.goto("/licences");
      await waitForPackReady(page);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Licences and third-party notices",
      );
    },
  },
  {
    name: "not-found",
    open: async (page) => {
      await page.goto("/this-page-does-not-exist");
      await waitForPackReady(page);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
    },
  },
];

test("CSS tokens switch cleanly across media preference and data-theme overrides", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/about");
  await waitForPackReady(page);

  const readColors = () =>
    page.evaluate(() => {
      const s = getComputedStyle(document.documentElement);
      return {
        colorScheme: s.colorScheme,
        bgPage: s.getPropertyValue("--wurda-color-bg-page").trim().toLowerCase(),
        textPrimary: s.getPropertyValue("--wurda-color-text-primary").trim().toLowerCase(),
        accent: s.getPropertyValue("--wurda-color-accent").trim().toLowerCase(),
        runePanelBg: s.getPropertyValue("--wurda-color-rune-panel-bg").trim().toLowerCase(),
      };
    });

  expect(await readColors()).toEqual({
    colorScheme: "light dark",
    bgPage: "#f6f4ef",
    textPrimary: "#1e1d1a",
    accent: "#9a3324",
    runePanelBg: "#1e1d1a",
  });

  await page.emulateMedia({ colorScheme: "dark" });
  expect(await readColors()).toEqual({
    colorScheme: "light dark",
    bgPage: "#161513",
    textPrimary: "#efebe3",
    accent: "#e08a72",
    runePanelBg: "#0e0d0b",
  });

  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  expect((await readColors()).bgPage).toBe("#f6f4ef");

  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  expect((await readColors()).bgPage).toBe("#161513");
});

for (const scheme of ["light", "dark"] as const) {
  test(`all views pass axe color-contrast in ${scheme} theme`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.clock.setFixedTime(new Date("2026-12-21T12:00:00Z"));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });

    for (const view of VIEWS) {
      await view.open(page);
      await assertNoContrastViolations(page, view.name, scheme);
      await compareOrCapture(page, view.name, scheme, view.fullPage ?? true);
    }
  });
}
