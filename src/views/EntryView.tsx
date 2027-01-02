import { Fragment, lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { CarvedOnSection } from "../components/CarvedOnSection";
import { CopyButton } from "../components/CopyButton";
import { DescendantsTree } from "../components/DescendantsTree";
import { ErrorBanner } from "../components/ErrorBanner";
import { RegionalCard, TextFormsList, TextSourcesNote } from "../components/GotlandEvidence";
import { EtymologyTree } from "../components/EtymologyTree";
import { LabelPill } from "../components/LabelPill";
import { LanguageBadge } from "../components/LanguageBadge";
import { ParadigmTable } from "../components/ParadigmTable";
import { InscriptionAttribution } from "../components/InscriptionAttribution";
import { InscriptionThumb } from "../components/InscriptionThumb";
import { EntrySkeleton } from "../components/PageSkeleton";
import { WordBrowseView } from "../components/WordBrowseView";

const LazyWordMapCard = lazy(() => import("../components/WordMapCard"));
import { useDraft } from "../context/DraftContext";
import { useLanguage, useRequiredLanguages } from "../context/LanguageContext";
import { useSaved } from "../context/SavedContext";
import { useTabs } from "../context/TabsContext";
import { useWurda } from "../context/WurdaContext";
import {
  LONG_GLOSS_LIMIT,
  PRINTED_DICTIONARIES,
  carvedOnSources,
  isSenseFromWork,
  printedDictionaryOf,
  truncateGloss,
} from "../lib/entryHelpers";
import {
  displayLemma,
  entryHref,
  formatPosLabel,
  formatPosLine,
  normalizeLemmaForDisplay,
  renderLemma,
} from "../lib/format";
import { primaryMeaningOrFallback } from "../lib/glosses";
import {
  formatCompactAttestationPlace,
  formatDatingEn,
  groupCarvedAttestations,
  inscriptionHref,
  splitBySpan,
} from "../lib/inscriptionsFormat";
import {
  GOTHIC_RUNES_NOTE,
  OLD_FRISIAN_RUNES_NOTE,
  GOTHIC_RUNES_PAIRING,
  YOUNGER_FUTHARK_VARIANTS,
  formatDictionarySource,
  isGothicPairing,
  isStavelessPairing,
  languageForEntryId,
  languageLabel,
  pairingForLanguage,
  scriptClassForPairing,
  languageSettings,
  scriptLangForPairing,
} from "../lib/pairings";
import { formatPlaces } from "../lib/verses";
import { recordRecentEntry } from "../lib/recentEntries";
import { defaultThumbKindFor, useDefaultThumbs } from "../lib/defaultThumbs";
import { usePhotoListState } from "../lib/usePhotoList";
import {
  buildEntryRequest,
  buildEtymologyRequest,
  buildParadigmRequest,
  buildWriteRequest,
} from "../lib/requests";
import { clearInitialPrerender, getInitialPrerender, handlePrerenderLinkClick } from "../lib/prerender";
import { formatPageTitle, formatEntryPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/entry.css";
import type {
  EntryDetail,
  EntrySummary,
  EtymologyResult,
  ParadigmResult,
  SourceInfo,
  WriteResult,
} from "../wasm/pkg/web/types";

const LAST_ENTRY_KEY = "wurda.lastEntryId";

function writeLastEntry(id: string): void {
  try {
    window.sessionStorage.setItem(LAST_ENTRY_KEY, id);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function SourceRef({ source }: { source: SourceInfo }) {
  const rawLabel = source.page ?? source.work ?? source.citation ?? source.inscription ?? source.kind;
  const hasPages = source.work === "pipping-1905" || source.work === "richthofen-1840";
  const locator = hasPages && source.locator ? `, ${source.locator}` : "";
  const label = `${formatDictionarySource(rawLabel)}${locator}`;
  if (source.url) {
    return (
      <a href={source.url} target="_blank" rel="noreferrer">
        {label}
      </a>
    );
  }
  return <span>{label}</span>;
}

function LongGlossText({ text, lang }: { text: string; lang?: string }) {
  const [expanded, setExpanded] = useState(false);
  const needsToggle = text.length > LONG_GLOSS_LIMIT;
  const shown = !needsToggle || expanded ? text : truncateGloss(text);
  return (
    <span className="gloss-text" lang={lang}>
      {shown}
      {needsToggle && (
        <>
          {" "}
          <button
            type="button"
            className="link-btn gloss-toggle-btn"
            lang="en"
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? "Show less" : "Show all"}
          </button>
        </>
      )}
    </span>
  );
}

interface EntryState {
  key: string;
  found: EntryDetail | null;
  ambiguous: EntrySummary[] | null;
  paradigm: ParadigmResult | null;
  error: { code: string; message: string } | null;
}

interface EtymologyState {
  key: string;
  result: EtymologyResult | null;
}

interface VariantWriteState {
  key: string;
  result: WriteResult | null;
}

export function EntryView() {
  const params = useParams();
  const navigate = useNavigate();
  const { yfVariant, setYfVariant, loadLanguage } = useLanguage();
  const { status, client, meta, inscriptionsRevision } = useWurda();
  const { setActiveTabTitle } = useTabs();
  const { isSaved, toggleSavedWord } = useSaved();
  const { addEntryItem } = useDraft();

  const rawSplat = params["*"] ?? "";
  let targetId = rawSplat;
  try {
    targetId = rawSplat ? decodeURIComponent(rawSplat) : "";
  } catch {
    targetId = rawSplat;
  }

  const targetLang = languageForEntryId(targetId);
  // A direct link to an entry downloads its dictionary first.
  const waitingPack = useRequiredLanguages([targetLang]);
  const waiting = waitingPack !== null;

  const [depth, setDepth] = useState(2);
  const [lookup, setLookup] = useState("");
  const [entryState, setEntryState] = useState<EntryState | null>(null);
  const [etymState, setEtymState] = useState<EtymologyState | null>(null);
  const [variantState, setVariantState] = useState<VariantWriteState | null>(null);
  const { photoList, ready: photoListReady } = usePhotoListState();
  const stateKey = targetId;

  useEffect(() => {
    if (!targetId || status !== "ready" || !client) return;
    if (waiting) return;
    let active = true;

    async function load() {
      let env = await client!.entry(buildEntryRequest({ idOrLemma: targetId, withRunes: true }));
      if (!active) return;
      if (!env.ok && env.error.code === "unmapped_input") {
        env = await client!.entry(buildEntryRequest({ idOrLemma: targetId, withRunes: false }));
        if (!active) return;
      }
      if (!env.ok) {
        setEntryState({
          key: stateKey,
          found: null,
          ambiguous: null,
          paradigm: null,
          error: env.error,
        });
        return;
      }
      if ("ambiguous" in env.result) {
        setEntryState({
          key: stateKey,
          found: null,
          ambiguous: env.result.ambiguous,
          paradigm: null,
          error: null,
        });
        return;
      }
      const detail = env.result.found;
      writeLastEntry(detail.id);
      recordRecentEntry({
        id: detail.id,
        lemma: detail.lemma,
        gloss: primaryMeaningOrFallback(detail),
        attested: detail.label.kind === "attested",
      });
      setActiveTabTitle(renderLemma(detail.lemma, detail.label));
      const parEnv = await client!.paradigm(buildParadigmRequest(detail.id));
      if (!active) return;
      setEntryState({
        key: stateKey,
        found: detail,
        ambiguous: null,
        paradigm: parEnv.ok ? parEnv.result : null,
        error: null,
      });
    }

    load().catch((err: unknown) => {
      if (!active) return;
      setEntryState({
        key: stateKey,
        found: null,
        ambiguous: null,
        paradigm: null,
        error: {
          code: "worker_error",
          message: err instanceof Error ? err.message : String(err),
        },
      });
    });

    return () => {
      active = false;
    };
  }, [status, client, targetId, stateKey, waiting, setActiveTabTitle]);

  const current = entryState?.key === stateKey ? entryState : null;
  const hasAttestations = Boolean(current?.found?.attestations?.length);
  const { thumbs: defaultThumbs, ready: thumbsReady } = useDefaultThumbs(hasAttestations);
  const thumbReady = photoListReady && thumbsReady;
  const foundId = current?.found?.id ?? null;
  // A word from Gotland is written in runes, and opened, with Old Norse.
  const foundLang = current?.found
    ? (languageForEntryId(current.found.id) ?? current.found.language)
    : null;
  const textEvidence = current?.found?.text_evidence ?? null;

  // Refresh Old Norse entry silently once deferred medieval inscriptions finish loading
  // so words attested only in medieval inscriptions reveal CarvedOnSection in place.
  useEffect(() => {
    if (
      inscriptionsRevision === 0 ||
      foundLang !== "non" ||
      !foundId ||
      status !== "ready" ||
      !client
    ) {
      return;
    }
    let active = true;
    client
      .entry(buildEntryRequest({ idOrLemma: foundId, language: foundLang, withRunes: true }))
      .then(async (env) => {
        if (!active) return;
        let resolved = env;
        if (!resolved.ok && resolved.error.code === "unmapped_input") {
          resolved = await client.entry(
            buildEntryRequest({ idOrLemma: foundId, language: foundLang, withRunes: false }),
          );
        }
        if (!active || !resolved.ok || !("found" in resolved.result)) return;
        const refreshed = resolved.result.found;
        setEntryState((prev) =>
          prev && prev.key === stateKey && prev.found?.id === refreshed.id
            ? { ...prev, found: refreshed }
            : prev,
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [inscriptionsRevision, foundLang, foundId, status, client, stateKey]);
  const activePairing =
    foundLang === "non" ? pairingForLanguage("non", yfVariant) : undefined;
  const baseRunes = current?.found?.runes ?? null;
  const matchingInlineVariant =
    activePairing && baseRunes?.variants
      ? baseRunes.variants.find((v) => v.pairing_id === activePairing) ?? null
      : null;
  const needsVariantFetch = Boolean(
    foundId &&
      foundLang === "non" &&
      activePairing &&
      baseRunes &&
      baseRunes.pairing.id !== activePairing &&
      !matchingInlineVariant,
  );
  const variantKey = needsVariantFetch && foundId && activePairing ? `${foundId}\0${activePairing}` : "";

  useEffect(() => {
    if (!variantKey || !foundId || !activePairing || status !== "ready" || !client) return;
    let active = true;
    void client
      .write(
        buildWriteRequest({
          textOrId: foundId,
          pairing: activePairing,
          trace: false,
          maxAlternatives: 0,
        }),
      )
      .then((env) => {
        if (!active) return;
        setVariantState({ key: variantKey, result: env.ok ? env.result : null });
      })
      .catch(() => {
        if (!active) return;
        setVariantState({ key: variantKey, result: null });
      });
    return () => {
      active = false;
    };
  }, [variantKey, foundId, activePairing, status, client]);

  const etymKey = foundId ? `${foundId}\0${depth}` : "";
  const prerenderHtml =
    targetId && !current && status !== "error" && waitingPack?.state.status !== "error"
      ? getInitialPrerender("entry", targetId)
      : null;

  useEffect(() => {
    if (current || status === "error") {
      clearInitialPrerender();
    }
  }, [current, status]);

  usePageTitle(
    !targetId
      ? formatPageTitle("All words")
      : current?.found
        ? formatEntryPageTitle(current.found)
        : prerenderHtml
          ? null
          : formatPageTitle(targetId),
  );

  useEffect(() => {
    if (!foundId || status !== "ready" || !client) return;
    let active = true;
    void client
      .etymology(buildEtymologyRequest({ id: foundId, maxDepth: depth }))
      .then((env) => {
        if (!active) return;
        setEtymState({
          key: etymKey,
          result: env.ok ? env.result : null,
        });
      })
      .catch(() => {
        if (!active) return;
        setEtymState({ key: etymKey, result: null });
      });
    return () => {
      active = false;
    };
  }, [status, client, foundId, depth, etymKey]);

  const currentEtym = etymState?.key === etymKey ? etymState.result : null;

  function handleLookup(event: FormEvent) {
    event.preventDefault();
    const q = lookup.trim();
    if (q) navigate(entryHref(q));
  }

  if (!targetId) {
    return (
      <WordBrowseView
        lookup={lookup}
        onLookupChange={setLookup}
        onLookupSubmit={handleLookup}
      />
    );
  }

  const fetchedVariant = variantState?.key === variantKey ? variantState.result : null;
  const activeRunesText =
    matchingInlineVariant?.text ?? fetchedVariant?.text ?? baseRunes?.text ?? "";
  const activeTranslit =
    matchingInlineVariant?.transliteration ??
    fetchedVariant?.transliteration ??
    baseRunes?.transliteration ??
    "";
  const rawWarnings = fetchedVariant?.warnings ?? baseRunes?.warnings ?? [];
  const activeRunesWarnings = rawWarnings.filter((w) => w.kind !== "font_required");
  const activeRunesLabel = fetchedVariant?.label ?? baseRunes?.label ?? null;
  const activeRunesBasis = fetchedVariant?.basis ?? baseRunes?.basis ?? null;
  const isStaveless = isStavelessPairing(activePairing);
  const shownPairing = activePairing ?? baseRunes?.pairing.id;
  const isGothicScript = isGothicPairing(shownPairing);
  // Gothic words show both scripts at once: the alphabet, and runes as a convention.
  const conventionRunes = isGothicScript
    ? baseRunes?.variants?.find((v) => v.pairing_id === GOTHIC_RUNES_PAIRING)
    : undefined;
  const runesHref =
    current?.found && foundLang === "non" && activePairing
      ? `/runes?write=${encodeURIComponent(current.found.id)}&pairing=${encodeURIComponent(activePairing)}`
      : current?.found
        ? `/runes?write=${encodeURIComponent(current.found.id)}`
        : "/runes";

  const wiktionarySenses = current?.found
    ? current.found.senses.filter((s) => printedDictionaryOf(s) === null)
    : [];
  const printedSections = PRINTED_DICTIONARIES.map((dictionary) => ({
    dictionary,
    senses: (current?.found?.senses ?? []).filter((s) => isSenseFromWork(s, dictionary.work)),
  })).filter((section) => section.senses.length > 0);

  if (prerenderHtml) {
    return (
      <div
        className="entry-page"
        data-prerender="true"
        onClick={(e) => handlePrerenderLinkClick(e, navigate)}
        dangerouslySetInnerHTML={{ __html: prerenderHtml }}
      />
    );
  }

  return (
    <div className="entry-page">
      <Link to="/" className="entry-back">
        ← Back to Search
      </Link>

      {waitingPack && waitingPack.available && waitingPack.state.status !== "error" && (
        <EntrySkeleton label={`Loading ${languageLabel(waitingPack.language)} dictionary for this entry…`} />
      )}

      {waitingPack?.state.status === "error" && (
        <section className="card">
          <p className="entry-muted" style={{ marginBottom: "10px" }}>
            Could not load the {languageLabel(waitingPack.language)} dictionary right now.
            Proto-Germanic continues to work normally.
          </p>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void loadLanguage(waitingPack.language, true)}
          >
            Try again
          </button>
        </section>
      )}

      {waitingPack && !waitingPack.available && status === "ready" && (
        <ErrorBanner
          code="not_available"
          message={`The ${languageLabel(waitingPack.language)} dictionary pack is not configured in this build.`}
        />
      )}

      {current?.error && <ErrorBanner code={current.error.code} message={current.error.message} />}

      {!(waitingPack && waitingPack.available && waitingPack.state.status !== "error") &&
        ((!current && !waiting && status === "ready") || status === "loading") && (
          <EntrySkeleton label="Loading entry…" />
        )}

      {current?.ambiguous && (
        <section className="card">
          <h1 className="page-title">Multiple entries matched “{targetId}”</h1>
          <ul className="ambiguous-list">
            {current.ambiguous.map((item) => (
              <li key={item.id}>
                <Link to={entryHref(item.id)} className="lemma">
                  {renderLemma(item.lemma, item.label)}
                </Link>{" "}
                <LanguageBadge language={item.language} compact />{" "}
                <span className="entry-muted">
                  {[
                    formatPosLine(item.pos, item.gender, item.class, item.lemma),
                    item.gloss_preview,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>{" "}
                <LabelPill label={item.label} showInscriptions={false} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {current?.found && (
        <>
          <header className="entry-hero">
            <div className="entry-hero-left">
              <div className="entry-headword-row">
                <h1 className="entry-headword">
                  {renderLemma(current.found.lemma, current.found.label)}
                </h1>
                <CopyButton
                  label="Copy"
                  ariaLabel="Copy headword and runes"
                  text={
                    baseRunes
                      ? `${displayLemma(current.found.lemma, current.found.label)} ${activeRunesText}`
                      : displayLemma(current.found.lemma, current.found.label)
                  }
                />
                <button
                  type="button"
                  className="entry-save-btn"
                  aria-pressed={isSaved(current.found.id)}
                  onClick={() => toggleSavedWord(current.found!.id)}
                >
                  {isSaved(current.found.id) ? "Saved" : "Save"}
                </button>
                {(baseRunes || !textEvidence) && (
                  <button
                    type="button"
                    className="entry-save-btn"
                    onClick={() =>
                      addEntryItem({
                        entryId: current.found!.id,
                        form: current.found!.lemma,
                        slot: null,
                      })
                    }
                  >
                    Add to draft
                  </button>
                )}
              </div>
              {isStaveless && baseRunes && (
                <p className="entry-copy-note">
                  Copied text uses standard short-twig Unicode characters.
                </p>
              )}
              <div className="entry-label-row">
                <LabelPill label={current.found.label} showInscriptions={false} />
                {current.found.language !== "gem-pro" && (
                  <LanguageBadge language={current.found.language} compact />
                )}
              </div>
              {(() => {
                const posLine = formatPosLine(
                  current.found.pos,
                  current.found.gender,
                  current.found.class,
                  current.found.lemma,
                );
                return posLine ? <div className="entry-class-line">{posLine}</div> : null;
              })()}
              {current.found.other_spellings && current.found.other_spellings.length > 0 && (
                <div className="entry-other-spellings">
                  Also spelled{" "}
                  <span className="lemma">
                    {current.found.other_spellings.map(normalizeLemmaForDisplay).join(", ")}
                  </span>
                </div>
              )}
              <div className="entry-id">{current.found.id}</div>
              {current.found.in_text && (
                <p className="entry-in-text">
                  <strong>In the {current.found.in_text.text}:</strong>{" "}
                  {formatPlaces(current.found.in_text)}
                  {current.found.in_text.fit === "several_words"
                    ? " (another word has the same spelling)"
                    : ""}
                </p>
              )}
              {textEvidence?.printed && (
                <p className="entry-muted">In the edition: {textEvidence.printed}</p>
              )}
              {textEvidence?.other_headwords && textEvidence.other_headwords.length > 0 && (
                <p className="entry-muted">
                  Also spelled {textEvidence.other_headwords.join(", ")}
                </p>
              )}
              {textEvidence && !baseRunes && (
                <p className="entry-muted">
                  No runes: there is no sourced rule for how this spelling was carved.
                </p>
              )}
              {current.found.runic_spellings && current.found.runic_spellings.length > 0 && (
                <p className="entry-runic-spellings">
                  <span className="entry-runic-spellings-label">
                    Runic spellings in Wiktionary:{" "}
                  </span>
                  {current.found.runic_spellings.map((sp, idx) => (
                    <Fragment key={`${sp.runes}-${idx}`}>
                      {idx > 0 && ", "}
                      <span className="entry-runic-spelling-item">
                        <span className="entry-runic-spelling-glyphs">{sp.runes}</span> (
                        {sp.source.url && sp.source.url.startsWith("https://") ? (
                          <a href={sp.source.url} target="_blank" rel="noreferrer">
                            {sp.source.kind === "wiktionary" ? "Wiktionary" : formatDictionarySource(sp.source.page ?? sp.source.work ?? sp.source.kind)}
                          </a>
                        ) : (
                          <span>
                            {sp.source.kind === "wiktionary" ? "Wiktionary" : formatDictionarySource(sp.source.page ?? sp.source.work ?? sp.source.kind)}
                          </span>
                        )}
                        )
                      </span>
                    </Fragment>
                  ))}
                </p>
              )}
            </div>

            {baseRunes && (
              <div
                className="rune-panel entry-rune-panel"
                aria-label={isGothicScript ? "Gothic spelling" : "Runic spelling"}
              >
                {foundLang === "non" && (
                  <div
                    className="entry-variant-bar"
                    role="radiogroup"
                    aria-label="Rune variant"
                  >
                    {YOUNGER_FUTHARK_VARIANTS.map((v) => {
                      const active = yfVariant === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={
                            active ? "entry-variant-btn active" : "entry-variant-btn"
                          }
                          onClick={() => setYfVariant(v.id)}
                        >
                          {v.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                )}
                <div
                  className={`entry-runes-large ${scriptClassForPairing(shownPairing)}`.trim()}
                  lang={scriptLangForPairing(shownPairing)}
                >
                  {activeRunesText}
                </div>
                <div className="entry-translit">{activeTranslit}</div>
                {activeRunesLabel && activeRunesBasis && (
                  <div className="entry-rune-meta">
                    <LabelPill label={activeRunesLabel} showInscriptions={false} />
                    <span>
                      {isGothicScript
                        ? "Gothic alphabet, letter for letter from the Latin spelling"
                        : `basis: ${activeRunesBasis.kind} (draft spelling rules)`}
                    </span>
                  </div>
                )}
                {current.found.label.kind === "attested" &&
                  activeRunesLabel?.kind === "reconstructed" &&
                  !isGothicScript && (
                    <p className="entry-rune-note">
                      {textEvidence
                        ? "The word stands in the texts in Latin letters. The runes follow the Old Norse rules."
                        : foundLang === "ang"
                          ? "Dictionary headword spelling in Anglo-Saxon runes."
                          : foundLang === "ofs"
                          ? OLD_FRISIAN_RUNES_NOTE
                          : foundLang === "non"
                          ? yfVariant === "medieval"
                            ? "Dictionary headword spelling in medieval (dotted) runes (c. 1100 to 1500)."
                            : "Dictionary headword spelling in Younger Futhark."
                          : "Headword spelling (see Attested in for what is carved)."}
                    </p>
                  )}
                {isStaveless && (
                  <p className="entry-rune-note">
                    Staveless runes share Unicode code points with short-twig runes and are displayed using a dedicated staveless font.
                  </p>
                )}
                {activeRunesWarnings.length > 0 && (
                  <ul className="entry-rune-warnings">
                    {activeRunesWarnings.map((w, idx) => (
                      <li key={`${w.kind}-${idx}`}>{w.message}</li>
                    ))}
                  </ul>
                )}
                {conventionRunes && (
                  <div className="entry-convention-runes" aria-label="Elder Futhark convention">
                    <div className="entry-convention-head">
                      <span className="runes">{conventionRunes.text}</span>
                      <span className="pill pill-reconstructed">convention</span>
                    </div>
                    <p className="entry-rune-note">{GOTHIC_RUNES_NOTE}</p>
                  </div>
                )}
                <Link to={runesHref} className="entry-rune-link">
                  Open in Runes →
                </Link>
              </div>
            )}
          </header>

          {current.found.carved_on &&
          current.found.carved_on.count > 0 &&
          !languageSettings(current.found.language)?.listsFinds ? (
            <CarvedOnSection
              entryId={current.found.id}
              language={current.found.language}
              summary={current.found.carved_on}
              sources={carvedOnSources(
                current.found,
                meta?.info.inscriptions_packs ?? [],
              )}
            />
          ) : (
            current.found.attestations &&
            current.found.attestations.length > 0 && (
              <section className="card attested-in-card" aria-label="Attested in">
              <h2 className="section-heading">Attested in</h2>
              <Suspense fallback={null}>
                <LazyWordMapCard
                  entryId={current.found.id}
                  inscriptionIds={Array.from(
                    new Set(current.found.attestations.map((att) => att.inscription_id)),
                  )}
                  totalInscriptions={
                    new Set(current.found.attestations.map((att) => att.inscription_id)).size
                  }
                />
              </Suspense>
              <div
                className="attestation-list scroll-card-body wurda-scroll"
                tabIndex={0}
                role="region"
                aria-label="Attestation cards"
              >
                {current.found.attestations.map((att, idx) => {
                  const place = formatCompactAttestationPlace(att.signum, att.find_place);
                  const metaParts = [att.object_type_en, place, formatDatingEn(att.dating)].filter(
                    Boolean,
                  );
                  const runeParts = att.runes
                    ? splitBySpan(att.runes, att.token_runes_span)
                    : null;
                  const translitParts = att.transliteration
                    ? splitBySpan(att.transliteration, att.token_span)
                    : null;
                  const hasPhoto = Boolean(photoList?.withPhoto.has(att.inscription_id));
                  const hasThumb = Boolean(photoList?.withThumb.has(att.inscription_id));
                  return (
                    <article
                      key={`${att.inscription_id}-${att.kind}-${att.token_raw}-${idx}`}
                      className="attestation-card"
                    >
                      <header className="attestation-card-head attestation-card-head-with-thumb">
                        <InscriptionThumb
                          inscriptionId={att.inscription_id}
                          hasThumb={hasThumb}
                          defaultKind={defaultThumbKindFor(defaultThumbs, att.inscription_id)}
                          ready={thumbReady}
                          version={photoList?.version}
                          size={48}
                        />
                        <div className="attestation-card-head-main">
                          <div className="attestation-card-title">
                            <Link
                              to={inscriptionHref(att.inscription_id)}
                              className="attestation-signum"
                            >
                              {att.signum}
                            </Link>
                            {hasPhoto && <span className="sr-only">, has a photo</span>}
                            <span className="attestation-meta">{metaParts.join(" · ")}</span>
                            {att.region_label && (
                              <span className="attestation-region-pill">{att.region_label}</span>
                            )}
                          </div>
                          <span className="attestation-form-pill">
                            {att.kind === "compound" ? (
                              <>
                                <span className="attestation-compound-prefix">in </span>
                                {normalizeLemmaForDisplay(att.matched_form)}
                              </>
                            ) : (
                              normalizeLemmaForDisplay(att.token_raw)
                            )}
                          </span>
                        </div>
                      </header>

                      <div className="rune-panel attestation-runestone">
                        {att.runes && (
                          <div className="attestation-runes">
                            {runeParts ? (
                              <>
                                {runeParts.before}
                                <mark className="inscription-highlight">{runeParts.match}</mark>
                                {runeParts.after}
                              </>
                            ) : (
                              att.runes
                            )}
                          </div>
                        )}
                        {att.transliteration && (
                          <div className="attestation-translit">
                            {translitParts ? (
                              <>
                                {translitParts.before}
                                <mark className="inscription-highlight">{translitParts.match}</mark>
                                {translitParts.after}
                              </>
                            ) : (
                              att.transliteration
                            )}
                          </div>
                        )}
                      </div>

                      {att.translation && (
                        <p className="attestation-translation">{att.translation}</p>
                      )}
                    </article>
                  );
                })}
              </div>
              <InscriptionAttribution
                sources={current.found.attestations.map((att) => att.source)}
              />
            </section>
            )
          )}

          <div className="entry-grid">
            <div className="entry-main">
              <section className="card">
                <h2 className="section-heading">Meaning</h2>
                {current.found.senses.length === 0 ? (
                  <p className="entry-muted">No senses recorded.</p>
                ) : (
                  <>
                    {wiktionarySenses.length > 0 && (
                      <ol className="sense-list">
                        {wiktionarySenses.map((sense) => (
                          <li key={sense.id}>
                            {(sense.tags.length > 0 || sense.label) && (
                              <div className="sense-tags">
                                {sense.label && (
                                  <LabelPill label={sense.label} showInscriptions={false} />
                                )}
                                {sense.tags.map((tag) => (
                                  <span key={tag} className="sense-tag">
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                            {sense.glosses.map((g, gidx) => (
                              <div key={`${sense.id}-${gidx}`} className="gloss-row">
                                {g.lang === "sv" ? (
                                  <span className="gloss-original">
                                    Swedish: <span lang="sv">{g.text}</span>
                                  </span>
                                ) : (
                                  <span className="gloss-text">{g.text}</span>
                                )}
                                <span className="gloss-source">
                                  <SourceRef source={g.source} />
                                </span>
                              </div>
                            ))}
                          </li>
                        ))}
                      </ol>
                    )}

                    {textEvidence && (
                      <p className="text-sources-note">
                        The English is Wurda&rsquo;s translation of the edition&rsquo;s Swedish.
                      </p>
                    )}

                    {printedSections.map(({ dictionary, senses }) => (
                      <div
                        key={dictionary.work}
                        className="printed-dictionary"
                        aria-label={dictionary.label}
                      >
                        <h3 className="printed-dictionary-heading">{dictionary.label}</h3>
                        <p className="printed-dictionary-note">{dictionary.note}</p>
                        <ol className="sense-list">
                          {senses.map((sense) => (
                            <li key={sense.id}>
                              {(sense.tags.filter((t) => t !== dictionary.work).length > 0 ||
                                sense.label) && (
                                <div className="sense-tags">
                                  {sense.label && (
                                    <LabelPill label={sense.label} showInscriptions={false} />
                                  )}
                                  {sense.tags
                                    .filter((t) => t !== dictionary.work)
                                    .map((tag) => (
                                      <span key={tag} className="sense-tag">
                                        {tag}
                                      </span>
                                    ))}
                                </div>
                              )}
                              {sense.glosses.map((g, gidx) => (
                                <div key={`${sense.id}-${gidx}`} className="gloss-row">
                                  <LongGlossText text={g.text} lang={g.lang} />
                                  <span className="gloss-source">
                                    <SourceRef source={g.source} />
                                  </span>
                                </div>
                              ))}
                            </li>
                          ))}
                        </ol>
                      </div>
                    ))}
                  </>
                )}
              </section>

              {current.found.regional?.map((r) => (
                <RegionalCard key={r.language} regional={r} />
              ))}

              {current.found.cross_links && current.found.cross_links.length > 0 && (
                <section className="card" aria-label="Related entries">
                  <h2 className="section-heading">Related entries</h2>
                  <ul className="cross-links-list">
                    {current.found.cross_links.map((link) => (
                      <li key={`${link.direction}-${link.entry_id}`} className="cross-link-item">
                        <LanguageBadge language={link.language} compact />
                        <Link to={entryHref(link.entry_id)} className="lemma">
                          {link.language === "gem-pro"
                            ? normalizeLemmaForDisplay(
                                link.lemma.startsWith("*") ? link.lemma : `*${link.lemma}`,
                              )
                            : normalizeLemmaForDisplay(link.lemma)}
                        </Link>
                        {link.relation && (
                          <span className="entry-muted">{link.relation}</span>
                        )}
                        <span className="entry-muted">
                          {[formatPosLabel(link.pos, link.lemma), link.gloss_preview]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {(!textEvidence ||
                current.found.etymology.text ||
                current.found.etymology.links.length > 0) && (
                <section className="card">
                  <h2 className="section-heading">Etymology</h2>
                  {current.found.etymology.text ? (
                    <p className="etym-text">{current.found.etymology.text}</p>
                  ) : (
                    <p className="entry-muted" style={{ marginBottom: "10px" }}>
                      No etymology prose recorded.
                    </p>
                  )}

                  {current.found.etymology.links.length > 0 && (
                    <ul className="etym-links">
                      {current.found.etymology.links.map((link, idx) => (
                        <li key={`${link.relation}-${link.lang}-${idx}`}>
                          <span className="entry-muted">{link.relation} · {link.lang} </span>
                          {link.target_id ? (
                            <Link to={entryHref(link.target_id)} className="lemma">
                              {normalizeLemmaForDisplay(link.term ?? link.target_id)}
                            </Link>
                          ) : (
                            <span className="lemma">{normalizeLemmaForDisplay(link.term ?? "—")}</span>
                          )}
                          {link.gloss && <span className="entry-muted"> “{link.gloss}”</span>}
                        </li>
                      ))}
                    </ul>
                  )}

                  {currentEtym && (
                    <EtymologyTree etym={currentEtym} depth={depth} onDepthChange={setDepth} />
                  )}
                </section>
              )}

              <section className="card">
                <h2 className="section-heading">Forms</h2>
                {current.found.attestations && current.found.attestations.length > 0 && (() => {
                  const carvedGroups = groupCarvedAttestations(current.found.attestations);
                  if (carvedGroups.length === 0) return null;
                  return (
                    <p className="forms-carved-line" aria-label="Carved forms">
                      Carved:{" "}
                      {carvedGroups.map((group, gIdx) => (
                        <Fragment key={`${group.isCompound ? "c" : "d"}\0${group.form}`}>
                          {gIdx > 0 && ", "}
                          {group.isCompound ? (
                            <>in {normalizeLemmaForDisplay(group.form)}</>
                          ) : (
                            normalizeLemmaForDisplay(group.form)
                          )}{" "}
                          (
                          {group.inscriptions.map((ins, iIdx) => (
                            <Fragment key={ins.inscriptionId}>
                              {iIdx > 0 && ", "}
                              <Link to={inscriptionHref(ins.inscriptionId)}>{ins.signum}</Link>
                            </Fragment>
                          ))}
                          {group.overflowCount > 0 && `, and ${group.overflowCount} more`})
                        </Fragment>
                      ))}
                    </p>
                  );
                })()}
                {textEvidence ? (
                  <>
                    <TextFormsList evidence={textEvidence} />
                    <TextSourcesNote evidence={[textEvidence]} />
                  </>
                ) : (
                  <ParadigmTable
                    rows={current.paradigm?.rows ?? []}
                    entryId={current.found.id}
                    language={current.found.language}
                    pairingOverride={foundLang === "non" ? activePairing : undefined}
                    otherForms={current.paradigm?.other_forms}
                    textSource={current.paradigm?.text}
                    noTableReason={
                      current.paradigm?.no_table_reason ?? current.found.no_table_reason
                    }
                  />
                )}
              </section>
            </div>

            <aside className="entry-aside">
              {(!textEvidence || current.found.etymology.descendants.length > 0) && (
                <section className="card">
                  <h2 className="section-heading">Descendants</h2>
                  <DescendantsTree
                    nodes={current.found.etymology.descendants}
                    crossLinks={current.found.cross_links}
                  />
                </section>
              )}

              <section className="card">
                <h2 className="section-heading">Source</h2>
                {current.found.sources.length === 0 ? (
                  <p className="entry-muted">No sources recorded.</p>
                ) : (
                  <ul className="source-list">
                    {current.found.sources.map((src, idx) => (
                      <li key={`${src.kind}-${idx}`}>
                        <SourceRef source={src} />
                        {src.dump_date && (
                          <div className="entry-muted">Dump date: {src.dump_date}</div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="entry-muted" style={{ marginTop: "10px" }}>
                  Review: {current.found.review.status}
                  {current.found.review.by ? ` · ${current.found.review.by}` : ""}
                  {current.found.review.date ? ` (${current.found.review.date})` : ""}
                </p>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
