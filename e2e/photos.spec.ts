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
  // Unprerendered inscription deep link (signum with space) shows skeleton outline while packs load.
  await page.goto("/inscription/DR%20207");
  await expect(page.locator(".inscription-skeleton")).toBeVisible();
  release();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("DR 207");
  await expect(page.locator(".inscription-skeleton")).toHaveCount(0);
});

async function servePhotoList(
  page: Page,
  {
    withPhoto,
    withThumb,
    failThumbs = false,
  }: { withPhoto: string[]; withThumb: string[]; failThumbs?: boolean },
) {
  const shardRequests: string[] = [];
  const wikimediaRequests: string[] = [];
  await page.route("**/wikimedia.org/**", (route) => {
    wikimediaRequests.push(route.request().url());
    return route.abort();
  });
  await page.route("**/photos/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith("/list.json")) {
      await route.fulfill({
        json: {
          version: "2026.12.28-2",
          with_photo: withPhoto,
          with_thumb: withThumb,
        },
      });
    } else if (pathname.includes("/thumbs/")) {
      if (failThumbs) {
        await route.fulfill({ status: 404, body: "Not found" });
      } else {
        await route.fulfill({ contentType: "image/webp", body: PICTURE });
      }
    } else if (/\/index-[^/]+\.json$/.test(pathname)) {
      shardRequests.push(pathname);
      await route.fulfill({ status: 404, body: "Not found" });
    } else {
      await route.fulfill({ status: 404, body: "Not found" });
    }
  });
  return { shardRequests, wikimediaRequests };
}

test("inscription list shows thumbnails, empty tiles, and filters without loading shards", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { shardRequests, wikimediaRequests } = await servePhotoList(page, {
    withPhoto: ["dr-207", "n-kj63"],
    withThumb: ["dr-207"],
  });

  await page.goto("/inscriptions");
  await expect(page.locator(".inscriptions-table")).toBeVisible({ timeout: 20_000 });

  const dr207Row = page
    .locator("tr.inscriptions-row")
    .filter({ has: page.getByRole("link", { name: "DR 207", exact: true }) });
  await expect(dr207Row).toHaveCount(1);
  const thumb = dr207Row.locator("img.inscription-thumb-img");
  await expect(thumb).toHaveCount(1);
  await expect(thumb).toHaveAttribute("alt", "");
  await expect(thumb).toHaveAttribute("loading", "lazy");
  await expect(thumb).toHaveAttribute("decoding", "async");
  await expect(thumb).toHaveAttribute("width", "48");
  await expect(thumb).toHaveAttribute("height", "48");
  await expect
    .poll(() => thumb.evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await expect(dr207Row).toContainText("has a photo");

  // Filter with "With photo" on and verify counts and empty state.
  await page.locator(".inscriptions-filter-row-groups").getByRole("button", { name: /^More(?::|$)/ }).click();
  const moreDialog = page.getByRole("dialog", { name: "More filter" });
  await moreDialog.getByLabel(/^With photo\b/).check();
  await page.keyboard.press("Escape");
  await expect(page.locator(".inscriptions-count[role='status']")).toContainText(
    /Showing \d+ of \d+ inscriptions/,
  );

  await page.getByLabel("Search inscriptions").fill("zzznomatch");
  await expect(page.getByText("No inscription with a photo matches.")).toBeVisible();
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.locator(".filter-tag")).toHaveCount(0);
  await expect(page.getByLabel("Search inscriptions")).toHaveValue("");

  expect(shardRequests).toEqual([]);
  expect(wikimediaRequests).toEqual([]);
});

