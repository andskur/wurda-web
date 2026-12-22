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

import { useWurda } from "../context/WurdaContext";
import { entryHref, renderLemma } from "../lib/format";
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
import { loadWordIndex, type WordIndexLoadResult } from "../lib/wordIndex";
import type { Label } from "../wasm/pkg/web/types";
import { LabelPill } from "./LabelPill";
import { RundataAttribution } from "./RundataAttribution";

const CHUNK_SIZE = 50;
const ESTIMATED_ROW_HEIGHT = 44;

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
  const [searchParams, setSearchParams] = useSearchParams();
  const [indexState, setIndexState] = useState<WordIndexLoadResult | null>(null);
  const [recentEntries] = useState<RecentEntry[]>(() => readRecentEntries());
  const [stickyOffset, setStickyOffset] = useState<number>(() => getStickyOffset());

  const activeKind = parseWordKind(searchParams.get("kind"));
  const urlLetter = searchParams.get("letter");
  const [activeLetter, setActiveLetter] = useState<string>(urlLetter ?? "");

  const listCardRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());
  const headingRefs = useRef<Map<string, HTMLHeadingElement>>(new Map());
  const scrollLockRef = useRef<number>(0);
  const settleTimerRef = useRef<number | null>(null);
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
    let active = true;
    void loadWordIndex(meta.info).then((result) => {
      if (active) setIndexState(result);
    });
    return () => {
      active = false;
    };
  }, [status, meta]);

  const data = indexState?.status === "ready" ? indexState.data : null;

  const kindCounts = useMemo(() => (data ? countByWordKind(data.entries) : []), [data]);
  const visibleKinds = useMemo(() => kindCounts.filter((k) => k.count > 0), [kindCounts]);

  const grouped = useMemo(
    () => (data ? groupEntriesByLetter(data.entries, activeKind) : null),
    [data, activeKind],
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

  const clearScrollLock = useCallback(() => {
    scrollLockRef.current = 0;
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  }, []);

  const scrollToLetter = useCallback(
    (letter: string, opts: { smooth: boolean; focus: boolean }) => {
      const heading = headingRefs.current.get(letter);
      if (!heading) return;

      const offset = getStickyOffset();
      const targetTop = Math.max(0, window.scrollY + heading.getBoundingClientRect().top - offset);
      const useSmooth = opts.smooth && !prefersReducedMotion();

      scrollLockRef.current = Date.now() + (useSmooth ? 700 : 250);
      window.scrollTo({ top: targetTop, behavior: useSmooth ? "smooth" : "auto" });

      if (opts.focus) {
        heading.focus({ preventScroll: true });
      }

      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
      // Correct landing position once content-visibility settles above-the-fold heights.
      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null;
        if (scrollLockRef.current === 0) return;
        const currentHeading = headingRefs.current.get(letter);
        if (!currentHeading) return;
        const currentOffset = getStickyOffset();
        const drift = currentHeading.getBoundingClientRect().top - currentOffset;
        if (Math.abs(drift) > 8) {
          window.scrollTo({
            top: Math.max(0, window.scrollY + drift),
            behavior: "auto",
          });
        }
        scrollLockRef.current = 0;
      }, useSmooth ? 550 : 120);
    },
    [],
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
    requestAnimationFrame(() => {
      setActiveLetter(urlLetter);
      scrollToLetter(urlLetter, { smooth: false, focus: false });
    });
  }, [grouped, urlLetter, activeKind, scrollToLetter]);

  // Cancel scroll lock immediately on direct user input.
  useEffect(() => {
    window.addEventListener("wheel", clearScrollLock, { passive: true });
    window.addEventListener("touchstart", clearScrollLock, { passive: true });
    return () => {
      window.removeEventListener("wheel", clearScrollLock);
      window.removeEventListener("touchstart", clearScrollLock);
      clearScrollLock();
    };
  }, [clearScrollLock]);

  // Scroll-spy: update current letter while scrolling and always highlight last letter at bottom.
  useEffect(() => {
    if (!grouped || grouped.sections.length === 0) return;
    let rafId = 0;

    const computeActive = () => {
      rafId = 0;
      if (Date.now() < scrollLockRef.current) return;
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
      groupEntriesByLetter(data.entries, nextKind).sections.some((s) => s.letter === urlLetter)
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

  if (status === "loading" || (status === "ready" && !indexState)) {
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
        : "The word index is unavailable. Run npm run setup to build it.";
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
        </section>
      </div>
    );
  }

  const inscriptionsSource = meta?.info.inscriptions_pack?.source;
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
                          return (
                            <li key={entry.id} className="word-row">
                              <Link
                                to={entryHref(entry.id)}
                                className="word-row-lemma"
                                draggable={false}
                              >
                                {renderLemma(entry.lemma, label)}
                              </Link>
                              <span className="word-row-gloss">{entry.gloss}</span>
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

            {inscriptionsSource && hasAttested && (
              <div className="word-list-attribution">
                <RundataAttribution source={inscriptionsSource} />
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
