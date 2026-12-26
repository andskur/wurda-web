import { useRef, type KeyboardEvent } from "react";

import { useTabs } from "../context/TabsContext";
import { entryLanguageForPath } from "../lib/pairings";
import { LanguageBadge } from "./LanguageBadge";
import "../styles/tabs.css";

export function TabStrip() {
  const {
    tabs,
    activeTabId,
    announcement,
    newTab,
    openOrFocusTab,
    selectTab,
    closeTab,
  } = useTabs();

  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  function focusTab(tabId: string) {
    requestAnimationFrame(() => {
      tabRefs.current.get(tabId)?.focus();
    });
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (tabs.length === 0) return;
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % tabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      const target = tabs[nextIndex];
      selectTab(target.id);
      focusTab(target.id);
    }
  }

  function handleClose(tabId: string) {
    const nextActive = closeTab(tabId);
    focusTab(nextActive.id);
  }

  return (
    <div className="tab-strip-shell">
      <div className="tab-strip-inner">
        <div className="tab-strip-scroll" role="tablist" aria-label="Open tabs">
          {tabs.map((tab, index) => {
            const isActive = tab.id === activeTabId;
            const tabLang = entryLanguageForPath(tab.path);
            return (
              <div
                key={tab.id}
                className={isActive ? "tab-item tab-item-active" : "tab-item"}
              >
                <button
                  ref={(el) => {
                    if (el) {
                      tabRefs.current.set(tab.id, el);
                    } else {
                      tabRefs.current.delete(tab.id);
                    }
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  tabIndex={isActive ? 0 : -1}
                  className="tab-button"
                  title={tab.title}
                  onClick={() => selectTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, index)}
                >
                  {tabLang && <LanguageBadge language={tabLang} compact />}
                  <span className="tab-button-label">{tab.title}</span>
                </button>
                <button
                  type="button"
                  className="tab-close"
                  aria-label={`Close ${tab.title} tab`}
                  onClick={() => handleClose(tab.id)}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>
            );
          })}
          <button
            type="button"
            className="tab-new"
            aria-label="New tab"
            title="New tab"
            onClick={newTab}
          >
            <span aria-hidden="true">+</span>
          </button>
        </div>

        <div className="tab-strip-actions">
          <button
            type="button"
            className="tab-action-btn"
            onClick={() => openOrFocusTab("/compare")}
          >
            Compare
          </button>
          <button
            type="button"
            className="tab-action-btn"
            onClick={() => openOrFocusTab("/draft")}
          >
            Open draft
          </button>
        </div>
      </div>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
    </div>
  );
}
