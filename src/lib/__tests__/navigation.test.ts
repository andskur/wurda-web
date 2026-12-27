import { describe, expect, it } from "vitest";

import {
  AREAS,
  PRIMARY_AREAS,
  UTILITY_AREAS,
  classifyRoute,
  normalizeRoutePath,
  resolveAreaHref,
} from "../navigation";

describe("navigation", () => {
  it("normalizes trailing slashes except root", () => {
    expect(normalizeRoutePath("/")).toBe("/");
    expect(normalizeRoutePath("/entry/")).toBe("/entry");
    expect(normalizeRoutePath("/runes/read///")).toBe("/runes/read");
  });

  it("classifies every fixed route into its area and active page", () => {
    expect(classifyRoute("/")).toEqual({ area: "dictionary", activePage: "/" });
    expect(classifyRoute("/entry")).toEqual({ area: "dictionary", activePage: "/entry" });
    expect(classifyRoute("/entry/")).toEqual({ area: "dictionary", activePage: "/entry" });
    expect(classifyRoute("/name")).toEqual({ area: "dictionary", activePage: "/name" });
    expect(classifyRoute("/verse")).toEqual({ area: "dictionary", activePage: "/verse" });
    expect(classifyRoute("/metre")).toEqual({ area: "dictionary", activePage: "/metre" });

    expect(classifyRoute("/inscriptions")).toEqual({ area: "inscriptions", activePage: "/inscriptions" });

    expect(classifyRoute("/runes")).toEqual({ area: "runes", activePage: "/runes" });
    expect(classifyRoute("/runes/read")).toEqual({ area: "runes", activePage: "/runes/read" });
    expect(classifyRoute("/runes/alphabets")).toEqual({ area: "runes", activePage: "/runes/alphabets" });

    expect(classifyRoute("/saved")).toEqual({ area: "saved", activePage: "/saved" });
    expect(classifyRoute("/compare")).toEqual({ area: "saved", activePage: "/compare" });
    expect(classifyRoute("/draft")).toEqual({ area: "saved", activePage: "/draft" });

    expect(classifyRoute("/about")).toEqual({ area: "about", activePage: "/about" });
  });

  it("maps detail and licence routes to their area without marking a sub-page active", () => {
    expect(classifyRoute("/entry/gem-pro%2Fwulfaz-1")).toEqual({ area: "dictionary", activePage: null });
    expect(classifyRoute("/entry/non%2Fdagr-1")).toEqual({ area: "dictionary", activePage: null });
    expect(classifyRoute("/inscription/dr-207")).toEqual({ area: "inscriptions", activePage: null });
    expect(classifyRoute("/licences")).toEqual({ area: "about", activePage: null });
    expect(classifyRoute("/licences/")).toEqual({ area: "about", activePage: null });
  });

  it("returns nulls for unknown routes", () => {
    expect(classifyRoute("/unknown")).toEqual({ area: null, activePage: null });
    expect(classifyRoute("/runes/other")).toEqual({ area: null, activePage: null });
  });

  it("keeps primary and utility areas in the agreed order", () => {
    expect(PRIMARY_AREAS).toEqual(["dictionary", "inscriptions", "runes"]);
    expect(UTILITY_AREAS).toEqual(["saved", "about"]);
    expect(AREAS.dictionary.hasLanguageDropdown).toBe(true);
    expect(AREAS.runes.hasLanguageDropdown).toBe(true);
    expect(AREAS.inscriptions.hasLanguageDropdown).toBe(false);
    expect(AREAS.saved.hasLanguageDropdown).toBe(false);
    expect(AREAS.about.hasLanguageDropdown).toBe(false);
  });

  it("strips conflicting language and pairing parameters when resolving remembered area links", () => {
    expect(resolveAreaHref("dictionary", undefined, "gem-pro")).toBe("/");
    expect(resolveAreaHref("dictionary", "/?q=hestr&lang=non", "gem-pro")).toBe("/?q=hestr");
    expect(resolveAreaHref("dictionary", "/?q=hestr&lang=non", "non")).toBe("/?q=hestr");
    expect(resolveAreaHref("dictionary", "/entry/non%2Fulfr-1", "gem-pro")).toBe("/entry");
    expect(resolveAreaHref("dictionary", "/entry/non%2Fulfr-1", "non")).toBe("/entry/non%2Fulfr-1");
    expect(
      resolveAreaHref("runes", "/runes?write=non%2Fkonungr-1&pairing=non.younger-futhark.staveless", "gem-pro"),
    ).toBe("/runes");
    expect(
      resolveAreaHref("runes", "/runes?write=non%2Fkonungr-1&pairing=non.younger-futhark.staveless", "non"),
    ).toBe("/runes?write=non%2Fkonungr-1&pairing=non.younger-futhark.staveless");
    expect(resolveAreaHref("inscriptions", "/inscriptions?age=viking", "gem-pro")).toBe(
      "/inscriptions?age=viking",
    );
  });
});
