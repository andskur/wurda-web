import { defineConfig } from "vitest/config";

export default defineConfig({
  define: {
    __WURDA_FIXTURE_BUILD__: JSON.stringify(false),
  },
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    exclude: ["node_modules", "dist", "e2e"],
  },
});
