import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useLanguage } from "../context/LanguageContext";
import { useWurda } from "../context/WurdaContext";
import { entryHref, renderLemma } from "../lib/format";
import { languageForEntryId } from "../lib/pairings";
import { readRecentEntries, type RecentEntry } from "../lib/recentEntries";
import {
  chunkEntries,
  countByWordKind,
  formatLetterHeading,
  getWordKindLabel,
  groupEntriesByLetter,
  letterAriaLabel,
  letterHeadingId,
  parseWordKind,
  type WordKindId,
} from "../lib/wordBrowse";
import { loadWordIndex, type WordIndexEntry, type WordIndexLoadResult } from "../lib/wordIndex";
import type { Label } from "../wasm/pkg/web/types";
import { LabelPill } from "./LabelPill";
import { LanguageBadge } from "./LanguageBadge";
import { InscriptionAttribution } from "./InscriptionAttribution";

const CHUNK_SIZE = 50;
const ESTIMATED_ROW_HEIGHT = 44;
const MAX_CORRECTION_ATTEMPTS = 20;
const DRIFT_TOLERANCE_PX = 2;
const SMOOTH_POLL_MS = 80;
const SMOOTH_MAX_WAIT_MS = 1600;
const SETTLE_CONFIRM_MS = 120;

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

