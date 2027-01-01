import { describe, expect, it } from "vitest";

import {
  activateTab,
  addOrReuseTab,
  addTab,
  canonicalTabPath,
  closeTab,
  createInitialTabsState,
  getActiveTab,
  openOrFocusRouteTab,
  titleFromPath,
  updateTabPath,
} from "../tabs";

describe("tabs", () => {
  it("derives readable titles from app paths", () => {
    expect(titleFromPath("/")).toBe("Search");
    expect(titleFromPath("/?q=sword")).toBe("Search: sword");
    expect(titleFromPath("/?attested=1")).toBe("Attested");
    expect(titleFromPath("/entry")).toBe("All words");
    expect(titleFromPath("/entry/gem-pro%2Fharjaz-1")).toBe("harjaz");
    expect(titleFromPath("/entry/gem-pro/harjaz-1")).toBe("harjaz");
    expect(titleFromPath("/inscription/dr-207")).toBe("DR-207");
    expect(titleFromPath("/compare")).toBe("Compare");
    expect(titleFromPath("/compare/")).toBe("Compare");
    expect(titleFromPath("/draft")).toBe("Drafts");
    expect(titleFromPath("/draft/")).toBe("Drafts");
    expect(titleFromPath("/name")).toBe("Names");
    expect(titleFromPath("/runes")).toBe("Write");
    expect(titleFromPath("/runes/read")).toBe("Read");
    expect(titleFromPath("/runes/alphabets")).toBe("Alphabets");
    expect(titleFromPath("/licences/")).toBe("Licences");
    expect(titleFromPath("/saved")).toBe("Saved");
    expect(titleFromPath("/does-not-exist")).toBe("Not found");
  });

  it("opens tabs in the background without losing the active tab", () => {
    const initial = createInitialTabsState("/?q=sword");
    const { state, tab } = addTab(initial, "/entry/gem-pro%2Fswerda-1", {
      activate: false,
      title: "*swerdą",
    });
    expect(state.tabs).toHaveLength(2);
    expect(state.activeTabId).toBe(initial.activeTabId);
    expect(tab.title).toBe("*swerdą");
  });

  it("reuses an existing compare or draft tab instead of duplicating", () => {
    const s0 = createInitialTabsState("/");
    const s1 = openOrFocusRouteTab(s0, "/compare").state;
    expect(s1.tabs).toHaveLength(2);
    expect(getActiveTab(s1).path).toBe("/compare");

    const s2 = activateTab(s1, s0.activeTabId);
    const s3 = openOrFocusRouteTab(s2, "/compare").state;
    expect(s3.tabs).toHaveLength(2);
    expect(getActiveTab(s3).path).toBe("/compare");
  });

  it("treats %2F and plain / entry paths as the same tab", () => {
    expect(canonicalTabPath("/entry/gem-pro%2Fharjaz-1")).toBe("/entry/gem-pro/harjaz-1");
    expect(canonicalTabPath("/entry/gem-pro%2fharjaz-1/")).toBe("/entry/gem-pro/harjaz-1");
    const s0 = createInitialTabsState("/entry/gem-pro%2Fharjaz-1");
    const reused = addOrReuseTab(s0, "/entry/gem-pro/harjaz-1", { activate: true });
    expect(reused.reused).toBe(true);
    expect(reused.state.tabs).toHaveLength(1);
    expect(reused.tab.id).toBe(s0.tabs[0].id);

    const focused = openOrFocusRouteTab(s0, "/entry/gem-pro/harjaz-1");
    expect(focused.state.tabs).toHaveLength(1);
    expect(focused.state.activeTabId).toBe(s0.tabs[0].id);
  });

  it("closes active tab to neighbor and replaces the last tab with empty search", () => {
    const s0 = createInitialTabsState("/");
    const s1 = addTab(s0, "/entry/gem-pro%2Fdagaz-1", { activate: true }).state;
    const s2 = addTab(s1, "/about", { activate: false }).state;
    const activeId = s2.activeTabId;

    // Closing middle active tab selects right neighbor (/about).
    const s3 = closeTab(s2, activeId);
    expect(s3.tabs).toHaveLength(2);
    expect(getActiveTab(s3).path).toBe("/about");

    // Closing last remaining tab leaves one empty search tab.
    const s4 = closeTab(s3, s3.tabs[0].id);
    expect(s4.tabs).toHaveLength(1);
    const s5 = closeTab(s4, s4.tabs[0].id);
    expect(s5.tabs).toHaveLength(1);
    expect(getActiveTab(s5).path).toBe("/");
    expect(getActiveTab(s5).title).toBe("Search");
  });

  it("updates only the active tab path and title", () => {
    const s0 = createInitialTabsState("/");
    const s1 = addTab(s0, "/about", { activate: false }).state;
    const s2 = updateTabPath(s1, s0.activeTabId, "/?q=wolf");
    expect(s2.tabs[0].path).toBe("/?q=wolf");
    expect(s2.tabs[0].title).toBe("Search: wolf");
    expect(s2.tabs[1].path).toBe("/about");
  });
});