test("narrow inscription list shows 56px thumbnails and counts With photo on Filters button", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 664 });
  const { shardRequests } = await servePhotoList(page, {
    withPhoto: ["dr-207"],
    withThumb: ["dr-207"],
  });

  await page.goto("/inscriptions");
  await expect(page.locator(".inscriptions-narrow-list")).toBeVisible({ timeout: 20_000 });
  const dr207Row = page
    .locator("li.inscriptions-narrow-row")
    .filter({ has: page.getByRole("link", { name: "DR 207", exact: true }) });
  const thumb = dr207Row.locator("img.inscription-thumb-img");
  await expect(thumb).toHaveAttribute("width", "56");
  await expect(thumb).toHaveAttribute("height", "56");
  await expect(thumb).toHaveAttribute("alt", "");

  await page.getByRole("button", { name: /^Filters/ }).click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await sheet.getByRole("button", { name: /^More/ }).click();
  await sheet.getByLabel(/^With photo\b/).check();
  await sheet.locator(".filter-sheet-apply").click();
  await expect(page.getByRole("button", { name: "Filters (1)" })).toBeVisible();
  await expect(page.locator("li.inscriptions-narrow-row")).toHaveCount(1);
  expect(shardRequests).toEqual([]);
});

test("failed thumbnail falls back to the default drawing", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await servePhotoList(page, {
    withPhoto: ["dr-207"],
    withThumb: ["dr-207"],
    failThumbs: true,
  });

  await page.goto("/inscriptions");
  const dr207Row = page
    .locator("tr.inscriptions-row")
    .filter({ has: page.getByRole("link", { name: "DR 207", exact: true }) });
  await expect(dr207Row).toHaveCount(1);
  await expect(dr207Row.locator("img.inscription-thumb-img")).toHaveCount(0);
  const thumb = dr207Row.locator('.inscription-thumb-default[data-default-kind="wood"]');
  await expect(thumb).toHaveCount(1);
  await expect
    .poll(() => thumb.evaluate((el) => getComputedStyle(el).backgroundImage))
    .toContain("/default-thumbs/wood-light.svg");
});

test("Wikimedia-only photo shows the default drawing while staying under With photo", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { shardRequests, wikimediaRequests } = await servePhotoList(page, {
    withPhoto: ["dr-207"],
    withThumb: [],
  });

  await page.goto("/inscriptions");
  const dr207Row = page
    .locator("tr.inscriptions-row")
    .filter({ has: page.getByRole("link", { name: "DR 207", exact: true }) });
  await expect(dr207Row).toHaveCount(1);
  await expect(dr207Row.locator("img.inscription-thumb-img")).toHaveCount(0);
  await expect(
    dr207Row.locator('.inscription-thumb-default[data-default-kind="wood"]'),
  ).toHaveCount(1);
  await expect(dr207Row).toContainText("has a photo");

  await page.locator(".inscriptions-filter-row-groups").getByRole("button", { name: /^More(?::|$)/ }).click();
  const moreDialog = page.getByRole("dialog", { name: "More filter" });
  await moreDialog.getByLabel(/^With photo\b/).check();
  await page.keyboard.press("Escape");
  await expect(page.locator("tr.inscriptions-row")).toHaveCount(1);
  await expect(dr207Row).toHaveCount(1);
  expect(shardRequests).toEqual([]);
  expect(wikimediaRequests).toEqual([]);
});

test("loading thumbnail keeps the empty tile and never flashes a default drawing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/photos/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith("/list.json")) {
      await route.fulfill({
        json: {
          version: "2026.12.28-2",
          with_photo: ["dr-207"],
          with_thumb: ["dr-207"],
        },
      });
    } else if (pathname.includes("/thumbs/")) {
      await held;
      await route.fulfill({ contentType: "image/webp", body: PICTURE });
    } else {
      await route.fulfill({ status: 404, body: "Not found" });
    }
  });

  await page.goto("/inscriptions");
  const dr207Row = page
    .locator("tr.inscriptions-row")
    .filter({ has: page.getByRole("link", { name: "DR 207", exact: true }) });
  await expect(dr207Row).toHaveCount(1);
  await expect(dr207Row.locator(".inscription-thumb-default")).toHaveCount(0);
  release();
  await expect
    .poll(() =>
      dr207Row.locator("img.inscription-thumb-img").evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
});

