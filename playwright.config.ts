import { defineConfig, devices } from "@playwright/test";

function resolvePort(): number {
  const raw = process.env.WURDA_E2E_PORT;
  if (!raw) return 4173;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid WURDA_E2E_PORT=${raw}: expected integer 1..65535`);
  }
  return parsed;
}

const PORT = resolvePort();
const BASE_URL = `http://127.0.0.1:${PORT}`;
const HAS_CUSTOM_PORT = Boolean(process.env.WURDA_E2E_PORT);

export default defineConfig({
  testDir: "./e2e",
  snapshotPathTemplate: "{testDir}/screenshots/{arg}{ext}",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `npm run preview -- --host 127.0.0.1 --port ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI && !HAS_CUSTOM_PORT,
    timeout: 60_000,
  },
});
