import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useLocation, useNavigationType, useSearchParams } from "react-router-dom";

import { useLanguage } from "../context/LanguageContext";
import { useWurda } from "../context/WurdaContext";
import { entryHref, renderLemma } from "../lib/format";
import { entryLanguageCode, formatBytesMb, languageLabel } from "../lib/pairings";
import { readRecentEntries, type RecentEntry } from "../lib/recentEntries";
import {
  countByWordKind,
  formatLetterHeading,
  getWordKindLabel,
  groupEntriesByLetter,
  letterAriaLabel,
  letterHeadingId,
  parseWordKind,
  type WordKindId,
} from "../lib/wordBrowse";
import {
  getCachedWordIndex,
  loadWordIndex,
  type WordIndexLoadResult,
  type WordIndexProgress,
} from "../lib/wordIndex";
import {
  BinaryIndexedTree,
  computeVisibleRange,
  flattenSections,
  readBrowsePosition,
  readMeasuredHeights,
  saveBrowsePosition,
  saveMeasuredHeights,
  sliceVisibleSections,
  type SavedBrowsePosition,
  type VisibleRange,
} from "../lib/wordVirtualizer";
import type { Label } from "../wasm/pkg/web/types";
import { LabelPill } from "./LabelPill";
import { LanguageBadge } from "./LanguageBadge";
import { InscriptionAttribution } from "./InscriptionAttribution";

const ESTIMATED_HEADING_HEIGHT = 45;
const ESTIMATED_ROW_HEIGHT_DESKTOP = 44;
const ESTIMATED_ROW_HEIGHT_MOBILE = 64;
const OVERSCAN_BEFORE = 15;
const OVERSCAN_AFTER = 25;
const MAX_CORRECTION_ATTEMPTS = 20;
const DRIFT_TOLERANCE_PX = 2;
const SMOOTH_POLL_MS = 80;
const SMOOTH_MAX_WAIT_MS = 1600;
const SETTLE_CONFIRM_MS = 120;
const SKELETON_ALPHA_COUNT = 18;
const SKELETON_ROW_COUNT = 12;

const ATTESTED_LABEL: Label = {
  kind: "attested",
  inscriptions: [],
  checked_against: null,
};

const RECONSTRUCTED_LABEL: Label = {
  kind: "reconstructed",
  inscriptions: [],
  checked_against: null,
};