function getStickyOffset(): number {
  const strip = document.querySelector(".tab-strip-shell");
  if (!strip) return 0;
  return Math.ceil(strip.getBoundingClientRect().height);
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function computeSectionScroll(section: HTMLElement) {
  const offset = getStickyOffset();
  const drift = section.getBoundingClientRect().top - offset;
  const maxScrollY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const targetTop = Math.min(maxScrollY, Math.max(0, window.scrollY + drift));
  return { drift, targetTop, delta: targetTop - window.scrollY };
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

export function WordBrowseView({
  lookup,
  onLookupChange,
  onLookupSubmit,
}: {
  lookup: string;
  onLookupChange: (value: string) => void;
  onLookupSubmit: (event: FormEvent) => void;
}) {
  const { status, meta } = useWurda();
  const { languageChoice, oldNorsePack, oldNorseState, loadOldNorse } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const [indexState, setIndexState] = useState<WordIndexLoadResult | null>(null);
  const [indexAttempt, setIndexAttempt] = useState(0);
  const [recentEntries] = useState<RecentEntry[]>(() => readRecentEntries());
  const [stickyOffset, setStickyOffset] = useState<number>(() => getStickyOffset());

  const needsOldNorse =
    (languageChoice === "non" || languageChoice === "both") && !oldNorsePack.loaded;
  const groupLanguage = languageChoice;

  useEffect(() => {
    if (!needsOldNorse || status !== "ready") return;
    if (!oldNorsePack.available) return;
    if (oldNorseState.status === "loading" || oldNorseState.status === "error") return;
    void loadOldNorse();
  }, [needsOldNorse, status, oldNorsePack.available, oldNorseState.status, loadOldNorse]);

  const activeKind = parseWordKind(searchParams.get("kind"));
  const urlLetter = searchParams.get("letter");
  const [activeLetter, setActiveLetter] = useState<string>(urlLetter ?? "");

  const listCardRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());
  const headingRefs = useRef<Map<string, HTMLHeadingElement>>(new Map());
  const jumpIdRef = useRef<number>(0);
  const scrollLockRef = useRef<boolean>(false);
  const cleanupJumpRef = useRef<(() => void) | null>(null);
  const restoredUrlLetterRef = useRef<string | null>(null);

  useEffect(() => {
    const updateOffset = () => setStickyOffset(getStickyOffset());
    updateOffset();
    const strip = document.querySelector(".tab-strip-shell");
    window.addEventListener("resize", updateOffset);
    if (!strip || typeof ResizeObserver === "undefined") {
      return () => window.removeEventListener("resize", updateOffset);
    }
    const observer = new ResizeObserver(updateOffset);
    observer.observe(strip);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateOffset);
    };
  }, []);

  useEffect(() => {
    if (status !== "ready" || !meta) return;
    if (languageChoice === "non" && !oldNorsePack.loaded) return;
    let active = true;
    const nonFile = meta.packMeta.optionalPacks?.non?.wordIndex ?? "word-index-non.json";

    const loadAll = async (): Promise<WordIndexLoadResult> => {
      if (languageChoice === "gem-pro") {
        return loadWordIndex(meta.info, fetch, {
          file: meta.packMeta.wordIndex,
          forceReload: indexAttempt > 0,
        });
      }
      if (languageChoice === "non") {
        return loadWordIndex(meta.info, fetch, {
          file: nonFile,
          language: "non",
          forceReload: indexAttempt > 0,
        });
      }
      const pgmcPromise = loadWordIndex(meta.info, fetch, {
        file: meta.packMeta.wordIndex,
        forceReload: indexAttempt > 0,
      });
      const nonPromise = oldNorsePack.loaded
        ? loadWordIndex(meta.info, fetch, {
            file: nonFile,
            language: "non",
            forceReload: indexAttempt > 0,
          })
        : Promise.resolve(null);
      const [pgmcRes, nonRes] = await Promise.all([pgmcPromise, nonPromise]);
      if (pgmcRes.status !== "ready") return pgmcRes;
      const merged: WordIndexEntry[] =
        nonRes && nonRes.status === "ready"
          ? [...pgmcRes.data.entries, ...nonRes.data.entries]
          : pgmcRes.data.entries;
      return {
        status: "ready",
        data: {
          format: 1,
          language: "both",
          lexiconRelease: pgmcRes.data.lexiconRelease,
          inscriptionsRelease: pgmcRes.data.inscriptionsRelease,
          count: merged.length,
          entries: merged,
        },
      };
    };

    void loadAll().then((result) => {
      if (active) setIndexState(result);
    });
    return () => {
      active = false;
    };
  }, [status, meta, languageChoice, oldNorsePack.loaded, indexAttempt]);

  const data = indexState?.status === "ready" ? indexState.data : null;

  const kindCounts = useMemo(() => (data ? countByWordKind(data.entries) : []), [data]);
  const visibleKinds = useMemo(() => kindCounts.filter((k) => k.count > 0), [kindCounts]);

  const grouped = useMemo(
    () => (data ? groupEntriesByLetter(data.entries, activeKind, groupLanguage) : null),
    [data, activeKind, groupLanguage],
  );

  const hasAttested = useMemo(
    () => Boolean(grouped?.sections.some((sec) => sec.entries.some((e) => e.attested))),
    [grouped],
  );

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

  const cancelJump = useCallback((opts?: { stopSmooth?: boolean }) => {
    const wasJumping = scrollLockRef.current;
    jumpIdRef.current += 1;
    scrollLockRef.current = false;
    const cleanup = cleanupJumpRef.current;
    cleanupJumpRef.current = null;
    if (cleanup) cleanup();
    if (opts?.stopSmooth && wasJumping) {
      window.scrollTo({ top: window.scrollY, behavior: "instant" });
    }
  }, []);

  const scrollToLetter = useCallback(
    (letter: string, opts: { smooth: boolean; focus: boolean }) => {
      cancelJump();
      const jumpId = jumpIdRef.current;
      const section = sectionRefs.current.get(letter);
      if (!section) return;
      const heading = headingRefs.current.get(letter);

      scrollLockRef.current = true;
      if (opts.focus) {
        heading?.focus({ preventScroll: true });
      }

      const { targetTop, delta } = computeSectionScroll(section);
      const useSmooth =
        opts.smooth && !prefersReducedMotion() && Math.abs(delta) > DRIFT_TOLERANCE_PX;

      window.scrollTo({ top: targetTop, behavior: useSmooth ? "smooth" : "instant" });

      const finish = () => {
        if (jumpIdRef.current !== jumpId) return;
        scrollLockRef.current = false;
        cleanupJumpRef.current = null;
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

      // Measure the section (not its sticky heading) and repeat until content-visibility settles.
      const runCorrection = (attempts: number, stablePhase: number) => {
        if (jumpIdRef.current !== jumpId) return;
        const currentSection = sectionRefs.current.get(letter);
        if (!currentSection) {
          finish();
          return;
        }
        const { drift, targetTop: nextTop, delta: nextDelta } = computeSectionScroll(currentSection);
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
        window.scrollTo({ top: nextTop, behavior: "instant" });
        scheduleNextFrame(() => runCorrection(attempts + 1, 0));
      };

      if (useSmooth) {
        let triggered = false;
        const startedAt = Date.now();
        let lastY = window.scrollY;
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
          const y = window.scrollY;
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

        window.addEventListener("scrollend", trigger, { once: true });
        cleanupJumpRef.current = () => {
          window.clearInterval(intervalId);
          window.removeEventListener("scrollend", trigger);
        };
      } else {
        scheduleNextFrame(() => runCorrection(0, 0));
      }
    },
    [cancelJump],
  );

  // Restore ?letter= position when the index loads or Back returns with a letter param.
  useEffect(() => {
    if (!grouped || !urlLetter) {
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
  }, [grouped, urlLetter, activeKind, scrollToLetter]);

  // Cancel scroll lock and pending correction immediately on direct user input.
  useEffect(() => {
    const onUserInput = () => cancelJump({ stopSmooth: true });
    window.addEventListener("wheel", onUserInput, { passive: true });
    window.addEventListener("touchstart", onUserInput, { passive: true });
    window.addEventListener("keydown", onUserInput, { passive: true });
    return () => {
      window.removeEventListener("wheel", onUserInput);
      window.removeEventListener("touchstart", onUserInput);
      window.removeEventListener("keydown", onUserInput);
      cancelJump();
    };
  }, [cancelJump]);

  // Scroll-spy: update current letter while scrolling and always highlight last letter at bottom.
  useEffect(() => {
    if (!grouped || grouped.sections.length === 0) return;
    let rafId = 0;

    const computeActive = () => {
      rafId = 0;
      if (scrollLockRef.current) return;
      const sections = grouped.sections;
      const listBottom = listCardRef.current?.getBoundingClientRect().bottom ?? Infinity;
      const docAtBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 8;
      if (docAtBottom || listBottom <= window.innerHeight + 8) {
        setActiveLetter(sections[sections.length - 1].letter);
        return;
      }

      const threshold = getStickyOffset() + 48;
      let current = sections[0].letter;
      for (const sec of sections) {
        const el = sectionRefs.current.get(sec.letter);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= threshold) {
          current = sec.letter;
        } else {
          break;
        }
      }
      setActiveLetter(current);
    };

    const onScroll = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(computeActive);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, [grouped]);

  function updateParams(nextKind: WordKindId | null, nextLetter: string | null) {
    const next = new URLSearchParams();
    if (nextKind) next.set("kind", nextKind);
    if (nextLetter) next.set("letter", nextLetter);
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
      groupEntriesByLetter(data.entries, nextKind, groupLanguage).sections.some(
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

  if (
    status === "loading" ||
    (languageChoice === "non" && needsOldNorse && oldNorseState.status !== "error") ||
    (status === "ready" && !indexState)
  ) {
    return (
      <div className="entry-page">
        <h1 className="section-heading">Entry lookup</h1>
        <EntryLookupForm
          lookup={lookup}
          onLookupChange={onLookupChange}
          onLookupSubmit={onLookupSubmit}
        />
        <p className="entry-muted" role="status">
          Loading word index…
        </p>
      </div>
    );
  }

  if (!data || !grouped) {
    const message =
      indexState?.status === "unavailable"
        ? indexState.message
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
                setIndexState(null);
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
  const stickyStyle = {
    "--word-browse-sticky-top": `${stickyOffset}px`,
  } as CSSProperties;

  return (
    <div className="entry-page word-browse-page" style={stickyStyle}>
      <h1 className="word-browse-title">All {data.count.toLocaleString()} words</h1>

      <EntryLookupForm
        lookup={lookup}
        onLookupChange={onLookupChange}
        onLookupSubmit={onLookupSubmit}
      />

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
                  onClick={() => handleJumpToLetter(letter)}
                >
                  <span className="word-alpha-char">{letter === "þ" ? "þ" : letter}</span>
                  <span className="word-alpha-count">{count.toLocaleString()}</span>
                </button>
              );
            })}
          </nav>

          <div ref={listCardRef} className="card word-list-card">
            {activeKind && (
              <div className="word-filter-bar" role="status" aria-live="polite">
                <span>
                  Showing <strong>{grouped.filteredCount.toLocaleString()}</strong>{" "}
                  {getWordKindLabel(activeKind).toLowerCase()}
                </span>
                <button type="button" className="word-clear-btn" onClick={handleClearKind}>
                  Clear filter
                </button>
              </div>
            )}

            {grouped.sections.length === 0 ? (
              <p className="entry-muted word-empty-msg">No words match this filter.</p>
            ) : (
              grouped.sections.map((section) => {
                const chunks = chunkEntries(section.entries, CHUNK_SIZE);
                return (
                  <section
                    key={section.letter}
                    className="word-letter-section"
                    data-letter={section.letter}
                    ref={(el) => {
                      if (el) {
                        sectionRefs.current.set(section.letter, el);
                      } else {
                        sectionRefs.current.delete(section.letter);
                      }
                    }}
                  >
                    <h2
                      id={letterHeadingId(section.letter)}
                      tabIndex={-1}
                      className="word-letter-heading"
                      ref={(el) => {
                        if (el) {
                          headingRefs.current.set(section.letter, el);
                        } else {
                          headingRefs.current.delete(section.letter);
                        }
                      }}
                    >
                      <span>{formatLetterHeading(section.letter)}</span>
                      <span className="word-letter-count">
                        {section.entries.length.toLocaleString()}{" "}
                        {section.entries.length === 1 ? "word" : "words"}
                      </span>
                    </h2>

                    {chunks.map((chunk, cidx) => (
                      <ul
                        key={`${section.letter}-${cidx}`}
                        className="word-chunk"
                        style={{
                          containIntrinsicBlockSize: `auto ${chunk.length * ESTIMATED_ROW_HEIGHT}px`,
                        }}
                      >
                        {chunk.map((entry) => {
                          const label = labelForFlag(entry.attested);
                          const entryLang = languageForEntryId(entry.id);
                          return (
                            <li key={entry.id} className="word-row">
                              <Link
                                to={entryHref(entry.id)}
                                className="word-row-lemma"
                                draggable={false}
                              >
                                {renderLemma(entry.lemma, label)}
                              </Link>
                              <span className="word-row-gloss">
                                {languageChoice === "both" && entryLang && (
                                  <>
                                    <LanguageBadge language={entryLang} compact />{" "}
                                  </>
                                )}
                                {entry.gloss}
                              </span>
                              {entry.attested && (
                                <span className="word-row-badge">
                                  <LabelPill label={ATTESTED_LABEL} showInscriptions={false} />
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    ))}
                  </section>
                );
              })
            )}

            {inscriptionsSources.length > 0 && hasAttested && (
              <div className="word-list-attribution">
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
