import { describe, expect, it } from "vitest";

import config from "../../wurda.config.json";

describe("scaffold config", () => {
  it("pins a 40-character wurda commit SHA and release tag", () => {
    expect(config.wurdaSha).toMatch(/^[0-9a-f]{40}$/);
    expect(config.dataRelease.tag).toBe("2026.10.01-3");
    expect(config.inscriptionsRelease.tag).toBe("2026.12.20-1");
    expect(config.continentalInscriptionsRelease.tag).toBe("2026.12.24-2");
  });
});