function labelForFlag(attested: boolean): Label {
  return attested ? ATTESTED_LABEL : RECONSTRUCTED_LABEL;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function isNarrowViewport(): boolean {
  return typeof window !== "undefined" && window.innerWidth <= 600;
}

function clampScrollTop(el: HTMLElement | null, target: number): number {
  if (!el) return Math.max(0, target);
  const maxScrollTop = Math.max(0, el.scrollHeight - el.clientHeight);
  return Math.min(maxScrollTop, Math.max(0, target));
}

function EntryLookupForm({
  lookup,
  onLookupChange,
  onLookupSubmit,
}: {
  lookup: string;
  onLookupChange: (value: string) => void;
  onLookupSubmit: (event: FormEvent) => void;
}) {
  return (
    <section className="card word-lookup-card">
      <form className="entry-lookup-form" onSubmit={onLookupSubmit}>
        <input
          className="entry-lookup-input"
          type="text"
          aria-label="Entry ID or lemma"
          placeholder="Entry ID or lemma…"
          value={lookup}
          onChange={(e) => onLookupChange(e.target.value)}
        />
        <button type="submit" className="btn-primary">
          Open
        </button>
      </form>
    </section>
  );
}

function WordBrowseSkeleton({
  title,
  lookup,
  onLookupChange,
  onLookupSubmit,
  statusText,
  progressPct,
  progressLabel,
}: {
  title: string;
  lookup: string;
  onLookupChange: (value: string) => void;
  onLookupSubmit: (event: FormEvent) => void;
  statusText: string;
  progressPct: number | null;
  progressLabel: string;
}) {
  return (
    <div className="entry-page word-browse-page" aria-busy="true">
      <h1 className="word-browse-title">{title}</h1>
      <EntryLookupForm
        lookup={lookup}
        onLookupChange={onLookupChange}
        onLookupSubmit={onLookupSubmit}
      />

      <div className="word-loading-status" role="status" aria-live="polite">
        <span className="word-loading-text">{statusText}</span>
        {progressPct !== null && (
          <progress
            className="status-progress word-loading-progress"
            max={100}
            value={progressPct}
            aria-label={progressLabel}
          />
        )}
      </div>

      <div className="word-browse-layout word-skeleton" aria-hidden="true">
        <div className="word-browse-content">
          <div className="word-alpha-nav word-skeleton-alpha">
            {Array.from({ length: SKELETON_ALPHA_COUNT }).map((_, idx) => (
              <span key={idx} className="word-skeleton-bar word-skeleton-alpha-pill" />
            ))}
          </div>

          <div className="card word-list-card">
            <div className="word-skeleton-heading">
              <span className="word-skeleton-bar word-skeleton-heading-char" />
              <span className="word-skeleton-bar word-skeleton-heading-count" />
            </div>
            <div className="word-skeleton-rows">
              {Array.from({ length: SKELETON_ROW_COUNT }).map((_, idx) => (
                <div key={idx} className="word-skeleton-row">
                  <span
                    className="word-skeleton-bar word-skeleton-lemma"
                    style={{ width: `${55 + ((idx * 17) % 35)}%` }}
                  />
                  <span
                    className="word-skeleton-bar word-skeleton-gloss"
                    style={{ width: `${38 + ((idx * 23) % 48)}%` }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        <aside className="word-browse-aside">
          <div className="card word-skeleton-aside">
            <span className="word-skeleton-bar word-skeleton-aside-title" />
            {Array.from({ length: 6 }).map((_, idx) => (
              <span key={idx} className="word-skeleton-bar word-skeleton-kind-pill" />
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

export function WordBrowseView({
  lookup,
  onLookupChange,
  onLookupSubmit,
}: {
  lookup: string;
  onLookupChange: (value: string) => void;
  onLookupSubmit: (event: FormEvent) => void;
}) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const { status, meta, progress: coreProgress } = useWurda();
  const { languageChoice, oldNorsePack, oldNorseState, loadOldNorse } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const [indexAttempt, setIndexAttempt] = useState(0);
  const [recentEntries] = useState<RecentEntry[]>(() => readRecentEntries());
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const activeKind = parseWordKind(searchParams.get("kind"));
  const urlLetter = searchParams.get("letter");
  const urlFilter = searchParams.get("filter") ?? "";

  const [filterInput, setFilterInput] = useState<string>(urlFilter);
  const deferredFilter = useDeferredValue(filterInput);
  const trimmedFilter = deferredFilter.trim();
  const [activeLetter, setActiveLetter] = useState<string>(urlLetter ?? "");
  const [widthBucket, setWidthBucket] = useState<boolean>(() => isNarrowViewport());
  const [layoutTick, setLayoutTick] = useState(0);

  const needsOldNorse = languageChoice === "non" && !oldNorsePack.loaded;
  const nonFile = meta?.packMeta.optionalPacks?.non?.wordIndex ?? "word-index-non.json";
  const indexFile =
    languageChoice === "non" ? nonFile : (meta?.packMeta.wordIndex ?? "word-index.json");
  const indexLang = languageChoice === "non" ? "non" : undefined;
  const targetPackVersion = meta?.info.packs.find((p) =>
    p.languages.includes(languageChoice),
  )?.data_version;
  const indexKey = `${languageChoice}\0${targetPackVersion ?? ""}\0${indexFile}\0${indexAttempt}`;

  const syncCachedData =
    status === "ready" && meta && !needsOldNorse && indexAttempt === 0
      ? getCachedWordIndex(meta.info, {
          file: indexFile,
          language: indexLang,
          packMeta: meta.packMeta,
        })
      : null;

  const [loadedIndex, setLoadedIndex] = useState<{
    key: string;
    result: WordIndexLoadResult;
  } | null>(null);
  const [indexProgressState, setIndexProgressState] = useState<{
    key: string;
    progress: WordIndexProgress;
  } | null>(null);

  const listCardRef = useRef<HTMLDivElement | null>(null);
  const listBodyRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());
  const headingRefs = useRef<Map<string, HTMLHeadingElement>>(new Map());
  const jumpIdRef = useRef<number>(0);
  const scrollLockRef = useRef<boolean>(false);
  const cleanupJumpRef = useRef<(() => void) | null>(null);
  const restoredUrlLetterRef = useRef<string | null>(null);
  const restoredPopKeyRef = useRef<string | null>(null);
  const pendingFocusLetterRef = useRef<string | null>(null);
  const restoringPopRef = useRef<boolean>(false);
  const filterScrolledRef = useRef<string>(urlFilter.trim());
  const lastLocationKeyRef = useRef<string>(location.key);

  // Sync filterInput when Back/Forward changes the URL ?filter= parameter.
  useEffect(() => {
    if (navigationType === "POP" && location.key !== lastLocationKeyRef.current) {
      setFilterInput(urlFilter);
    }
    lastLocationKeyRef.current = location.key;
  }, [navigationType, location.key, urlFilter]);

  useEffect(() => {
    if (!needsOldNorse || status !== "ready") return;
    if (!oldNorsePack.available) return;
    if (oldNorseState.status === "loading" || oldNorseState.status === "error") return;
    void loadOldNorse();
  }, [needsOldNorse, status, oldNorsePack.available, oldNorseState.status, loadOldNorse]);

  useEffect(() => {
    if (status !== "ready" || !meta) return;
    if (needsOldNorse) return;
    if (syncCachedData) return;
    let active = true;

    void loadWordIndex(meta.info, fetch, {
      file: indexFile,
      language: indexLang,
      packMeta: meta.packMeta,
      forceReload: indexAttempt > 0,
      onProgress: (progress) => {
        if (!active) return;
        setIndexProgressState({ key: indexKey, progress });
      },
    }).then((result) => {
      if (active) setLoadedIndex({ key: indexKey, result });
    });

    return () => {
      active = false;
    };
  }, [status, meta, needsOldNorse, syncCachedData, indexFile, indexLang, indexAttempt, indexKey]);

  const indexResult: WordIndexLoadResult | null = syncCachedData
    ? { status: "ready", data: syncCachedData }
    : loadedIndex?.key === indexKey
      ? loadedIndex.result
      : null;

  const data = indexResult?.status === "ready" ? indexResult.data : null;

  const kindCounts = useMemo(() => (data ? countByWordKind(data.entries) : []), [data]);
  const visibleKinds = useMemo(() => kindCounts.filter((k) => k.count > 0), [kindCounts]);

  const grouped = useMemo(
    () =>
      data ? groupEntriesByLetter(data.entries, activeKind, languageChoice, trimmedFilter) : null,
    [data, activeKind, languageChoice, trimmedFilter],
  );

  const flat = useMemo(
    () => (grouped ? flattenSections(grouped.sections) : null),
    [grouped],
  );

  const heightCacheKey = useMemo(() => {
    if (!flat) return "";
    return `${languageChoice}\0${activeKind ?? ""}\0${trimmedFilter}\0${widthBucket ? "m" : "d"}\0${flat.rows.length}`;
  }, [flat, languageChoice, activeKind, trimmedFilter, widthBucket]);

  const bit = useMemo(() => {
    if (!flat) return null;
    const cached = readMeasuredHeights(heightCacheKey);
    if (cached && cached.length === flat.rows.length) {
      return new BinaryIndexedTree(cached);
    }
    const rowEst = widthBucket ? ESTIMATED_ROW_HEIGHT_MOBILE : ESTIMATED_ROW_HEIGHT_DESKTOP;
    const heights = new Float64Array(flat.rows.length);
    for (let i = 0; i < flat.rows.length; i += 1) {
      heights[i] = flat.rows[i].kind === "heading" ? ESTIMATED_HEADING_HEIGHT : rowEst;
    }
    return new BinaryIndexedTree(heights);
  }, [flat, widthBucket, heightCacheKey]);

  const hasAttested = useMemo(
    () => Boolean(grouped?.sections.some((sec) => sec.entries.some((e) => e.attested))),
    [grouped],
  );

  const [visibleRange, setVisibleRange] = useState<VisibleRange>(() => {
    if (!bit || !flat) return { startIndex: 0, endIndex: 50 };
    return computeVisibleRange(
      bit,
      flat.rows.length,
      0,
      typeof window !== "undefined" ? window.innerHeight : 900,
      OVERSCAN_BEFORE,
      OVERSCAN_AFTER,
    );
  });

  const effectiveRange: VisibleRange = useMemo(() => {
    if (!flat || flat.rows.length === 0) return { startIndex: 0, endIndex: -1 };
    const maxIdx = flat.rows.length - 1;
    const start = Math.max(0, Math.min(maxIdx, visibleRange.startIndex));
    const end = Math.max(start, Math.min(maxIdx, visibleRange.endIndex));
    return { startIndex: start, endIndex: end };
  }, [flat, visibleRange]);

  const sliced = useMemo(() => {
    if (!flat || !bit) {
      return { outerTopSpacerPx: 0, slices: [], outerBottomSpacerPx: 0 };
    }
    void layoutTick;
    return sliceVisibleSections(flat.rows, bit, effectiveRange.startIndex, effectiveRange.endIndex);
  }, [flat, bit, effectiveRange.startIndex, effectiveRange.endIndex, layoutTick]);

  const effectiveActiveLetter = useMemo(() => {
    if (!grouped || grouped.sections.length === 0) return "";
    if (activeLetter && grouped.sections.some((s) => s.letter === activeLetter)) {
      return activeLetter;
    }
    if (urlLetter && grouped.sections.some((s) => s.letter === urlLetter)) {
      return urlLetter;
    }
    return grouped.sections[0].letter;
  }, [grouped, activeLetter, urlLetter]);

  const fallbackPosKey = `latest:${languageChoice}:${activeKind ?? ""}:${trimmedFilter}`;

  const saveCurrentBrowsePosition = useCallback(
    (anchorEntryId: string | null = null, anchorViewportTop = 0) => {
      if (!flat || !bit) return;
      const container = listBodyRef.current;
      const scrollTop = container?.scrollTop ?? 0;
      let resolvedId = anchorEntryId;
      let resolvedTop = anchorViewportTop;
      let resolvedLetter: string | null = null;

      if (resolvedId) {
        const idx = flat.indexByEntryId.get(resolvedId);
        if (idx !== undefined) {
          resolvedLetter = flat.rows[idx]?.letter ?? null;
        }
      } else if (container) {
        const offset = Math.max(0, scrollTop + 48);
        const idx = bit.findIndexForOffset(offset);
        const row = flat.rows[idx];
        if (row) {
          resolvedLetter = row.letter;
          if (row.kind === "entry") {
            resolvedId = row.entry.id;
            resolvedTop = bit.prefixSum(idx) - scrollTop;
          }
        }
      }

      const pos: SavedBrowsePosition = {
        language: languageChoice,
        kind: activeKind,
        filter: trimmedFilter,
        scrollY: scrollTop,
        anchorEntryId: resolvedId,
        anchorLetter: resolvedLetter,
        anchorViewportTop: resolvedTop,
      };
      saveBrowsePosition(location.key, pos);
      saveBrowsePosition(fallbackPosKey, pos);
      if (heightCacheKey) {
        saveMeasuredHeights(heightCacheKey, bit.snapshot());
      }
    },
    [flat, bit, languageChoice, activeKind, trimmedFilter, location.key, fallbackPosKey, heightCacheKey],
  );

  const updateVisibleRangeForScroll = useCallback(
    (scrollTopOverride?: number) => {
      if (!flat || !bit) return;
      const container = listBodyRef.current;
      const scrollOffset = Math.max(0, scrollTopOverride ?? container?.scrollTop ?? 0);
      const viewHeight =
        container && container.clientHeight > 0
          ? container.clientHeight
          : typeof window !== "undefined"
            ? window.innerHeight
            : 700;
      const next = computeVisibleRange(
        bit,
        flat.rows.length,
        scrollOffset,
        viewHeight,
        OVERSCAN_BEFORE,
        OVERSCAN_AFTER,
      );
      setVisibleRange((prev) =>
        prev.startIndex === next.startIndex && prev.endIndex === next.endIndex ? prev : next,
      );
    },
    [flat, bit],
  );

  const cancelJump = useCallback((opts?: { stopSmooth?: boolean }) => {
    const wasJumping = scrollLockRef.current;
    jumpIdRef.current += 1;
    scrollLockRef.current = false;
    pendingFocusLetterRef.current = null;
    const cleanup = cleanupJumpRef.current;
    cleanupJumpRef.current = null;
    if (cleanup) cleanup();
    const container = listBodyRef.current;
    if (opts?.stopSmooth && wasJumping && container) {
      container.scrollTo({ top: container.scrollTop, behavior: "instant" });
    }
  }, []);

  const focusPendingHeading = useCallback(() => {
    const target = pendingFocusLetterRef.current;
    if (!target) return;
    const heading = headingRefs.current.get(target);
    if (heading) {
      heading.focus({ preventScroll: true });
      pendingFocusLetterRef.current = null;
    }
  }, []);

  const computeTargetTopForLetter = useCallback(
    (letter: string): number | null => {
      if (!flat || !bit) return null;
      const headingIdx = flat.sectionStartByLetter.get(letter);
      if (headingIdx === undefined) return null;
      return clampScrollTop(listBodyRef.current, bit.prefixSum(headingIdx));
    },
    [flat, bit],
  );

  const scrollToLetter = useCallback(
    (letter: string, opts: { smooth: boolean; focus: boolean }) => {
      const container = listBodyRef.current;
      if (!flat || !bit || !container) return;
      const headingIdx = flat.sectionStartByLetter.get(letter);
      if (headingIdx === undefined) return;
      cancelJump();
      const jumpId = jumpIdRef.current;

      scrollLockRef.current = true;
      if (opts.focus) {
        pendingFocusLetterRef.current = letter;
        const existingHeading = headingRefs.current.get(letter);
        if (existingHeading) {
          existingHeading.focus({ preventScroll: true });
          pendingFocusLetterRef.current = null;
        }
      }

      const targetTop = computeTargetTopForLetter(letter);
      if (targetTop === null) {
        scrollLockRef.current = false;
        return;
      }

      const delta = targetTop - container.scrollTop;
      const useSmooth =
        opts.smooth && !prefersReducedMotion() && Math.abs(delta) > DRIFT_TOLERANCE_PX;

      if (!useSmooth) {
        updateVisibleRangeForScroll(targetTop);
      }
      container.scrollTo({ top: targetTop, behavior: useSmooth ? "smooth" : "instant" });

      const finish = () => {
        if (jumpIdRef.current !== jumpId) return;
        scrollLockRef.current = false;
        cleanupJumpRef.current = null;
        focusPendingHeading();
      };

      const scheduleNextFrame = (fn: () => void) => {
        let raf1 = 0;
        let raf2 = 0;
        let cancelled = false;
        raf1 = window.requestAnimationFrame(() => {
          if (cancelled || jumpIdRef.current !== jumpId) return;
          raf2 = window.requestAnimationFrame(() => {
            if (cancelled || jumpIdRef.current !== jumpId) return;
            cleanupJumpRef.current = null;
            fn();
          });
        });
        cleanupJumpRef.current = () => {
          cancelled = true;
          if (raf1 !== 0) window.cancelAnimationFrame(raf1);
          if (raf2 !== 0) window.cancelAnimationFrame(raf2);
        };
      };

      const scheduleDelayedFrame = (delayMs: number, fn: () => void) => {
        let rafId = 0;
        let cancelled = false;
        const timerId = window.setTimeout(() => {
          if (cancelled || jumpIdRef.current !== jumpId) return;
          rafId = window.requestAnimationFrame(() => {
            if (cancelled || jumpIdRef.current !== jumpId) return;
            cleanupJumpRef.current = null;
            fn();
          });
        }, delayMs);
        cleanupJumpRef.current = () => {
          cancelled = true;
          window.clearTimeout(timerId);
          if (rafId !== 0) window.cancelAnimationFrame(rafId);
        };
      };

      const runCorrection = (attempts: number, stablePhase: number) => {
        if (jumpIdRef.current !== jumpId) return;
        focusPendingHeading();
        const currentContainer = listBodyRef.current;
        if (!currentContainer) {
          finish();
          return;
        }
        const section = sectionRefs.current.get(letter);
        if (!section) {
          const fallbackTop = computeTargetTopForLetter(letter);
          if (fallbackTop === null || attempts >= MAX_CORRECTION_ATTEMPTS) {
            finish();
            return;
          }
          updateVisibleRangeForScroll(fallbackTop);
          currentContainer.scrollTo({ top: fallbackTop, behavior: "instant" });
          scheduleNextFrame(() => runCorrection(attempts + 1, 0));
          return;
        }
        const drift =
          section.getBoundingClientRect().top - currentContainer.getBoundingClientRect().top;
        const nextTop = clampScrollTop(currentContainer, currentContainer.scrollTop + drift);

        const nextDelta = nextTop - currentContainer.scrollTop;
        if (Math.abs(drift) <= DRIFT_TOLERANCE_PX || Math.abs(nextDelta) <= DRIFT_TOLERANCE_PX) {
          if (stablePhase === 0) {
            scheduleNextFrame(() => runCorrection(attempts, 1));
            return;
          }
          if (stablePhase === 1) {
            scheduleDelayedFrame(SETTLE_CONFIRM_MS, () => runCorrection(attempts, 2));
            return;
          }
          finish();
          return;
        }
        if (attempts >= MAX_CORRECTION_ATTEMPTS) {
          finish();
          return;
        }
        updateVisibleRangeForScroll(nextTop);
        currentContainer.scrollTo({ top: nextTop, behavior: "instant" });
        scheduleNextFrame(() => runCorrection(attempts + 1, 0));
      };

      if (useSmooth) {
        let triggered = false;
        const startedAt = Date.now();
        let lastY = container.scrollTop;
        let idleTicks = 0;

        const trigger = () => {
          if (triggered || jumpIdRef.current !== jumpId) return;
          triggered = true;
          const cleanup = cleanupJumpRef.current;
          cleanupJumpRef.current = null;
          if (cleanup) cleanup();
          scheduleNextFrame(() => runCorrection(0, 0));
        };

        const intervalId = window.setInterval(() => {
          const y = listBodyRef.current?.scrollTop ?? 0;
          if (Math.abs(y - lastY) < 1) {
            idleTicks += 1;
          } else {
            idleTicks = 0;
            lastY = y;
          }
          if (idleTicks >= 2 || Date.now() - startedAt >= SMOOTH_MAX_WAIT_MS) {
            trigger();
          }
        }, SMOOTH_POLL_MS);

        container.addEventListener("scrollend", trigger, { once: true });
        cleanupJumpRef.current = () => {
          window.clearInterval(intervalId);
          container.removeEventListener("scrollend", trigger);
        };
      } else {
        scheduleNextFrame(() => runCorrection(0, 0));
      }
    },
    [
      flat,
      bit,
      cancelJump,
      computeTargetTopForLetter,
      focusPendingHeading,
      updateVisibleRangeForScroll,
    ],
  );

  // Measure rendered rows & headings after commit and anchor scroll position when
  // heights above the viewport shift during upward scrolling.
  useLayoutEffect(() => {
    if (!bit || !flat || !listBodyRef.current) return;
    const container = listBodyRef.current;
    const nodes = container.querySelectorAll<HTMLElement>("[data-vindex]");
    let anyChanged = false;
    let aboveViewportDelta = 0;

    for (const node of nodes) {
      const rawIdx = node.getAttribute("data-vindex");
      if (rawIdx === null) continue;
      const vIndex = Number(rawIdx);
      if (!Number.isInteger(vIndex) || vIndex < 0 || vIndex >= bit.length) continue;
      const measured = node.getBoundingClientRect().height;
      if (measured <= 0) continue;
      const prev = bit.get(vIndex);
      if (Math.abs(measured - prev) <= 0.5) continue;

      const delta = bit.set(vIndex, measured);
      if (delta !== 0) {
        anyChanged = true;
        if (!scrollLockRef.current && !restoringPopRef.current) {
          const itemTop = bit.prefixSum(vIndex);
          if (itemTop + prev <= container.scrollTop) {
            aboveViewportDelta += delta;
          }
        }
      }
    }

    if (anyChanged) {
      if (Math.abs(aboveViewportDelta) > 0.5) {
        container.scrollTop += aboveViewportDelta;
      }
      setLayoutTick((t) => t + 1);
    }
    focusPendingHeading();
  }, [sliced, bit, flat, focusPendingHeading]);

  // Reset height estimates only when the list crosses the desktop/mobile layout breakpoint.
  useEffect(() => {
    const node = listCardRef.current;
    const checkWidth = () => {
      const narrow = isNarrowViewport();
      setWidthBucket((prev) => (prev === narrow ? prev : narrow));
    };
    window.addEventListener("resize", checkWidth);
    if (!node || typeof ResizeObserver === "undefined") {
      return () => window.removeEventListener("resize", checkWidth);
    }
    const observer = new ResizeObserver(() => {
      checkWidth();
      setLayoutTick((t) => t + 1);
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", checkWidth);
    };
  }, []);

  // Recompute visible window when flat list changes (language, kind, or filter change).
  useEffect(() => {
    if (!flat || !bit) return;
    updateVisibleRangeForScroll();
  }, [flat, bit, updateVisibleRangeForScroll]);

  // Sync deferred filter text to ?filter= in URL and return to list top on new filters.
  useEffect(() => {
    const urlTrimmed = urlFilter.trim();
    if (trimmedFilter === urlTrimmed) return;
    const next = new URLSearchParams(searchParams);
    if (trimmedFilter) {
      next.set("filter", trimmedFilter);
    } else {
      next.delete("filter");
    }
    setSearchParams(next, { replace: true });
    if (filterScrolledRef.current !== trimmedFilter) {
      filterScrolledRef.current = trimmedFilter;
      if (listBodyRef.current) {
        listBodyRef.current.scrollTo({ top: 0, behavior: "instant" });
      }
      updateVisibleRangeForScroll(0);
    }
  }, [trimmedFilter, urlFilter, searchParams, setSearchParams, updateVisibleRangeForScroll]);

  // Restore exact Back position when returning via browser Back/Forward.
  useEffect(() => {
    const container = listBodyRef.current;
    if (!flat || !bit || !container) return;
    if (navigationType !== "POP") {
      restoredPopKeyRef.current = null;
      return;
    }
    const popId = `${location.key}\0${languageChoice}\0${activeKind ?? ""}\0${trimmedFilter}`;
    if (restoredPopKeyRef.current === popId) return;

    const saved = readBrowsePosition(location.key) ?? readBrowsePosition(fallbackPosKey);
    if (
      !saved ||
      saved.language !== languageChoice ||
      saved.kind !== activeKind ||
      saved.filter !== trimmedFilter
    ) {
      return;
    }

    restoredPopKeyRef.current = popId;
    restoredUrlLetterRef.current = `${activeKind ?? ""}\0${urlLetter ?? ""}`;
    restoringPopRef.current = true;

    let targetY = clampScrollTop(container, saved.scrollY);
    if (saved.anchorEntryId) {
      const idx = flat.indexByEntryId.get(saved.anchorEntryId);
      if (idx !== undefined) {
        targetY = clampScrollTop(container, bit.prefixSum(idx) - saved.anchorViewportTop);
      }
    }

    updateVisibleRangeForScroll(targetY);
    container.scrollTo({ top: targetY, behavior: "instant" });

    const rafId = window.requestAnimationFrame(() => {
      if (saved.anchorLetter) {
        setActiveLetter(saved.anchorLetter);
      }
      const c = listBodyRef.current;
      if (saved.anchorEntryId && flat.indexByEntryId.has(saved.anchorEntryId) && c) {
        const idx = flat.indexByEntryId.get(saved.anchorEntryId)!;
        const rowEl = c.querySelector<HTMLElement>(`[data-vindex="${idx}"]`);
        if (rowEl) {
          const drift =
            rowEl.getBoundingClientRect().top -
            c.getBoundingClientRect().top -
            saved.anchorViewportTop;
          if (Math.abs(drift) > 1) {
            c.scrollTo({ top: clampScrollTop(c, c.scrollTop + drift), behavior: "instant" });
          }
        }
      }
      restoringPopRef.current = false;
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      restoringPopRef.current = false;
    };
  }, [
    flat,
    bit,
    navigationType,
    location.key,
    languageChoice,
    activeKind,
    trimmedFilter,
    fallbackPosKey,
    urlLetter,
    updateVisibleRangeForScroll,
  ]);

  // Restore ?letter= position on direct link when no POP scroll restoration applied.
  useEffect(() => {
    if (!grouped || !flat || !urlLetter) {
      restoredUrlLetterRef.current = null;
      return;
    }
    const restoreKey = `${activeKind ?? ""}\0${urlLetter}`;
    if (restoredUrlLetterRef.current === restoreKey) return;
    if (!grouped.sections.some((s) => s.letter === urlLetter)) return;
    restoredUrlLetterRef.current = restoreKey;
    let ran = false;
    const rafId = window.requestAnimationFrame(() => {
      ran = true;
      setActiveLetter(urlLetter);
      scrollToLetter(urlLetter, { smooth: false, focus: false });
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      if (!ran && restoredUrlLetterRef.current === restoreKey) {
        restoredUrlLetterRef.current = null;
      }
    };
  }, [grouped, flat, urlLetter, activeKind, scrollToLetter]);

  // Cancel scroll lock and pending correction immediately on direct user input.
  useEffect(() => {
    const container = listBodyRef.current;
    const onUserInput = () => cancelJump({ stopSmooth: true });
    window.addEventListener("wheel", onUserInput, { passive: true });
    window.addEventListener("touchstart", onUserInput, { passive: true });
    window.addEventListener("keydown", onUserInput, { passive: true });
    container?.addEventListener("wheel", onUserInput, { passive: true });
    container?.addEventListener("touchstart", onUserInput, { passive: true });
    return () => {
      window.removeEventListener("wheel", onUserInput);
      window.removeEventListener("touchstart", onUserInput);
      window.removeEventListener("keydown", onUserInput);
      container?.removeEventListener("wheel", onUserInput);
      container?.removeEventListener("touchstart", onUserInput);
      cancelJump();
    };
  }, [cancelJump]);

  // Combined O(log N) scroll-spy and virtual window update on the inner list container.
  useEffect(() => {
    const container = listBodyRef.current;
    if (!container || !grouped || !flat || !bit || grouped.sections.length === 0) return;
    let rafId = 0;

    const onScrollOrResize = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const c = listBodyRef.current;
        if (!c) return;
        updateVisibleRangeForScroll(c.scrollTop);

        if (!scrollLockRef.current) {
          const sections = grouped.sections;
          const atBottom = c.clientHeight + c.scrollTop >= c.scrollHeight - 8;
          if (atBottom) {
            setActiveLetter(sections[sections.length - 1].letter);
          } else {
            const offset = Math.max(0, c.scrollTop + 48);
            const idx = bit.findIndexForOffset(offset);
            const row = flat.rows[idx];
            setActiveLetter(row ? row.letter : sections[0].letter);
          }
          saveCurrentBrowsePosition();
        }
      });
    };

    container.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });
    return () => {
      container.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, [grouped, flat, bit, updateVisibleRangeForScroll, saveCurrentBrowsePosition]);

  function updateParams(
    nextKind: WordKindId | null,
    nextLetter: string | null,
    nextFilter: string = trimmedFilter,
  ) {
    const next = new URLSearchParams();
    if (nextKind) next.set("kind", nextKind);
    if (nextLetter) next.set("letter", nextLetter);
    if (nextFilter) next.set("filter", nextFilter);
    setSearchParams(next, { replace: true });
  }

  function handleJumpToLetter(letter: string) {
    setActiveLetter(letter);
    restoredUrlLetterRef.current = `${activeKind ?? ""}\0${letter}`;
    updateParams(activeKind, letter);
    scrollToLetter(letter, { smooth: true, focus: true });
  }

  function handleToggleKind(kindId: WordKindId) {
    const nextKind = activeKind === kindId ? null : kindId;
    const nextLetter =
      urlLetter &&
      data &&
      groupEntriesByLetter(data.entries, nextKind, languageChoice, trimmedFilter).sections.some(
        (s) => s.letter === urlLetter,
      )
        ? urlLetter
        : null;
    restoredUrlLetterRef.current = nextLetter ? `${nextKind ?? ""}\0${nextLetter}` : null;
    setActiveLetter(nextLetter ?? "");
    updateParams(nextKind, nextLetter);
  }

  function handleClearKind() {
    restoredUrlLetterRef.current = urlLetter ? `\0${urlLetter}` : null;
    updateParams(null, urlLetter);
  }

  function handleClearAllFilters() {
    setFilterInput("");
    restoredUrlLetterRef.current = urlLetter ? `\0${urlLetter}` : null;
    updateParams(null, urlLetter, "");
  }

  if (
    status === "loading" ||
    (languageChoice === "non" && needsOldNorse && oldNorseState.status !== "error") ||
    (status === "ready" && !indexResult)
  ) {
    const langName = languageLabel(languageChoice);
    const activeIndexProgress =
      indexProgressState?.key === indexKey ? indexProgressState.progress : null;

    let statusText = `Loading ${langName} word list...`;
    let progressPct: number | null = null;
    let progressLabel = `${langName} word list loading progress`;

    if (status === "loading") {
      const p = coreProgress;
      const total = p?.totalBytes ?? 0;
      const loaded = p?.loadedBytes ?? 0;
      if (p?.phase === "verifying") {
        statusText = "Checking Proto-Germanic dictionary signatures...";
      } else if (p?.phase === "opening") {
        statusText = "Opening Proto-Germanic dictionary...";
      } else if (total > 0) {
        statusText = `Downloading Proto-Germanic dictionary (${formatBytesMb(loaded)} of ${formatBytesMb(total)})...`;
        progressPct = Math.min(100, Math.round((loaded / total) * 100));
        progressLabel = "Proto-Germanic dictionary download progress";
      } else if (loaded > 0) {
        statusText = `Downloading Proto-Germanic dictionary (${formatBytesMb(loaded)})...`;
      } else {
        statusText = "Loading Proto-Germanic dictionary...";
      }
    } else if (languageChoice === "non" && needsOldNorse) {
      const p = oldNorseState.progress;
      const total = p?.totalBytes || oldNorsePack.sizeBytes || 0;
      const loaded = p?.loadedBytes ?? 0;
      if (p?.phase === "verifying") {
        statusText = "Checking Old Norse dictionary signatures...";
      } else if (p?.phase === "opening") {
        statusText = "Opening Old Norse dictionary...";
      } else if (total > 0) {
        statusText = `Downloading Old Norse dictionary (${formatBytesMb(loaded)} of ${formatBytesMb(total)})...`;
        progressPct = Math.min(100, Math.round((loaded / total) * 100));
        progressLabel = "Old Norse dictionary download progress";
      } else if (loaded > 0) {
        statusText = `Downloading Old Norse dictionary (${formatBytesMb(loaded)})...`;
      } else {
        statusText = "Loading Old Norse dictionary...";
      }
    } else if (activeIndexProgress) {
      const { loadedBytes, totalBytes } = activeIndexProgress;
      if (totalBytes > 0 && loadedBytes <= totalBytes) {
        statusText = `Downloading ${langName} word list (${formatBytesMb(loadedBytes)} of ${formatBytesMb(totalBytes)})...`;
        progressPct = Math.min(100, Math.round((loadedBytes / totalBytes) * 100));
      } else if (loadedBytes > 0) {
        statusText = `Downloading ${langName} word list (${formatBytesMb(loadedBytes)})...`;
      }
    }

    return (
      <WordBrowseSkeleton
        title={`${langName} words`}
        lookup={lookup}
        onLookupChange={onLookupChange}
        onLookupSubmit={onLookupSubmit}
        statusText={statusText}
        progressPct={progressPct}
        progressLabel={progressLabel}
      />
    );
  }

  if (!data || !grouped || !flat || !bit) {
    const message =
      indexResult?.status === "unavailable"
        ? indexResult.message
        : import.meta.env.DEV
          ? "The word index is unavailable. Run npm run setup to build it."
          : "The word list could not be loaded right now. Please try again.";
    return (
      <div className="entry-page">
        <h1 className="section-heading">Entry lookup</h1>
        <EntryLookupForm
          lookup={lookup}
          onLookupChange={onLookupChange}
          onLookupSubmit={onLookupSubmit}
        />
        <section className="card" aria-label="Word index unavailable">
          <p className="entry-muted">{message}</p>
          <div className="error-actions">
            <button
              type="button"
              className="btn-primary error-retry-btn"
              onClick={() => {
                setLoadedIndex(null);
                setIndexProgressState(null);
                setIndexAttempt((n) => n + 1);
              }}
            >
              Try again
            </button>
          </div>
        </section>
      </div>
    );
  }

  const inscriptionsSources =
    meta?.info.inscriptions_packs && meta.info.inscriptions_packs.length > 0
      ? meta.info.inscriptions_packs.map((p) => p.source)
      : meta?.info.inscriptions_pack?.source
        ? [meta.info.inscriptions_pack.source]
        : [];
  const hasAnyFilter = Boolean(activeKind || trimmedFilter);

  return (
    <div
      className={
        mobileFiltersOpen
          ? "entry-page word-browse-page word-filters-open"
          : "entry-page word-browse-page"
      }
    >
      <div className="word-browse-top-bar">
        <h1 className="word-browse-title">All {data.count.toLocaleString()} words</h1>
        <button
          type="button"
          className="btn-secondary word-mobile-filters-btn"
          aria-expanded={mobileFiltersOpen}
          onClick={() => setMobileFiltersOpen((open) => !open)}
        >
          {mobileFiltersOpen
            ? "Hide filters"
            : activeKind
              ? "Filters (1)"
              : "Filters"}
        </button>
      </div>

      <div className="word-lookup-collapsible">
        <EntryLookupForm
          lookup={lookup}
          onLookupChange={onLookupChange}
          onLookupSubmit={onLookupSubmit}
        />
      </div>

      <div className="word-browse-layout">
        <div className="word-browse-content">
          <nav className="word-alpha-nav" aria-label="Jump to letter">
            {grouped.allLetters.map((letter) => {
              const count = grouped.letterCounts.get(letter) ?? 0;
              const isCurrent = count > 0 && effectiveActiveLetter === letter;
              return (
                <button
                  key={letter}
                  type="button"
                  className="word-alpha-btn"
                  disabled={count === 0}
                  aria-current={isCurrent ? "location" : undefined}
                  aria-label={letterAriaLabel(letter, count)}
                  title={letter === "runes" ? "Runes and signs" : undefined}
                  onClick={() => handleJumpToLetter(letter)}
                >
                  <span className="word-alpha-char">
                    {letter === "runes" ? "ᚱ" : letter === "þ" ? "þ" : letter}
                  </span>
                  <span className="word-alpha-count">{count.toLocaleString()}</span>
                </button>
              );
            })}
          </nav>

          <div ref={listCardRef} className="card word-list-card">
            <div className="word-list-toolbar">
              <input
                type="search"
                className="word-list-filter-input"
                aria-label="Filter this word list"
                placeholder="Filter words by spelling or meaning…"
                value={filterInput}
                onChange={(e) => setFilterInput(e.target.value)}
              />
              {filterInput && (
                <button
                  type="button"
                  className="word-clear-btn word-list-filter-clear"
                  onClick={() => setFilterInput("")}
                >
                  Clear
                </button>
              )}
            </div>

            {hasAnyFilter && (
              <div className="word-filter-bar" role="status" aria-live="polite">
                <span>
                  Showing <strong>{grouped.filteredCount.toLocaleString()}</strong>{" "}
                  {activeKind ? getWordKindLabel(activeKind).toLowerCase() : "words"}
                  {trimmedFilter ? ` matching “${trimmedFilter}”` : ""}
                </span>
                <button
                  type="button"
                  className="word-clear-btn"
                  onClick={trimmedFilter && activeKind ? handleClearAllFilters : trimmedFilter ? () => setFilterInput("") : handleClearKind}
                >
                  Clear filter
                </button>
              </div>
            )}

            <div
              ref={listBodyRef}
              className="word-virtual-list wurda-scroll"
              tabIndex={0}
              role="region"
              aria-label="Word list"
              onKeyDown={(e) => {
                const el = e.currentTarget;
                if (e.key === "Home") {
                  e.preventDefault();
                  cancelJump({ stopSmooth: true });
                  updateVisibleRangeForScroll(0);
                  el.scrollTo({ top: 0, behavior: "instant" });
                } else if (e.key === "End") {
                  e.preventDefault();
                  cancelJump({ stopSmooth: true });
                  const target = Math.max(0, bit.total() - el.clientHeight);
                  updateVisibleRangeForScroll(target);
                  el.scrollTo({ top: target, behavior: "instant" });
                } else if (e.key === "PageDown") {
                  e.preventDefault();
                  cancelJump({ stopSmooth: true });
                  el.scrollBy({ top: Math.max(120, el.clientHeight * 0.85), behavior: "instant" });
                } else if (e.key === "PageUp") {
                  e.preventDefault();
                  cancelJump({ stopSmooth: true });
                  el.scrollBy({ top: -Math.max(120, el.clientHeight * 0.85), behavior: "instant" });
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  cancelJump({ stopSmooth: true });
                  el.scrollBy({ top: 44, behavior: "instant" });
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  cancelJump({ stopSmooth: true });
                  el.scrollBy({ top: -44, behavior: "instant" });
                }
              }}
            >
              {grouped.sections.length === 0 ? (
                <p className="entry-muted word-empty-msg">No words match this filter.</p>
              ) : (
                <>
                  {sliced.outerTopSpacerPx > 0 && (
                    <div
                      className="word-virtual-spacer"
                      aria-hidden="true"
                      style={{ height: sliced.outerTopSpacerPx }}
                    />
                  )}

                  {sliced.slices.map((slice) => (
                    <section
                      key={slice.letter}
                      className="word-letter-section"
                      data-letter={slice.letter}
                      ref={(el) => {
                        if (el) {
                          sectionRefs.current.set(slice.letter, el);
                        } else {
                          sectionRefs.current.delete(slice.letter);
                        }
                      }}
                    >
                      <h2
                        id={letterHeadingId(slice.letter)}
                        data-vindex={slice.headingIndex}
                        tabIndex={-1}
                        className="word-letter-heading"
                        ref={(el) => {
                          if (el) {
                            headingRefs.current.set(slice.letter, el);
                          } else {
                            headingRefs.current.delete(slice.letter);
                          }
                        }}
                      >
                        <span>{formatLetterHeading(slice.letter)}</span>
                        <span className="word-letter-count">
                          {slice.sectionCount.toLocaleString()}{" "}
                          {slice.sectionCount === 1 ? "word" : "words"}
                        </span>
                      </h2>

                      {slice.innerTopSpacerPx > 0 && (
                        <div
                          className="word-virtual-spacer"
                          aria-hidden="true"
                          style={{ height: slice.innerTopSpacerPx }}
                        />
                      )}

                      <ul
                        className="word-chunk"
                        aria-label={`Words starting with ${formatLetterHeading(slice.letter)}`}
                      >
                        {slice.entries.map((item) => {
                          const label = labelForFlag(item.entry.attested);
                          return (
                            <li
                              key={item.entry.id}
                              data-vindex={item.vIndex}
                              className="word-row"
                              aria-setsize={slice.sectionCount}
                              aria-posinset={item.indexInSection + 1}
                            >
                              <Link
                                to={entryHref(item.entry.id)}
                                className="word-row-lemma"
                                draggable={false}
                                onClick={(e) => {
                                  const row = (e.currentTarget as HTMLElement).closest(".word-row");
                                  const container = listBodyRef.current;
                                  const top =
                                    row && container
                                      ? row.getBoundingClientRect().top -
                                        container.getBoundingClientRect().top
                                      : 0;
                                  saveCurrentBrowsePosition(item.entry.id, top);
                                }}
                              >
                                {renderLemma(item.entry.lemma, label)}
                              </Link>
                              <span className="word-row-gloss">{item.entry.gloss}</span>
                              {item.entry.attested && (
                                <span className="word-row-badge">
                                  {entryLanguageCode(item.entry.id) === "gmq-ogt" && (
                                    <LanguageBadge language="gmq-ogt" compact />
                                  )}
                                  <LabelPill label={ATTESTED_LABEL} showInscriptions={false} />
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>

                      {slice.innerBottomSpacerPx > 0 && (
                        <div
                          className="word-virtual-spacer"
                          aria-hidden="true"
                          style={{ height: slice.innerBottomSpacerPx }}
                        />
                      )}
                    </section>
                  ))}

                  {sliced.outerBottomSpacerPx > 0 && (
                    <div
                      className="word-virtual-spacer"
                      aria-hidden="true"
                      style={{ height: sliced.outerBottomSpacerPx }}
                    />
                  )}
                </>
              )}
            </div>

            {inscriptionsSources.length > 0 && hasAttested && (
              <div className="word-list-attribution">
                <p className="print-only-note">
                  Printed view shows the currently visible slice of {data.count.toLocaleString()}{" "}
                  words. Open the web page to browse all entries.
                </p>
                <InscriptionAttribution sources={inscriptionsSources} />
              </div>
            )}
          </div>
        </div>

        <aside className="word-browse-aside">
          {recentEntries.length > 0 && (
            <section className="card word-recent-card" aria-label="Recently opened">
              <h2 className="section-heading">Recently opened</h2>
              <ul className="word-recent-list">
                {recentEntries.map((item) => {
                  const label = labelForFlag(item.attested);
                  return (
                    <li key={item.id} className="word-recent-item">
                      <div className="word-recent-head">
                        <Link
                          to={entryHref(item.id)}
                          className="word-recent-lemma"
                          draggable={false}
                        >
                          {renderLemma(item.lemma, label)}
                        </Link>
                        {item.attested && (
                          <LabelPill label={ATTESTED_LABEL} showInscriptions={false} />
                        )}
                      </div>
                      {item.gloss && <span className="word-recent-gloss">{item.gloss}</span>}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {visibleKinds.length > 0 && (
            <section className="card word-kind-card" aria-label="By kind of word">
              <div className="word-kind-header">
                <h2 className="section-heading">By kind of word</h2>
                {activeKind && (
                  <button type="button" className="word-clear-btn" onClick={handleClearKind}>
                    Clear
                  </button>
                )}
              </div>
              <div className="word-kind-list" role="group" aria-label="Filter by kind of word">
                {visibleKinds.map((kind) => {
                  const pressed = activeKind === kind.id;
                  return (
                    <button
                      key={kind.id}
                      type="button"
                      className="word-kind-btn"
                      aria-pressed={pressed}
                      onClick={() => handleToggleKind(kind.id)}
                    >
                      <span className="word-kind-label">{kind.label}</span>
                      <span className="word-kind-count">{kind.count.toLocaleString()}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