test("default drawings switch cleanly between light and dark themes", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: "light" });
  await servePhotoList(page, { withPhoto: [], withThumb: [] });

  await page.goto("/inscriptions");
  const dr207Thumb = page
    .locator("tr.inscriptions-row")
    .filter({ has: page.getByRole("link", { name: "DR 207", exact: true }) })
    .locator('.inscription-thumb-default[data-default-kind="wood"]');
  await expect(dr207Thumb).toHaveCount(1);
  await expect
    .poll(() => dr207Thumb.evaluate((el) => getComputedStyle(el).backgroundImage))
    .toContain("/default-thumbs/wood-light.svg");

  await page.emulateMedia({ colorScheme: "dark" });
  await expect
    .poll(() => dr207Thumb.evaluate((el) => getComputedStyle(el).backgroundImage))
    .toContain("/default-thumbs/wood-dark.svg");

  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  await expect
    .poll(() => dr207Thumb.evaluate((el) => getComputedStyle(el).backgroundImage))
    .toContain("/default-thumbs/wood-light.svg");

  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await expect
    .poll(() => dr207Thumb.evaluate((el) => getComputedStyle(el).backgroundImage))
    .toContain("/default-thumbs/wood-dark.svg");
});

test("missing inscriptions-thumbs file falls back to other without breaking the list", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route("**/packs/inscriptions-thumbs-*.json", (route) =>
    route.fulfill({ status: 404, body: "Not found" }),
  );
  await servePhotoList(page, { withPhoto: [], withThumb: [] });

  await page.goto("/inscriptions");
  const dr207Row = page
    .locator("tr.inscriptions-row")
    .filter({ has: page.getByRole("link", { name: "DR 207", exact: true }) });
  await expect(dr207Row).toHaveCount(1);
  await expect(
    dr207Row.locator('.inscription-thumb-default[data-default-kind="other"]'),
  ).toHaveCount(1);
});

test("word page attestation rows show default drawings matching material and object", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { shardRequests } = await servePhotoList(page, {
    withPhoto: [],
    withThumb: [],
  });

  await page.goto("/entry/gem-pro%2Fharjaz-1");
  const section = page.getByLabel("Attested in");
  await expect(section).toBeVisible({ timeout: 20_000 });
  const dr207Card = section.locator(".attestation-card").filter({ hasText: "DR 207" });
  const boCard = section.locator(".attestation-card").filter({ hasText: "Bo KJ73" });
  await expect(
    dr207Card.locator('.inscription-thumb-default[data-default-kind="wood"]'),
  ).toHaveCount(1);
  await expect(
    boCard.locator('.inscription-thumb-default[data-default-kind="stone"]'),
  ).toHaveCount(1);
  expect(shardRequests).toEqual([]);
});

test("full-pack medieval list renders default drawings in light, dark, and large text", async ({
  page,
}) => {
  test.skip(process.env.WURDA_FULL_PACK !== "1", "Runs with WURDA_FULL_PACK=1.");
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/inscriptions?age=medieval");
  await expect(page.locator(".inscriptions-table")).toBeVisible({ timeout: 30_000 });

  // Verify all 8 default SVG drawings are served with HTTP 200.
  for (const kind of ["stone", "wood", "metal", "other"]) {
    for (const theme of ["light", "dark"]) {
      const res = await page.request.get(`/default-thumbs/${kind}-${theme}.svg`);
      expect(res.status(), `/default-thumbs/${kind}-${theme}.svg`).toBe(200);
    }
  }

  // Fast scroll through the medieval list where most finds lack a photo.
  const vp = page.locator(".inscriptions-scroll-viewport");
  const maxScroll = await vp.evaluate((el) => el.scrollHeight - el.clientHeight);
  for (const frac of [0.25, 0.5, 0.75, 1, 0]) {
    await vp.evaluate((el, top) => el.scrollTo({ top, behavior: "instant" }), Math.round(maxScroll * frac));
    await page.waitForTimeout(80);
  }
  await expect(page.locator(".inscription-thumb-default").first()).toBeVisible();

  // Verify large text (200% font size) preserves 48px tile dimensions without overflow.
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  const firstThumb = page.locator(".inscriptions-row .inscription-thumb").first();
  const box = await firstThumb.boundingBox();
  expect(box!.width).toBe(48);
  expect(box!.height).toBe(48);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

  expect(errors).toEqual([]);
});
