import type { ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";

import { useDraft } from "../context/DraftContext";
import { useSaved } from "../context/SavedContext";
import { useTabs } from "../context/TabsContext";
import { useWurda } from "../context/WurdaContext";
import { DraftBar } from "./DraftBar";
import { ErrorBanner } from "./ErrorBanner";
import { TabStrip } from "./TabStrip";

const NAV_ITEMS = [
  { to: "/", label: "Search", end: true },
  { to: "/entry", label: "Entry", end: false },
  { to: "/inscriptions", label: "Inscriptions", end: false },
  { to: "/name", label: "Name", end: false },
  { to: "/runes", label: "Runes", end: false },
  { to: "/verse", label: "Verse", end: false },
  { to: "/metre", label: "Metre", end: false },
  { to: "/saved", label: "Saved", end: false },
  { to: "/about", label: "About", end: false },
] as const;

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { status, error, meta } = useWurda();
  const { storageWarning } = useTabs();
  const { totalCount } = useSaved();
  const { activeDraft } = useDraft();
  const primaryPack = meta?.info.packs[0] ?? null;
  const totalEntries = meta?.info.packs.reduce((sum, p) => sum + p.counts.entries, 0) ?? 0;
  const showDraftBar = pathname !== "/draft" && activeDraft.items.length > 0;

  return (
    <div className={showDraftBar ? "app-shell app-shell-with-draft-bar" : "app-shell"}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <header className="site-header">
        <div className="header-inner">
          <Link to="/" className="brand">
            <span className="brand-runes" aria-hidden="true">
              ᚹᚢᚱᛞᚨ
            </span>
            <span className="brand-name">Wurda</span>
            <span className="brand-sub">Proto-Germanic dictionary</span>
          </Link>

          <nav className="nav-pills" aria-label="Primary">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => (isActive ? "nav-pill active" : "nav-pill")}
              >
                {item.label}
                {item.to === "/saved" && totalCount > 0 && (
                  <span className="nav-pill-count" aria-label={`${totalCount} saved`}>
                    ({totalCount})
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <TabStrip />

      <main id="main-content" className="main-container">
        {storageWarning && (
          <div className="storage-warning-banner" role="status" aria-live="polite">
            {storageWarning}
          </div>
        )}
        {status === "loading" && (
          <div className="status-bar" role="status" aria-live="polite">
            Loading Proto-Germanic lexicon pack in your browser…
          </div>
        )}
        {status === "error" && error && <ErrorBanner code="load_failed" message={error} />}
        {children}
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-meta">
            {primaryPack ? (
              <>
                <span>
                  {meta?.packMeta.file} · {primaryPack.data_version}
                  {meta?.packMeta.fixture ? " (fixture)" : ""}
                </span>
                <span>{totalEntries.toLocaleString()} entries</span>
              </>
            ) : (
              <span>Loading lexicon pack…</span>
            )}
            <span>Runs locally in your browser</span>
          </div>

          <div className="footer-attr">
            {meta ? (
              <>
                {meta.info.attribution.length > 0 && <div>{meta.info.attribution.join(" · ")}</div>}
                {meta.info.licences.length > 0 && <div>Licence: {meta.info.licences.join(" · ")}</div>}
              </>
            ) : (
              <div>Attribution and CC BY-SA licence load with the lexicon pack.</div>
            )}
          </div>
        </div>
      </footer>

      <DraftBar />
    </div>
  );
}
