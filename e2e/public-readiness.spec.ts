import { expect, test } from "@playwright/test";

const FULL_PACK = process.env.WURDA_FULL_PACK === "1";

test("footer shows credits and licences link before pack loads", async ({ page }) => {
  let releasePack: (() => void) = () => {};
  const packHold = new Promise<void>((resolve) => {
    releasePack = resolve;
  });

  await page.route(/\/packs\/.*\.wpk$/, async (route) => {
    await packHold;
    await route.continue();
  });

  await page.goto("/");
  const footer = page.locator("footer");
  await expect(footer).toContainText(/Wiktionary/i);
  await expect(footer).toContainText(/CC BY-SA 4\.0/i);
  await expect(footer).toContainText(/Rundata/i);
  await expect(footer).toContainText(/ODbL/i);
  await expect(footer.getByRole("link", { name: "Licences" })).toBeVisible();
  await expect(page.locator(".download-toast")).toBeVisible();

  releasePack();
  await expect(footer).toContainText(/\.wpk · \S+/);
});

test("unknown route shows Page not found with a link to search", async ({ page }) => {
  await page.goto("/this-page-does-not-exist");
  const notFound = page.getByRole("region", { name: "Page not found" });
  await expect(notFound).toBeVisible();
  await expect(notFound.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  const searchLink = notFound.getByRole("link", { name: "Go to search" });
  await expect(searchLink).toBeVisible();
  await searchLink.click();
  await expect(page).toHaveURL(/\/$/);
});

test("licences page serves full notices for engines, crates, npm, data, and fonts", async ({
  page,
}) => {
  await page.goto("/licences");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Licences and third-party notices",
  );
  await expect(page.getByRole("region", { name: "Data sources" })).toContainText(/Wiktionary/i);
  await expect(page.getByRole("region", { name: "Data sources" })).toContainText(/Rundata/i);
  await expect(page.getByRole("region", { name: "Bundled fonts" })).toContainText(/OFL/i);
  await expect(page.getByRole("region", { name: "Wurda engines" })).toContainText(/MPL-2\.0/i);
  await expect(
    page.getByRole("region", { name: "Rust crates compiled into WebAssembly" }),
  ).toContainText(/serde/);
  await expect(page.getByRole("region", { name: "Bundled npm packages" })).toContainText(/react/);
  await expect(page.getByRole("region", { name: "Bundled npm packages" })).toContainText(
    /@wurda\/design/,
  );
});

test("about page shows privacy note, source links, and licences link", async ({ page }) => {
  await page.goto("/about");
  const privacy = page.getByRole("region", { name: "Privacy" });
  await expect(privacy).toContainText(/browser/i);
  await expect(privacy).toContainText(/no analytics/i);
  await expect(privacy).toContainText(/no cookies/i);
  await expect(privacy).toContainText(/GitHub/i);

  const links = page.getByRole("region", { name: "Source and links" });
  await expect(links.getByRole("link", { name: /github\.com\/wurdanet\/wurda-web/i })).toBeVisible();
  await expect(links.getByRole("link", { name: /wurda\.net\/docs/i })).toHaveAttribute(
    "href",
    "https://wurda.net/docs/",
  );
  await expect(links.getByRole("link", { name: /GitHub issues/i })).toBeVisible();
  await expect(links.getByRole("link", { name: /Licences and third-party notices/i })).toBeVisible();

  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/);
  if (FULL_PACK) {
    const verify = page.getByLabel("Signature verification");
    await expect(verify).toContainText("Verified in this browser (Ed25519)");
    await expect(verify.getByText("Inscriptions status (Scandinavia)")).toBeVisible();
    await expect(
      verify.getByText("Inscriptions status (Germany and neighbours)"),
    ).toBeVisible();
    const verifyMs = await page.getByTestId("verify-ms").getAttribute("data-verify-ms");
    console.log(`CHROME_VERIFY_MS=${verifyMs}`);
    await expect(page.getByLabel("Licence and attribution")).not.toContainText(/fetch-pack/i);
  }
});

test("tampered lexicon pack refuses to open and Try again recovers", async ({ page }) => {
  test.skip(!FULL_PACK, "Signature verification runs only on non-fixture full-pack builds");

  await page.route(/\/packs\/wurda-lexicon-.*\.wpk$/, async (route) => {
    const res = await route.fetch();
    const buf = Buffer.from(await res.body());
    buf[buf.length - 1] ^= 0xff;
    await route.fulfill({ response: res, body: buf });
  });

  await page.goto("/");
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("The dictionary data could not be verified.");
  await expect(alert).not.toContainText(/npm run/i);
  await expect(page.locator("footer")).not.toContainText(/\.wpk · \S+/);

  await page.unroute(/\/packs\/wurda-lexicon-.*\.wpk$/);
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("tampered inscriptions pack opens without inscriptions and shows notice", async ({ page }) => {
  test.skip(!FULL_PACK, "Signature verification runs only on non-fixture full-pack builds");

  await page.route(/\/packs\/wurda-inscriptions-.*\.wpk$/, async (route) => {
    const res = await route.fetch();
    const buf = Buffer.from(await res.body());
    buf[buf.length - 1] ^= 0xff;
    await route.fulfill({ response: res, body: buf });
  });

  // An unsigned preview pack has no signature that could fail.
  await page.route(/\/packs\/preview-.*inscriptions-.*\.wpk$/, (route) => route.fulfill({ status: 404 }));

  await page.goto("/");
  await expect(page.locator("footer")).toContainText(/\.wpk · \S+/);
  await expect(page.getByRole("status").filter({ hasText: /inscriptions/i })).toContainText(
    "opened without inscriptions",
  );
  await page.getByRole("link", { name: "About", exact: true }).click();
  const verify = page.getByLabel("Signature verification");
  await expect(verify).toContainText("Verified in this browser (Ed25519)");
  await expect(verify).toContainText("opened without inscriptions");
});
