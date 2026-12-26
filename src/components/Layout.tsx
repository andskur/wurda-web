import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";

import { useDraft } from "../context/DraftContext";
import { useSaved } from "../context/SavedContext";
import { useTabs } from "../context/TabsContext";
import { useWurda } from "../context/WurdaContext";
import type { WorkerProgress } from "../worker/protocol";
import { DraftBar } from "./DraftBar";
import { ErrorBanner } from "./ErrorBanner";
import { LanguageChoiceBar } from "./LanguageChoiceBar";
import { LanguageLoadBanner } from "./LanguageLoadBanner";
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

function formatMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

function loadingMessage(progress: WorkerProgress | null): string {
  if (!progress) {
    return "Loading dictionary in your browser…";
  }
  if (progress.phase === "verifying") {
    return "Checking dictionary signatures in this browser…";
  }
  if (progress.phase === "opening") {
    return "Opening dictionary in this browser…";
  }
  if (progress.totalBytes > 0) {
    return `Downloading dictionary data (${formatMb(progress.loadedBytes)} of ${formatMb(progress.totalBytes)} MB)…`;
  }
  if (progress.loadedBytes > 0) {
    return `Downloading dictionary data (${formatMb(progress.loadedBytes)} MB)…`;
  }
  return "Downloading dictionary data…";
}

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { status, error, errorCode, devError, progress, meta, retry } = useWurda();
  const { storageWarning } = useTabs();
  const { totalCount } = useSaved();
  const { activeDraft } = useDraft();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPath, setMenuPath] = useState(pathname);
  const headerRef = useRef<HTMLElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);

  if (menuPath !== pathname) {
    setMenuPath(pathname);
    if (menuOpen) setMenuOpen(false);
  }

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuBtnRef.current?.focus();
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [menuOpen]);

  const primaryPack = meta?.info.packs[0] ?? null;
  const totalEntries = meta?.info.packs.reduce((sum, p) => sum + p.counts.entries, 0) ?? 0;
  const showDraftBar = pathname.replace(/\/+$/, "") !== "/draft" && activeDraft.items.length > 0;
  const progressPct =
    progress && progress.phase === "downloading" && progress.totalBytes > 0
      ? Math.min(100, Math.round((progress.loadedBytes / progress.totalBytes) * 100))
      : null;

  return (
    <div className={showDraftBar ? "app-shell app-shell-with-draft-bar" : "app-shell"}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <header ref={headerRef} className="site-header">
        <div className="header-inner">
          <Link to="/" className="brand">
            <span className="brand-runes" aria-hidden="true">
              ᚹᚢᚱᛞᚨ
            </span>
            <span className="brand-name">Wurda</span>
            <span className="brand-sub">Proto-Germanic, Old Norse, Gothic, Old English and Old Frisian</span>
          </Link>

          <button
            ref={menuBtnRef}
            type="button"
            className="mobile-menu-btn"
            aria-expanded={menuOpen}
            aria-controls="site-nav-menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? "Close" : "Menu"}
          </button>

          <nav
            id="site-nav-menu"
            className={menuOpen ? "nav-pills nav-pills-open" : "nav-pills"}
            aria-label="Primary"
          >
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMenuOpen(false)}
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
        <LanguageChoiceBar />
        <LanguageLoadBanner />
        {storageWarning && (
          <div className="storage-warning-banner" role="status" aria-live="polite">
            {storageWarning}
          </div>
        )}
        {status === "loading" && (
          <div className="status-bar" role="status" aria-live="polite">
            <div className="status-bar-text">{loadingMessage(progress)}</div>
            {progressPct !== null && (
              <progress
                className="status-progress"
                max={100}
                value={progressPct}
                aria-label="Dictionary download progress"
              />
            )}
          </div>
        )}
        {status === "ready" && meta?.inscriptionsWarning && (
          <div className="storage-warning-banner" role="status" aria-live="polite">
            {meta.inscriptionsWarning}
          </div>
        )}
        {status === "error" && error && (
          <ErrorBanner
            code={errorCode ?? "load_failed"}
            message={error}
            devMessage={devError}
            onRetry={retry}
          />
        )}
        {children}
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-meta">
            {primaryPack ? (
              <>
                <span>
                  {meta?.packMeta.file} · {primaryPack.data_version}
                  {meta?.fixtureBuild ? " (fixture)" : ""}
                </span>
                <span>{totalEntries.toLocaleString()} entries</span>
              </>
            ) : (
              <span>Wurda Proto-Germanic, Old Norse, Gothic, Old English and Old Frisian dictionary</span>
            )}
            <span>Runs locally in your browser</span>
            <Link to="/licences" className="footer-link">
              Licences
            </Link>
          </div>

          <div className="footer-attr">
            <div>
              <a href="https://en.wiktionary.org/" target="_blank" rel="noreferrer">
                Wiktionary
              </a>{" "}
              (
              <a
                href="https://creativecommons.org/licenses/by-sa/4.0/"
                target="_blank"
                rel="noreferrer"
              >
                CC BY-SA 4.0
              </a>
              ) · Old Norse supplementary glosses from Zoëga (1910 book, public domain) via{" "}
              <a
                href="https://github.com/stscoundrel/old-icelandic-zoega"
                target="_blank"
                rel="noreferrer"
              >
                old-icelandic-zoega
              </a>{" "}
              1.2.5 (digital text licence not stated) · Old Gutnish from Pipping (1905&ndash;1907, public domain) · More Old English words from Clark Hall (1916, public domain) · More Old Frisian words from Richthofen (1840, public domain) · Gothic Bible
              verses from Streitberg (1919) and{" "}
              <a href="https://www.wulfila.be/gothic/" target="_blank" rel="noreferrer">
                Project Wulfila
              </a>{" "}
              · Inscriptions based on{" "}
              <a
                href="https://www.uu.se/institution/nordiska-sprak/forskning/projekt/samnordisk-runtextdatabas"
                target="_blank"
                rel="noreferrer"
              >
                Rundata 3.1
              </a>{" "}
              (
              <a
                href="https://opendatacommons.org/licenses/odbl/1-0/"
                target="_blank"
                rel="noreferrer"
              >
                ODbL
              </a>
              ) ·{" "}
              <a
                href="https://zenodo.org/records/17531311"
                target="_blank"
                rel="noreferrer"
              >
                RunesDB.de
              </a>{" "}
              (RuneS,{" "}
              <a
                href="https://creativecommons.org/licenses/by-sa/4.0/"
                target="_blank"
                rel="noreferrer"
              >
                CC BY-SA 4.0
              </a>
              )
            </div>
          </div>
        </div>
      </footer>

      <DraftBar />
    </div>
  );
}
