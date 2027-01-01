import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function waitForPackReady(page: Page) {
  await expect(page.locator(".footer-meta")).toContainText(/entries/, { timeout: 30_000 });
}

test("tab strip opens, switches, closes, persists across reload, and isolates two windows", async ({
  context,
}) => {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/?q=swerdą");
  await waitForPackReady(page);

  // Search results render with an "Open in new tab" button and a normal Link.
  const openBtn = page.getByRole("button", { name: /Open .* in new tab/i }).first();
  await expect(openBtn).toBeVisible();
  const resultLink = page.locator(".search-hit-lemma").first();
  await expect(resultLink).toHaveAttribute("href", /^\/entry\//);

  // Single open tab hides the tab strip; "+" stays visible in header row 2.
  await expect(page.locator(".tab-strip-shell")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New tab", exact: true })).toBeVisible();

  // Opening in a new tab keeps the current search tab active and shows the tab strip.
  await openBtn.click();
  const tabs = page.getByRole("tab");
  await expect(page.locator(".tab-strip-shell")).toBeVisible();
  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  expect(page.url()).toContain("q=swerd");

  // Switching to the second tab updates the URL to the entry page.
  await tabs.nth(1).click();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/\/entry\//);

  // Back returns to the first tab and its query.
  await page.goBack();
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  expect(page.url()).toContain("q=swerd");

  // Forward returns to the second tab.
  await page.goForward();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/\/entry\//);

  // Keyboard navigation moves across tabs with ArrowLeft/ArrowRight.
  await tabs.nth(1).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  await expect(tabs.nth(0)).toBeFocused();

  // Reload restores the open tabs.
  await page.reload();
  await waitForPackReady(page);
  await expect(page.getByRole("tab")).toHaveCount(2);

  // Closing the active tab leaves one tab and hides the tab strip again.
  await page.getByRole("button", { name: /^Close .* tab$/ }).first().click();
  await expect(page.locator(".tab-strip-shell")).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);

  // New tab button in row 2 opens a second tab and shows the strip again; Saved menu holds Compare and Drafts.
  await page.getByRole("button", { name: "New tab", exact: true }).click();
  await expect(page.getByRole("tab")).toHaveCount(2);
  await page.locator(".header-utilities").getByRole("link", { name: /^Saved/ }).click();
  await page.getByRole("navigation", { name: "Saved pages" }).getByRole("link", { name: "Compare", exact: true }).click();
  await expect(page).toHaveURL(/\/compare$/);
  await page.getByRole("navigation", { name: "Saved pages" }).getByRole("link", { name: "Drafts", exact: true }).click();
  await expect(page).toHaveURL(/\/draft$/);

  // Two browser windows do not destroy each other's tabs.
  const page2 = await context.newPage();
  await page2.goto("/about");
  await waitForPackReady(page2);
  await expect(page2).toHaveURL(/\/about\/?$/);
  await page2.getByRole("button", { name: "New tab", exact: true }).click();
  const win2Count = await page2.getByRole("tab").count();
  await page2.getByRole("button", { name: /^Close .* tab$/ }).first().click();
  if (win2Count === 2) {
    await expect(page2.locator(".tab-strip-shell")).toHaveCount(0);
  } else {
    await expect(page2.getByRole("tab")).toHaveCount(win2Count - 1);
  }

  await page.reload();
  await waitForPackReady(page);
  await expect(page.getByRole("tab")).toHaveCount(2);

  // Direct link in a fresh window focuses the existing tab for that word instead of duplicating it.
  const page3 = await context.newPage();
  await page3.goto("/entry/gem-pro%2Fswerda-1");
  await waitForPackReady(page3);
  await expect(page3).toHaveURL(/\/entry\/gem-pro%2Fswerda-1$/);
  await expect(page3.getByRole("tab", { selected: true })).toContainText("swerdą");
  await expect(page3.getByRole("tab").filter({ hasText: "swerdą" })).toHaveCount(1);
  await page3.close();
  await page2.close();
});

test("tab keeps scroll position and preserves native Cmd/Ctrl-click links", async ({
  context,
}) => {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/?q=a");
  await waitForPackReady(page);
  await expect(page.locator(".search-hit-lemma").first()).toBeVisible();

  // Open a second tab before scrolling so the sticky tab strip is visible.
  await page.getByRole("button", { name: "New tab", exact: true }).click();
  await expect(page.getByRole("tab").nth(1)).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab").nth(0).click();
  await expect(page.locator(".search-hit-lemma").first()).toBeVisible();

  await page.evaluate(() => window.scrollTo(0, 320));
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(scrolled).toBeGreaterThan(100);

  await page.getByRole("tab").nth(1).click();
  await expect(page.getByRole("tab").nth(1)).toHaveAttribute("aria-selected", "true");

  await page.getByRole("tab").nth(0).click();
  await expect
    .poll(async () => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(100);

  // Modified click uses browser default (does not change current tab in-place).
  const firstHref = await page.locator(".search-hit-lemma").first().getAttribute("href");
  expect(firstHref).toMatch(/^\/entry\//);
  const modifier = process.platform === "darwin" ? "Meta" : "Control";
  const [popup] = await Promise.all([
    context.waitForEvent("page"),
    page.locator(".search-hit-lemma").first().click({ modifiers: [modifier] }),
  ]);
  await popup.waitForLoadState();
  expect(popup.url()).toContain(firstHref!);
  await popup.close();
  expect(page.url()).toContain("q=a");
});

test("tab strip has no sideways page scroll at 390px and passes axe in both themes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/?q=a");
    await waitForPackReady(page);

    // Open several tabs to force internal horizontal scroll.
    for (let i = 0; i < 4; i += 1) {
      await page.getByRole("button", { name: "New tab", exact: true }).click();
    }

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    const results = await new AxeBuilder({ page })
      .withRules(["color-contrast"])
      .analyze();
    expect(results.violations).toEqual([]);
  }
});
