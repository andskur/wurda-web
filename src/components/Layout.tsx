import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { useDraft } from "../context/DraftContext";
import { useInscriptions } from "../context/InscriptionsContext";
import { useLanguage } from "../context/LanguageContext";
import { useSaved } from "../context/SavedContext";
import { useTabs } from "../context/TabsContext";
import { useWurda } from "../context/WurdaContext";
import {
  AGE_DEFINITIONS,
  REGION_DEFINITIONS,
  ageDefinition,
  ageRequiresOptionalPack,
  regionDefinition,
  type AgeId,
  type RegionId,
} from "../lib/inscriptionsFilter";
import {
  AREAS,
  PRIMARY_AREAS,
  UTILITY_AREAS,
  classifyRoute,
  resolveAreaHref,
  type AreaId,
} from "../lib/navigation";
import { formatBytesMb, type LanguageCode } from "../lib/pairings";
import type { WorkerProgress } from "../worker/protocol";
import { DraftBar } from "./DraftBar";
import { ErrorBanner } from "./ErrorBanner";
import { HeaderDropdown, type DropdownOption } from "./HeaderDropdown";
import { OldNorseLoadBanner } from "./OldNorseLoadBanner";
import { TabStrip } from "./TabStrip";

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

function formatLanguageMeta(
  wordCount: number | null,
  sizeBytes: number | null,
  loaded: boolean,
): string | undefined {
  if (!loaded && sizeBytes !== null && sizeBytes > 0) {
    return formatBytesMb(sizeBytes);
  }
  if (wordCount !== null && wordCount > 0) {
    return `${wordCount.toLocaleString()} words`;
  }
  return undefined;
}

