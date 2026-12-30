import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
import { DownloadToast } from "./DownloadToast";
import { DraftBar } from "./DraftBar";
import { ErrorBanner } from "./ErrorBanner";
import { HeaderDropdown, type DropdownOption } from "./HeaderDropdown";
import { TabStrip } from "./TabStrip";

const LazyInscriptionsFilterRow = lazy(() => import("./InscriptionsFilterRow"));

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
  const { status, error, errorCode, devError, meta, retry, deferredInscriptionsLoading } =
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
    facetsReady,
    filters: inscriptionsFilters,
    facetCounts,
    openMenuId,
    setOpenMenuId,
    ageCounts,
    regionCounts,
    selectAge,
    selectRegion,
    toggleFilter,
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
        metaText = "…";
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
              <svg
                className="brand-rune"
                viewBox="26 0 52 104"
                width="20"
                height="40"
                aria-hidden="true"
                focusable="false"
              >
                <path fill="currentColor" fillRule="evenodd" d="M39.10 0.00L28.00 0.00L26.00 1.50L26.00 12.78L26.00 15.35L26.00 22.78L26.00 25.35L26.00 33.28L26.00 35.85L26.00 43.78L26.00 46.35L26.00 54.28L26.00 56.85L26.00 64.78L26.00 67.35L26.00 75.78L26.00 78.35L26.00 87.28L26.00 89.85L26.00 97.28L26.07 98.16L26.27 99.02L26.61 99.85L27.07 100.64L27.65 101.37L28.34 102.03L29.13 102.61L30.00 103.10L30.94 103.49L31.93 103.77L32.96 103.94L34.00 104.00L35.04 103.94L36.07 103.77L37.06 103.49L38.00 103.10L38.87 102.61L39.10 102.44L39.66 102.03L40.35 101.37L40.93 100.64L41.39 99.85L41.73 99.02L41.93 98.16L42.00 97.28L42.00 83.78L42.00 82.50L42.00 72.28L42.00 71.00L42.00 61.28L42.00 60.00L42.00 59.00L56.91 46.58L58.77 45.02L65.73 39.22L65.96 39.03L78.00 29.00L72.47 22.95L70.81 21.13L65.60 15.43L64.99 14.76L64.54 14.27L63.90 13.57L58.83 8.02L57.54 6.61L56.89 5.90L52.50 1.09L51.50 0.00L50.27 0.00L42.00 0.00ZM42.00 2.90L49.67 2.90L46.92 16.19L42.00 12.31L42.00 9.28L42.00 8.00ZM39.10 7.82L28.90 11.68L28.90 2.95L28.97 2.90L39.10 2.90ZM39.10 10.38L39.10 17.82L28.90 21.68L28.90 14.25ZM39.10 20.38L39.10 28.32L28.90 32.18L28.90 24.25ZM39.10 30.88L39.10 38.82L28.90 42.68L28.90 34.75ZM39.10 41.38L39.10 48.61L39.10 49.32L28.90 53.18L28.90 45.25ZM39.10 51.88L39.10 57.64L39.10 57.64L39.10 59.82L28.90 63.68L28.90 55.75ZM39.10 62.38L39.10 70.82L28.90 74.68L28.90 66.25ZM39.10 73.38L39.10 82.32L28.90 86.18L28.90 77.25ZM39.10 84.88L39.10 97.17L39.06 97.71L38.96 98.14L38.78 98.57L38.53 99.00L38.20 99.41L37.79 99.81L37.29 100.17L36.73 100.49L36.11 100.75L35.43 100.94L34.72 101.06L34.00 101.10L33.28 101.06L32.57 100.94L31.89 100.75L31.27 100.49L30.71 100.17L30.21 99.81L29.80 99.41L29.47 99.00L29.22 98.57L29.04 98.14L28.94 97.71L28.90 97.17L28.90 88.75ZM42.00 50.78L42.00 49.50L42.00 45.94L45.35 42.86L48.46 49.84L42.00 55.23ZM42.00 40.28L42.00 39.00L42.00 29.78L42.00 28.50L42.00 19.28L42.00 18.00L42.00 16.00L46.27 19.37L46.80 19.79L48.09 20.81L48.37 21.03L52.37 24.18L53.94 25.43L54.01 25.48L54.43 25.82L56.25 27.25L56.30 27.29L57.20 28.00L56.27 28.86L55.55 29.52L51.72 33.05L51.51 33.24L45.97 38.34L44.11 40.06L42.00 42.00ZM56.05 9.28L53.13 21.09L49.03 17.86L51.77 4.60ZM62.41 16.23L57.68 24.68L55.20 22.73L58.00 11.41ZM73.81 28.72L64.19 36.74L59.43 30.60L69.91 24.45ZM59.59 26.19L64.11 18.10L68.25 22.63L60.70 27.07ZM50.37 48.25L47.22 41.14L51.42 37.27L55.41 44.05ZM57.28 42.49L53.22 35.60L57.34 31.82L62.34 38.27Z" />
              </svg>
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
                      open={openMenuId === "age"}
                      onOpenChange={(next) => setOpenMenuId(next ? "age" : openMenuId === "age" ? null : openMenuId)}
                    />
                  </div>
                  {facetsReady ? (
                    <Suspense fallback={null}>
                      <LazyInscriptionsFilterRow
                        filters={inscriptionsFilters}
                        counts={facetCounts}
                        openMenuId={openMenuId}
                        onOpenMenuChange={setOpenMenuId}
                        onToggle={toggleFilter}
                      />
                    </Suspense>
                  ) : (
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
                        open={openMenuId === "region-legacy"}
                        onOpenChange={(next) =>
                          setOpenMenuId(next ? "region-legacy" : openMenuId === "region-legacy" ? null : openMenuId)
                        }
                      />
                    </div>
                  )}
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
        {storageWarning && (
          <div className="storage-warning-banner" role="status" aria-live="polite">
            {storageWarning}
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

      {!isListViewportPage && (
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
                1.2.5 (digital text licence not stated) · Old Gutnish from Pipping (1905&ndash;1907, public domain) · More Old English words from Clark Hall (1916, public domain) · More Old Frisian words from Richthofen (1840, public domain) · Inscriptions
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

      <DownloadToast />
      <DraftBar />
    </div>
  );
}
