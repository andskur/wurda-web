import fs from "node:fs";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

// The fixture pack holds 17 entries. These words are also in the full pack.

function loadOfsPackFile(): string {
  const metaPath = path.resolve(process.cwd(), "public/packs/pack-meta.json");
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
    optionalPacks?: { ofs?: { file?: string } };
  };
  return meta.optionalPacks?.ofs?.file ?? "fixture-ofs.wpk";
}

function dictionaryBar(page: Page) {
  return page.getByRole("region", { name: "Search in" });
}

async function openReady(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/, { timeout: 15_000 });
}

test("a first visit downloads neither the Old Frisian pack nor its word index", async ({ page }) => {
  const requests: string[] = [];
  const file = loadOfsPackFile();
  page.on("request", (req) => {
    if (req.url().endsWith(file) || /word-index-ofs/.test(req.url())) requests.push(req.url());
  });
  await openReady(page, "/?q=wolf");
  await expect(page.getByRole("region", { name: "Search results" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(dictionaryBar(page)).toContainText("Old Frisian");
  expect(requests).toEqual([]);
});

test("search finds Old Frisian words by English and by German meaning", async ({ page }) => {
  await openReady(page, "/");
  await page.getByRole("button", { name: "Switch to Old Frisian" }).click();
  await expect(dictionaryBar(page).getByRole("radio", { name: "Old Frisian" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  const input = page.getByRole("searchbox");
  const results = page.getByRole("region", { name: "Search results" });

  await input.fill("king");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(results).toContainText("kening", { timeout: 15_000 });
  await expect(results).toContainText("Old Frisian");

  await input.fill("schwert");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(results).toContainText("swerd", { timeout: 15_000 });
  await expect(results).toContainText("German: schwert");
  await expect(results).toContainText("Richthofen (1840)");
});

test("an entry shows spellings, German meanings, a table, runes by convention and links", async ({
  page,
}) => {
  await openReady(page, "/entry/ofs%2Fkening-1");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("kening", { timeout: 15_000 });
  const main = page.locator("main");
  await expect(page.locator(".entry-other-spellings")).toContainText("koning");
  await expect(main).toContainText("This spelling in runes is a convention of Wurda.");
  await expect(main).toContainText("basis: convention");
  const table = page.locator("table").first();
  await expect(table).toContainText("keninges");
  await expect(table).toContainText("keningum");

  await page.goto("/entry/ofs%2Fswerd-1");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("swerd", { timeout: 15_000 });
  const richthofen = page.getByLabel("Richthofen (1840)", { exact: true });
  await expect(richthofen).toContainText("with meanings in German");
  await expect(richthofen).toContainText("schwert");
  await expect(richthofen).toContainText("Richthofen (1840), p. ");
  await expect(main).toContainText("No inflection table");
});

// `wurda build lexicon` makes no links between dictionaries, so the fixture pack has none.
test("an Old Frisian word and its Proto-Germanic ancestor link to each other", async ({ page }) => {
  test.skip(
    process.env.WURDA_FULL_PACK !== "1" || loadOfsPackFile().startsWith("fixture"),
    "needs the full Old Frisian pack",
  );
  await openReady(page, "/entry/ofs%2Fswerd-1");
  // The Proto-Germanic ancestor links there and back.
  await page
    .getByRole("region", { name: "Related entries" })
    .getByRole("link", { name: /swerdą/ })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("swerdą");
  await expect(page.getByRole("region", { name: "Related entries" })).toContainText("swerd");
  await expect(page.getByRole("region", { name: "Related entries" })).toContainText("Old Frisian");
});

test("Runes writes Old Frisian in the Anglo-Saxon futhorc", async ({ page }) => {
  await openReady(page, "/entry/ofs%2Fkening-1");
  await page.getByRole("link", { name: /Open in Runes/ }).click();
  // The entry page shows the same runes, so wait until the Runes page is open.
  await expect(page).toHaveURL(/\/runes\?/);
  await expect(page.locator("main")).toContainText("ᚳᛖᚾᛁᛝ", { timeout: 15_000 });
  await expect(page.locator("main")).toContainText("basis: convention");
  await expect(page.getByLabel("Pairing").first()).toHaveValue("ofs.anglo-frisian-futhorc");
});

test("Compare works, and Verse and Draft say that verse rules are missing", async ({ page }) => {
  await openReady(page, "/compare?words=ofs%2Fkening-1,gem-pro%2Fwulfaz-1");
  const table = page.getByLabel("Comparison table");
  await expect(table).toContainText("kening", { timeout: 20_000 });
  await expect(table).toContainText("Old Frisian");

  await page.goto("/entry/ofs%2Fkening-1");
  await page.getByRole("button", { name: "Add to draft" }).click();
  await page.goto("/draft");
  await expect(page.locator("section[aria-label=Sound]")).toContainText(
    "no verse rules for Old Frisian",
    { timeout: 15_000 },
  );
  await expect(page.getByRole("link", { name: /Check metre/ })).toHaveCount(0);

  await dictionaryBar(page).getByRole("radio", { name: "Old Frisian" }).click();
  await page.goto("/verse");
  await expect(page.getByRole("note", { name: "Not available for Old Frisian" })).toBeVisible({
    timeout: 15_000,
  });
});

test("a failed Old Frisian download offers Try again", async ({ page }) => {
  const file = loadOfsPackFile();
  let block = true;
  await page.route(
    (url) => url.pathname.endsWith(`/packs/${file}`),
    (route) => (block ? route.abort("failed") : route.continue()),
  );
  await openReady(page, "/");
  await page.getByRole("button", { name: "Switch to Old Frisian" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Old Frisian unavailable", { timeout: 15_000 });
  block = false;
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(alert).toHaveCount(0, { timeout: 15_000 });
});

test("five dictionary choices fit on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openReady(page, "/entry/ofs%2Fkening-1");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("kening", { timeout: 15_000 });
  await expect(dictionaryBar(page).getByRole("radio")).toHaveCount(5);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
