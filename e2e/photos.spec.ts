import fs from "node:fs";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const PICTURE = fs.readFileSync(new URL("./fixtures/photo.webp", import.meta.url));

function photo(file: string | null) {
  return {
    file,
    remote_url: null as string | null,
    width: 120,
    height: 80,
    kind: "photo",
    caption: null,
    creator: "A. Photographer",
    institution: "Nationalmuseet",
    licence: "CC BY-SA 4.0",
    licence_url: "https://creativecommons.org/licenses/by-sa/4.0/",
    source_name: "National Museum of Denmark (Nationalmuseet)",
    source_url: "https://samlinger.natmus.dk/do/asset/4148",
    changes: "resized",
    also_shows: [],
  };
}

const REMOTE = "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Comb.jpg/960px-Comb.jpg";

async function servePhotos(page: Page, photos = [photo("dr-207-1.webp"), photo("dr-207-2.webp")]) {
  await page.route("**/photos/**", async (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    if (name === "index.json") {
      await route.fulfill({
        json: {
          version: "2026.12.25-1",
          counts: { photos: 2, inscriptions_with_photos: 1, links: 0 },
          shards: ["dr"],
        },
      });
    } else if (name === "index-dr.json") {
      await route.fulfill({ json: { "dr-207": { signum: "DR 207", photos, link: null } } });
    } else {
      await route.fulfill({ contentType: "image/webp", body: PICTURE });
    }
  });
}

test("inscription page shows photos with credit, licence and source", async ({ page }) => {
  await servePhotos(page);
  await page.goto("/inscription/dr-207");
  const section = page.getByRole("region", { name: "Photos" });
  const images = section.getByRole("img", { name: "Photo of DR 207" });
  await expect(images).toHaveCount(2);
  await images.first().scrollIntoViewIfNeeded();
  await expect
    .poll(() => images.first().evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBe(120);
  await expect(section).toContainText("Photo: A. Photographer, Nationalmuseet");
  await expect(section.getByRole("link", { name: "CC BY-SA 4.0" }).first()).toHaveAttribute(
    "href",
    "https://creativecommons.org/licenses/by-sa/4.0/",
  );
  await expect(section.getByRole("link", { name: "Open at source" }).first()).toHaveAttribute(
    "href",
    "https://samlinger.natmus.dk/do/asset/4148",
  );
  const axe = await new AxeBuilder({ page }).include('section[aria-label="Photos"]').analyze();
  expect(axe.violations).toEqual([]);
});

test("a picture on Wikimedia loads under the content security policy", async ({ page }) => {
  await servePhotos(page, [{ ...photo(null), remote_url: REMOTE }]);
  await page.route(REMOTE, (route) => route.fulfill({ contentType: "image/webp", body: PICTURE }));
  await page.goto("/inscription/dr-207");
  const image = page.getByRole("img", { name: "Photo of DR 207" });
  await image.scrollIntoViewIfNeeded();
  await expect
    .poll(() => image.evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBe(120);
});

test("a picture that fails to load leaves its credit and source", async ({ page }) => {
  await servePhotos(page, [{ ...photo(null), remote_url: REMOTE }]);
  await page.route(REMOTE, (route) => route.fulfill({ status: 429, body: "Too many requests" }));
  await page.goto("/inscription/dr-207");
  const section = page.getByRole("region", { name: "Photos" });
  await section.scrollIntoViewIfNeeded();
  await expect(section).toContainText("This picture could not be loaded.");
  await expect(section.getByRole("link", { name: "Open at source" })).toBeVisible();
});

test("photos fit a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await servePhotos(page);
  await page.goto("/inscription/dr-207");
  await expect(page.getByRole("region", { name: "Photos" })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("pages work without a photo collection", async ({ page }) => {
  await page.route("**/photos/**", (route) => route.fulfill({ status: 404, body: "Not Found" }));
  await page.goto("/inscription/dr-207");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("DR 207");
  await expect(page.getByRole("region", { name: "Photos" })).toHaveCount(0);
  await page.goto("/licences");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Licences");
  await expect(page.getByRole("region", { name: "Inscription photos" })).toHaveCount(0);
});

test("the photo stands beside the runes on a wide screen and before them on a phone", async ({
  page,
}) => {
  await servePhotos(page);
  await page.goto("/inscription/dr-207");
  const section = page.getByRole("region", { name: "Photos" });
  const runes = page.getByLabel("Inscription text");
  await expect(section).toBeVisible();
  const photoBox = (await section.boundingBox())!;
  const runesBox = (await runes.boundingBox())!;
  expect(photoBox.x + photoBox.width).toBeLessThan(runesBox.x);

  await page.setViewportSize({ width: 375, height: 800 });
  const photoPhone = (await section.boundingBox())!;
  const runesPhone = (await runes.boundingBox())!;
  expect(photoPhone.y + photoPhone.height).toBeLessThan(runesPhone.y);
});

test("without a photo the runes use the full width", async ({ page }) => {
  await page.route("**/photos/**", (route) => route.fulfill({ status: 404, body: "Not Found" }));
  await page.goto("/inscription/dr-207");
  const runesBox = (await page.getByLabel("Inscription text").boundingBox())!;
  const layoutBox = (await page.locator(".inscription-layout").boundingBox())!;
  expect(runesBox.width).toBeCloseTo(layoutBox.width, 0);
});

test("several photos are a carousel with arrows", async ({ page }) => {
  await servePhotos(page);
  await page.goto("/inscription/dr-207");
  const section = page.getByRole("region", { name: "Photos" });
  const images = section.getByRole("img", { name: "Photo of DR 207" });
  await expect(section).toContainText("1 of 2");
  await section.getByRole("button", { name: "Next photo" }).click();
  await expect(section).toContainText("2 of 2");
  await expect(images.nth(1)).toBeInViewport({ ratio: 0.9 });
  await section.getByRole("button", { name: "Next photo" }).click();
  await expect(section).toContainText("1 of 2");
  await expect(images.first()).toBeInViewport({ ratio: 0.9 });
});

test("one photo has no carousel controls", async ({ page }) => {
  await servePhotos(page, [photo("dr-207-1.webp")]);
  await page.goto("/inscription/dr-207");
  const section = page.getByRole("region", { name: "Photos" });
  await expect(section.getByRole("img", { name: "Photo of DR 207" })).toHaveCount(1);
  await expect(section.getByRole("button")).toHaveCount(0);
});

test("inscription pages show an outline while they load", async ({ page, context }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await context.route("**/*.wpk", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/inscription/dr-207");
  await expect(page.locator(".inscription-skeleton")).toBeVisible();
  release();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("DR 207");
  await expect(page.locator(".inscription-skeleton")).toHaveCount(0);
});
