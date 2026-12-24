import { defineConfig, devices } from "@playwright/test";

function resolveE2ePort(): number {
  const raw = process.env.WURDA_E2E_PORT;
  if (!raw) return 4173;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid WURDA_E2E_PORT: "${raw}" (expected an integer from 1 to 65535).`);
  }
  return port;
}

const e2ePort = resolveE2ePort();
const baseURL = `http://127.0.0.1:${e2ePort}`;

export default defineConfig({
  testDir: "./e2e",
  snapshotPathTemplate: "{testDir}/screenshots/{arg}{ext}",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `node scripts/serve-pages.mjs --host 127.0.0.1 --port ${e2ePort}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI && !process.env.WURDA_E2E_PORT,
    timeout: 60_000,
  },
});