export function Layout({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { status, error, errorCode, devError, progress, meta, retry, deferredInscriptionsLoading } =
    useWurda();
  const { languageChoice, selectLanguage, availableLanguages } = useLanguage();
  const {
    data: inscriptionsData,
    isAgeLoading: inscriptionsAgeLoading,
    hasPack: hasInscriptionsPack,
    optionalInscriptionsAvailable,
    optionalInscriptionsLoaded,
    optionalDownloadSizeBytes,
    age: inscriptionsAge,
    region: inscriptionsRegion,
    ageCounts,
    regionCounts,
    selectAge,
    selectRegion,
  } = useInscriptions();
  const { storageWarning, newTab } = useTabs();
  const { totalCount } = useSaved();
  const { activeDraft } = useDraft();

  const fullPath = search ? `${pathname}${search}` : pathname;
  const routeInfo = classifyRoute(pathname);
  const activeArea = routeInfo.area;
  const activeAreaDef = activeArea ? AREAS[activeArea] : null;

  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPath, setMenuPath] = useState(pathname);
  const [lastTrackedPath, setLastTrackedPath] = useState(fullPath);
  const [lastPathByArea, setLastPathByArea] = useState<Partial<Record<AreaId, string>>>(() =>
    routeInfo.area ? { [routeInfo.area]: fullPath } : {},
  );
  const headerRef = useRef<HTMLElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);

  // Close mobile menu on navigation.
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    if (menuOpen) setMenuOpen(false);
  }

  // Remember the last visited page per area during render to avoid cascading effect renders.
  if (lastTrackedPath !== fullPath) {
    setLastTrackedPath(fullPath);
    if (routeInfo.area && lastPathByArea[routeInfo.area] !== fullPath) {
      setLastPathByArea((prev) => ({ ...prev, [routeInfo.area!]: fullPath }));
    }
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

  const languageOptions = useMemo<DropdownOption[]>(
    () =>
      availableLanguages.map((lang) => ({
        value: lang.code,
        label: lang.label,
        description: lang.scriptLabel,
        meta: formatLanguageMeta(lang.wordCount, lang.sizeBytes, lang.loaded),
      })),
    [availableLanguages],
  );

  const currentLangOption =
    availableLanguages.find((l) => l.code === languageChoice) ?? availableLanguages[0] ?? null;

  const pageOptions = useMemo<DropdownOption[]>(() => {
    if (!activeAreaDef) return [];
    return activeAreaDef.pages.map((p) => ({
      value: p.path,
      label: p.label,
    }));
  }, [activeAreaDef]);

  const currentPageLabel = useMemo(() => {
    if (!activeAreaDef) return "Pages";
    if (routeInfo.activePage) {
      return activeAreaDef.pages.find((p) => p.path === routeInfo.activePage)?.label ?? "Pages";
    }
    return "Word";
  }, [activeAreaDef, routeInfo.activePage]);

  function areaHref(areaId: AreaId): string {
    return resolveAreaHref(areaId, lastPathByArea[areaId], languageChoice);
  }

  const primaryPack = meta?.info.packs[0] ?? null;
  const totalEntries = meta?.info.packs.reduce((sum, p) => sum + p.counts.entries, 0) ?? 0;
  const cleanPath = pathname.replace(/\/+$/, "") || "/";
  const isListViewportPage = cleanPath === "/entry" || cleanPath === "/inscriptions";
  const showDraftBar = cleanPath !== "/draft" && activeDraft.items.length > 0;
  const progressPct =
    progress && progress.phase === "downloading" && progress.totalBytes > 0
      ? Math.min(100, Math.round((progress.loadedBytes / progress.totalBytes) * 100))
      : null;

  const showLanguageDropdown =
    Boolean(activeAreaDef?.hasLanguageDropdown) && languageOptions.length > 0;
  const showInscriptionsDropdowns = activeArea === "inscriptions" && hasInscriptionsPack;

  const ageOptions = useMemo<DropdownOption[]>(() => {
    const waitingOptional = optionalInscriptionsAvailable && !optionalInscriptionsLoaded;
    return AGE_DEFINITIONS.map((def) => {
      let metaText: string | undefined;
      if (waitingOptional && ageRequiresOptionalPack(def.id)) {
        metaText =
          optionalDownloadSizeBytes !== null && optionalDownloadSizeBytes > 0
            ? formatBytesMb(optionalDownloadSizeBytes)
            : undefined;
      } else if (deferredInscriptionsLoading && (def.id === "medieval" || def.id === "all")) {
        metaText = "Loading…";
      } else if (inscriptionsData) {
        metaText = ageCounts[def.id].toLocaleString();
      }
      return {
        value: def.id,
        label: def.label,
        description: def.description,
        meta: metaText,
      };
    });
  }, [
    optionalInscriptionsAvailable,
    optionalInscriptionsLoaded,
    optionalDownloadSizeBytes,
    deferredInscriptionsLoading,
    inscriptionsData,
    ageCounts,
  ]);

  const regionOptions = useMemo<DropdownOption[]>(() => {
    const showCounts = Boolean(inscriptionsData) && !inscriptionsAgeLoading;
    return REGION_DEFINITIONS.map((def) => {
      const count = regionCounts[def.id];
      return {
        value: def.id,
        label: def.label,
        meta: showCounts ? count.toLocaleString() : undefined,
        disabled: showCounts && def.id !== "all" && count === 0,
      };
    });
  }, [inscriptionsData, inscriptionsAgeLoading, regionCounts]);

  const currentAgeDef = ageDefinition(inscriptionsAge);
  const currentRegionDef = regionDefinition(inscriptionsRegion);

  const shellClassName = [
    "app-shell",
    showDraftBar ? "app-shell-with-draft-bar" : "",
    isListViewportPage ? "app-shell-fixed" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={shellClassName}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <header ref={headerRef} className="site-header">
        {/* Row 1: brand, primary areas, utility links */}
        <div className="header-row-1">
          <div className="header-inner header-row-1-inner">
            <Link to="/" className="brand">
              <span className="brand-runes" aria-hidden="true">
                ᚹᚢᚱᛞᚨ
              </span>
              <span className="brand-name">Wurda</span>
            </Link>

            <nav className="area-pills" aria-label="Primary">
              {PRIMARY_AREAS.map((areaId) => {
                const def = AREAS[areaId];
                const isActive = activeArea === areaId;
                return (
                  <Link
                    key={areaId}
                    to={areaHref(areaId)}
                    className={isActive ? "area-pill active" : "area-pill"}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                  >
                    {def.label}
                  </Link>
                );
              })}
            </nav>

            <div className="header-utilities">
              {UTILITY_AREAS.map((areaId) => {
                const def = AREAS[areaId];
                const isActive = activeArea === areaId;
                return (
                  <Link
                    key={areaId}
                    to={areaHref(areaId)}
                    className={isActive ? "utility-link active" : "utility-link"}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                  >
                    {def.label}
                    {areaId === "saved" && totalCount > 0 && (
                      <span className="nav-pill-count" aria-label={`${totalCount} saved`}>
                        ({totalCount})
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>

            <button
              ref={menuBtnRef}
              type="button"
              className="mobile-menu-btn"
              aria-expanded={menuOpen}
              aria-controls="mobile-utility-menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? "Close" : "Menu"}
            </button>
          </div>

          {menuOpen && (
            <nav
              id="mobile-utility-menu"
              className="mobile-utility-menu"
              aria-label="Account and info"
            >
              {UTILITY_AREAS.map((areaId) => {
                const def = AREAS[areaId];
                const isActive = activeArea === areaId;
                return (
                  <Link
                    key={areaId}
                    to={areaHref(areaId)}
                    className={isActive ? "mobile-utility-item active" : "mobile-utility-item"}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                  >
                    {def.label}
                    {areaId === "saved" && totalCount > 0 && (
                      <span className="nav-pill-count" aria-label={`${totalCount} saved`}>
                        ({totalCount})
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          )}
        </div>

        {/* Mobile segmented area control */}
        <div className="mobile-area-bar">
          <div className="header-inner mobile-area-bar-inner">
            <nav className="mobile-area-segmented" aria-label="Areas">
              {PRIMARY_AREAS.map((areaId) => {
                const def = AREAS[areaId];
                const isActive = activeArea === areaId;
                return (
                  <Link
                    key={areaId}
                    to={areaHref(areaId)}
                    className={isActive ? "mobile-area-seg active" : "mobile-area-seg"}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                  >
                    {def.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Row 2: area dropdown, sub-pages, new tab button */}
        <div className="header-row-2">
          <div className="header-inner header-row-2-inner">
            <div className="subnav-controls">
              {showLanguageDropdown && (
                <div className="subnav-dropdown-slot">
                  <HeaderDropdown
                    id="header-language-dropdown"
                    label="Language"
                    ariaLabel={`Language: ${currentLangOption?.label ?? "Proto-Germanic"}`}
                    triggerText={currentLangOption?.label ?? "Proto-Germanic"}
                    options={languageOptions}
                    value={languageChoice}
                    onSelect={(val) => selectLanguage(val as LanguageCode)}
                  />
                </div>
              )}

              {showInscriptionsDropdowns && (
                <>
                  <div className="subnav-dropdown-slot">
                    <HeaderDropdown
                      id="header-age-dropdown"
                      label="Age"
                      ariaLabel={`Age: ${currentAgeDef.label}`}
                      triggerText={currentAgeDef.label}
                      options={ageOptions}
                      value={inscriptionsAge}
                      onSelect={(val) => selectAge(val as AgeId)}
                    />
                  </div>
                  <div className="subnav-dropdown-slot">
                    <HeaderDropdown
                      id="header-region-dropdown"
                      label="Region"
                      ariaLabel={`Region: ${currentRegionDef.label}`}
                      triggerText={currentRegionDef.label}
                      options={regionOptions}
                      value={inscriptionsRegion}
                      onSelect={(val) => selectRegion(val as RegionId)}
                      align="end"
                    />
                  </div>
                </>
              )}

              {activeAreaDef && activeAreaDef.pages.length > 0 && (
                <>
                  <nav
                    className="subnav-links"
                    aria-label={`${activeAreaDef.label} pages`}
                  >
                    {activeAreaDef.pages.map((page) => {
                      const isCurrent = routeInfo.activePage === page.path;
                      return (
                        <Link
                          key={page.path}
                          to={page.path}
                          className={isCurrent ? "subnav-link active" : "subnav-link"}
                          aria-current={isCurrent ? "page" : undefined}
                        >
                          {page.label}
                        </Link>
                      );
                    })}
                  </nav>

                  <div className="mobile-page-select">
                    <HeaderDropdown
                      id="mobile-page-dropdown"
                      label={`${activeAreaDef.label} pages`}
                      ariaLabel={`${activeAreaDef.label} page: ${currentPageLabel}`}
                      triggerText={currentPageLabel}
                      options={pageOptions}
                      value={routeInfo.activePage ?? ""}
                      onSelect={(nextPath) => navigate(nextPath)}
                      align="end"
                    />
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              className="tab-new header-new-tab-btn"
              aria-label="New tab"
              title="New tab"
              onClick={newTab}
            >
              <span aria-hidden="true">+</span>
            </button>
          </div>
        </div>
      </header>

      <TabStrip />

      <main id="main-content" className="main-container">
        <OldNorseLoadBanner />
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

      {isListViewportPage ? (
        <footer className="site-footer site-footer-compact">
          <div className="footer-inner footer-compact-inner">
            <span className="footer-compact-text">
              {primaryPack
                ? `${meta?.packMeta.file} · ${primaryPack.data_version}${meta?.fixtureBuild ? " (fixture)" : ""} · ${totalEntries.toLocaleString()} entries · `
                : ""}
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
              ) · Zoëga (1910, public domain) via{" "}
              <a
                href="https://github.com/stscoundrel/old-icelandic-zoega"
                target="_blank"
                rel="noreferrer"
              >
                old-icelandic-zoega
              </a>{" "}
              (digital text licence not stated) · Pipping (1905&ndash;1907, public domain) ·{" "}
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
              <a href="https://zenodo.org/records/17531311" target="_blank" rel="noreferrer">
                RunesDB.de
              </a>{" "}
              (
              <a
                href="https://creativecommons.org/licenses/by-sa/4.0/"
                target="_blank"
                rel="noreferrer"
              >
                CC BY-SA 4.0
              </a>
              )
            </span>
            <Link to="/licences" className="footer-link footer-compact-link">
              Licences
            </Link>
          </div>
        </footer>
      ) : (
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
                <span>Wurda · Old Germanic dictionary and runes</span>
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
                1.2.5 (digital text licence not stated) · Old Gutnish from Pipping (1905&ndash;1907, public domain) · Inscriptions
                based on{" "}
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
      )}

      <DraftBar />
    </div>
  );
}
