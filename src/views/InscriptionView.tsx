import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import {
  BindruneNoteCard,
  BindruneRuns,
  LinkedRuneSegment,
  type ActiveBindruneSelection,
} from "../components/BindruneText";
import { CopyButton } from "../components/CopyButton";
import { ErrorBanner } from "../components/ErrorBanner";
import { InscriptionAttribution } from "../components/InscriptionAttribution";
import { InscriptionPhotoSection, useInscriptionPhotos } from "../components/InscriptionPhotos";
import { InscriptionSkeleton } from "../components/PageSkeleton";
import { useInscriptions } from "../context/InscriptionsContext";
import { useLanguage } from "../context/LanguageContext";
import { useTabs } from "../context/TabsContext";
import { useWurda } from "../context/WurdaContext";
import { usePhotoListState } from "../lib/usePhotoList";
import { displayLemma, entryHref, normalizeLemmaForDisplay } from "../lib/format";
import {
  formatCoordinates,
  formatDatingWithYears,
  formatDetailFindPlace,
  formatLinkBasis,
  formatMaterialEn,
  formatNoRunesReason,
  formatObjectTypeEn,
  formatReadingLabel,
  inscriptionHref,
  isContinentalRecord,
  splitByLinkedSpans,
} from "../lib/inscriptionsFormat";
import { lazy, Suspense } from "react";
import { hasBindrune } from "../lib/bindrunes";
import { bindrunesScriptForInscription } from "../lib/pairings";
import { buildBindrunesRequest, buildEntryRequest } from "../lib/requests";
import { clearInitialPrerender, getInitialPrerender, handlePrerenderLinkClick } from "../lib/prerender";
import { formatInscriptionPageTitle, formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/inscription.css";
import type { BindruneCombination, EntryDetail, InscriptionResult } from "../wasm/pkg/web/types";

const bindrunesCache = new Map<string, BindruneCombination[]>();

const LazyWhereFoundMap = lazy(() => import("../components/WhereFoundMap"));
const LazyInscriptionKenningsCard = lazy(() =>
  import("../components/InscriptionKenningsCard").then((m) => ({
    default: m.InscriptionKenningsCard,
  })),
);

/** Readings longer than this get the full page width instead of half of it. */
const LONG_READINGS_CHARS = 1500;
/** Readings plus twice the transliteration; below this the text is shorter than a tall photo. */
const SHORT_TEXT_CHARS = 900;
const BRIEF_TEXT_CHARS = 300;

interface InscriptionState {
  key: string;
  detail: InscriptionResult | null;
  entryLabels: Record<string, string>;
  error: { code: string; message: string } | null;
}

function formatEntryLabel(detail: EntryDetail): string {
  return displayLemma(detail.lemma, detail.label);
}

function formatRunesBasisNote(
  runes: string | null | undefined,
  basis: string | null | undefined,
  reason: string | null | undefined,
): string | null {
  if (!runes) {
    if (!reason) return null;
    return `No runes rendered: ${formatNoRunesReason(reason)}`;
  }
  if (basis === "rendering_of_reading") {
    return "Runes are a rendering of the reading, not a drawing of the object.";
  }
  return null;
}

export function InscriptionView() {
  const navigate = useNavigate();
  const params = useParams();
  const { status, client, meta, inscriptionsRevision, deferredInscriptionsLoading } = useWurda();
  const { data: inscriptionsList } = useInscriptions();
  const { photoList, ready: photoListReady } = usePhotoListState();
  const { packs, loadLanguage } = useLanguage();
  const oldNorsePack = packs.non;
  const { setActiveTabTitle } = useTabs();

  const rawSplat = params["*"] ?? "";
  let target = rawSplat;
  try {
    target = rawSplat ? decodeURIComponent(rawSplat) : "";
  } catch {
    target = rawSplat;
  }

  const [state, setState] = useState<InscriptionState | null>(null);
  const [activeBindrune, setActiveBindrune] = useState<{
    key: string;
    selection: ActiveBindruneSelection;
  } | null>(null);
  const [bindruneCombos, setBindruneCombos] = useState<{
    script: string;
    combinations: BindruneCombination[];
  } | null>(null);
  const bindruneNoteId = useId();
  const bindruneTriggerRefs = useRef<Map<string, HTMLElement>>(new Map());
  const loadedPackCount =
    meta?.info.inscriptions_packs?.length ?? (meta?.info.inscriptions_pack ? 1 : 0);
  const canTryLoadViking =
    !oldNorsePack.loaded &&
    Boolean(
      meta?.packMeta.optionalPacks?.non?.inscriptionsPacks?.length ||
        meta?.packMeta.optionalPacks?.non?.deferredInscriptionsPacks?.length,
    );
  const current = state?.key === target ? state : null;
  const photos = useInscriptionPhotos(current?.detail?.id ?? null);
  // The layout depends on whether there is a photo, so wait for that answer (it is capped).
  const detail = photos.ready ? (current?.detail ?? null) : null;
  const prerenderHtml =
    target && !detail && !current?.error && status !== "error"
      ? getInitialPrerender("inscription", target)
      : null;

  useEffect(() => {
    if (detail || current?.error || status === "error") {
      clearInitialPrerender();
    }
  }, [detail, current?.error, status]);

  usePageTitle(
    current?.detail
      ? formatInscriptionPageTitle(current.detail)
      : prerenderHtml
        ? null
        : target
          ? formatPageTitle(target.toUpperCase())
          : formatPageTitle("Inscription"),
  );

  useEffect(() => {
    if (!target || status !== "ready" || !client) return;
    let active = true;

    async function load() {
      let env = await client!.inscription(target);
      if (!env.ok && env.error.code === "not_found" && target.includes("-")) {
        env = await client!.inscription(target.replace(/-/g, " "));
      }
      if (!active) return;
      if (!env.ok && env.error.code === "not_found" && canTryLoadViking) {
        if (oldNorsePack.state.status === "idle") {
          void loadLanguage("non");
          return;
        }
        if (oldNorsePack.state.status === "loading") {
          return;
        }
      }
      if (!env.ok && env.error.code === "not_found" && deferredInscriptionsLoading) {
        return;
      }
      if (!env.ok) {
        setState({ key: target, detail: null, entryLabels: {}, error: env.error });
        return;
      }

      const detail = env.result;
      setActiveTabTitle(detail.signum);
      const uniqueIds = Array.from(
        new Set(detail.tokens.flatMap((tok) => tok.links.map((link) => link.entry))),
      );
      const entryLabels: Record<string, string> = {};
      await Promise.all(
        uniqueIds.map(async (id) => {
          const eEnv = await client!.entry(buildEntryRequest({ idOrLemma: id, withRunes: false }));
          if (eEnv.ok && "found" in eEnv.result) {
            entryLabels[id] = formatEntryLabel(eEnv.result.found);
          }
        }),
      );
      if (!active) return;
      setState({ key: target, detail, entryLabels, error: null });
    }

    load().catch((err: unknown) => {
      if (!active) return;
      setState({
        key: target,
        detail: null,
        entryLabels: {},
        error: {
          code: "worker_error",
          message: err instanceof Error ? err.message : String(err),
        },
      });
    });

    return () => {
      active = false;
    };
  }, [
    status,
    client,
    target,
    loadedPackCount,
    canTryLoadViking,
    oldNorsePack.state.status,
    loadLanguage,
    setActiveTabTitle,
    inscriptionsRevision,
    deferredInscriptionsLoading,
  ]);

  const hasPhotos = Boolean(photos.entry && photos.entry.photos.length > 0);
  const continental = detail ? isContinentalRecord(detail) : false;
  const vikingAge = detail?.corpus === "viking-age";
  const medieval = detail?.corpus === "medieval" || detail?.corpus === "gotland-medieval";
  const detailLanguage = (detail as (InscriptionResult & { language?: string | null }) | null)
    ?.language;
  const isStaveless = Boolean(detail?.rune_variant?.includes("staveless"));
  const bindrunesScript = detail ? bindrunesScriptForInscription(detail) : null;
  const detailHasBindrunes = Boolean(
    detail &&
      (hasBindrune(detail.runes) ||
        detail.sections?.some((s) => s.lines.some((l) => hasBindrune(l.runes)))),
  );

  const activeBindruneSelection = activeBindrune?.key === target ? activeBindrune.selection : null;
  const resolvedBindruneCombos =
    detailHasBindrunes && bindrunesScript
      ? (bindrunesCache.get(bindrunesScript) ??
        (bindruneCombos?.script === bindrunesScript ? bindruneCombos.combinations : null))
      : null;

  useEffect(() => {
    if (!detailHasBindrunes || !bindrunesScript || status !== "ready" || !client) {
      return;
    }
    if (bindrunesCache.has(bindrunesScript)) {
      return;
    }
    let active = true;
    void client
      .bindrunes(buildBindrunesRequest(bindrunesScript))
      .then((env) => {
        if (!active) return;
        if (env.ok) {
          bindrunesCache.set(bindrunesScript, env.result.combinations);
          setBindruneCombos({ script: bindrunesScript, combinations: env.result.combinations });
        }
      })
      .catch(() => {
        // Leave combos null so note shows the fallback message cleanly.
      });
    return () => {
      active = false;
    };
  }, [detailHasBindrunes, bindrunesScript, status, client]);

  function handleSelectBindrune(selection: ActiveBindruneSelection) {
    setActiveBindrune((prev) =>
      prev?.key === target && prev.selection.id === selection.id
        ? null
        : { key: target, selection },
    );
  }

  function handleCloseBindruneNote() {
    setActiveBindrune((prev) => {
      if (prev?.key === target) {
        const btn = bindruneTriggerRefs.current.get(prev.selection.id);
        if (btn) window.requestAnimationFrame(() => btn.focus());
      }
      return null;
    });
  }

  const linkedRows = detail
    ? detail.tokens.flatMap((tok) =>
        tok.links.map((link, lidx) => ({
          key: `${tok.index}-${link.entry}-${lidx}`,
          raw: tok.raw,
          runes: tok.runes,
          entry: link.entry,
          lemmaLabel: current?.entryLabels[link.entry] ?? link.entry,
          kind: link.kind,
          matchedForm: link.matched_form,
          basis: link.basis,
        })),
      )
    : [];
  const showLinkedRunes = linkedRows.some((row) => Boolean(row.runes));

  const objectEn = detail ? formatObjectTypeEn(detail.object) : null;
  const materialEn = detail ? formatMaterialEn(detail.object) : null;
  const objectDisplay = detail
    ? [objectEn, detail.object.lost ? "lost" : null].filter(Boolean).join(", ")
    : "";
  const findPlaceParts = detail ? formatDetailFindPlace(detail.signum, detail.object.find_place) : [];
  const coords = detail?.object.find_place.coordinates ?? null;
  const unknownProvenance = Boolean(detail?.object.find_place.unknown_provenance);
  const additionalMatches = detail?.additional_matches ?? [];
  const lines = detail
    ? (detail.sections ?? []).flatMap((section) =>
        section.lines.map((line) => ({ sectionLabel: section.label, ...line })),
      )
    : [];
  const hasRichLines = continental && lines.length > 0;

  const linkedTranslitSegments = detail
    ? splitByLinkedSpans(
        detail.transliteration,
        detail.tokens.flatMap((tok) =>
          tok.links.length > 0 && tok.span
            ? [{ start: tok.span.start, end: tok.span.end, data: tok }]
            : [],
        ),
      )
    : [];
  const linkedRuneSegments =
    detail && detail.runes
      ? splitByLinkedSpans(
          detail.runes,
          detail.tokens.flatMap((tok) =>
            tok.links.length > 0 && tok.runes_span
              ? [{ start: tok.runes_span.start, end: tok.runes_span.end, data: tok }]
              : [],
          ),
        )
      : [];

  const readingsChars =
    detail?.readings.reduce((total, reading) => total + reading.text.length, 0) ?? 0;
  const longReadings = readingsChars > LONG_READINGS_CHARS;
  // A short text leaves room beside a tall photo, so the object card goes under the text.
  // A very short one also gets a smaller photo.
  const firstPhoto = photos.entry?.photos[0];
  const textChars = readingsChars + 2 * (detail?.transliteration.length ?? 0);
  const briefText = textChars < BRIEF_TEXT_CHARS;
  const objectBesidePhoto = Boolean(
    firstPhoto &&
      (briefText ||
        (textChars < SHORT_TEXT_CHARS && firstPhoto.height > firstPhoto.width * 0.8)),
  );
  const layoutClass = [
    "inscription-layout",
    hasPhotos ? "inscription-layout-photo" : "inscription-layout-text",
    longReadings ? "inscription-layout-long" : "",
    briefText ? "inscription-layout-brief" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const objectCard = detail && (
    <section className="card inscription-object" aria-label="Object and context">
      <h2 className="section-heading">Object and context</h2>
      <dl className="inscription-dl">
        {detail.region_label && (
          <>
            <dt>Region / family</dt>
            <dd>{detail.region_label}</dd>
          </>
        )}
        {objectDisplay && (
          <>
            <dt>Object</dt>
            <dd>{objectDisplay}</dd>
          </>
        )}
        {materialEn && (
          <>
            <dt>Material</dt>
            <dd>{materialEn}</dd>
          </>
        )}
        {unknownProvenance ? (
          <>
            <dt>Find place</dt>
            <dd>Unknown (no confirmed find spot)</dd>
          </>
        ) : (
          findPlaceParts.length > 0 && (
            <>
              <dt>Find place</dt>
              <dd>{findPlaceParts.join(", ")}</dd>
            </>
          )
        )}
        {coords && !unknownProvenance && (
          <>
            <dt>Coordinates</dt>
            <dd>{formatCoordinates(coords.lat, coords.lon)}</dd>
          </>
        )}
        {detail.object.current_location && (
          <>
            <dt>Current location</dt>
            <dd>{detail.object.current_location}</dd>
          </>
        )}
        <dt>Dating</dt>
        <dd>{formatDatingWithYears(detail.dating)}</dd>
        {detailLanguage && (
          <>
            <dt>Language</dt>
            <dd>{detailLanguage}</dd>
          </>
        )}
        {detail.rune_variant && detail.rune_variant.length > 0 && (
          <>
            <dt>Rune variant</dt>
            <dd>
              {detail.rune_variant.join(", ")}
              {detail.rune_types_raw ? ` (${detail.rune_types_raw})` : ""}
            </dd>
          </>
        )}
      </dl>
    </section>
  );

  const readingsCard = detail && (
    <section className="card inscription-readings" aria-label="Readings and translation">
      <h2 className="section-heading">Readings and translation</h2>
      {detail.readings.length === 0 ? (
        <p className="inscription-muted">No readings or translations recorded.</p>
      ) : (
        <div className="inscription-readings-list">
          {detail.readings.map((reading, idx) => (
            <div key={`${reading.kind}-${idx}`} className="inscription-reading-item">
              <span className="inscription-reading-label">
                {formatReadingLabel(reading.kind, reading.text)}
              </span>
              <p className="inscription-reading-text">
                {normalizeLemmaForDisplay(reading.text)}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );

  if (prerenderHtml) {
    return (
      <div
        className="inscription-page"
        data-prerender="true"
        onClick={(e) => handlePrerenderLinkClick(e, navigate)}
        dangerouslySetInnerHTML={{ __html: prerenderHtml }}
      />
    );
  }

  return (
    <div className="inscription-page">
      <div className="inscription-nav-row">
        <Link to="/inscriptions" className="inscription-back">
          ← Back to all inscriptions
        </Link>
        <Link to="/" className="inscription-back-secondary">
          Search dictionary
        </Link>
      </div>

      {!target && (
        <section className="card">
          <p className="inscription-muted">Specify an inscription signum or ID in the URL.</p>
        </section>
      )}

      {current?.error && <ErrorBanner code={current.error.code} message={current.error.message} />}

      {target && !detail && !current?.error && status !== "error" && (
        <InscriptionSkeleton label="Loading inscription…" />
      )}

      {detail && (
        <>
          {additionalMatches.length > 0 && (
            <section className="card inscription-matches-banner" aria-label="Other objects with this number">
              <p className="inscription-matches-text">
                Several objects share the number {detail.signum}:{" "}
                <strong className="inscription-matches-current">{detail.id}</strong>
                {additionalMatches.map((match) => (
                  <span key={match.id}>
                    {" · "}
                    <Link to={inscriptionHref(match.id)}>
                      {match.id}
                      {match.title_en ? ` (${match.title_en})` : ""}
                    </Link>
                  </span>
                ))}
              </p>
            </section>
          )}

          <div className={layoutClass}>
            <div className="inscription-column">
              <header className="inscription-hero">
                <div className="inscription-title-row">
                  <h1 className="inscription-signum">{detail.signum}</h1>
                  <CopyButton
                    label="Copy"
                    ariaLabel="Copy signum and transliteration"
                    text={`${detail.signum} (${detail.transliteration})`}
                  />
                  {!continental && !vikingAge && !medieval && (
                    <button
                      type="button"
                      className="inscription-metre-btn"
                      onClick={() =>
                        navigate(`/metre?inscription=${encodeURIComponent(detail.signum)}`)
                      }
                    >
                      Check metre
                    </button>
                  )}
                </div>
                <div className="inscription-sub">
                  {detail.title_en || detail.rundata_signum}
                  {detail.title_de && detail.title_de !== detail.title_en
                    ? ` (${detail.title_de})`
                    : ""}
                </div>
                {detail.region_label && (
                  <div className="inscription-region-label">{detail.region_label}</div>
                )}
                {detail.other_signa.length > 0 && (
                  <div className="inscription-other-signa">
                    Other signa: {detail.other_signa.join(", ")}
                  </div>
                )}
                {detail.source_url && (
                  <div className="inscription-source-link-row">
                    <a href={detail.source_url} target="_blank" rel="noreferrer">
                      {continental
                        ? `Open ${detail.signum} in RuneS`
                        : `Open ${detail.signum} at source`}
                    </a>
                  </div>
                )}
              </header>

              {hasPhotos && (
                <InscriptionPhotoSection
                  signum={detail.signum}
                  entry={photos.entry}
                  version={photos.version}
                />
              )}

              {!objectBesidePhoto && objectCard}
            </div>

            <div className="inscription-column">
              <div className="rune-panel inscription-rune-panel" aria-label="Inscription text">
                {hasRichLines ? (
                  <div className="inscription-lines-stack">
                    {lines.map((line) => {
                      const note = formatRunesBasisNote(
                        line.runes,
                        line.runes_basis,
                        line.runes_reason,
                      );
                      return (
                        <div key={`${line.sectionLabel}-${line.index}`} className="inscription-line-block">
                          {line.runes && (
                            <div className="inscription-runes-row">
                              <div className="inscription-runes-large">
                                {isStaveless ? (
                                  line.runes
                                ) : (
                                  <BindruneRuns
                                    text={line.runes}
                                    keyPrefix={`rich-${line.sectionLabel}-${line.index}`}
                                    activeId={activeBindruneSelection?.id ?? null}
                                    noteId={bindruneNoteId}
                                    onSelect={handleSelectBindrune}
                                    triggerRefs={bindruneTriggerRefs}
                                  />
                                )}
                              </div>
                              <CopyButton
                                label="Copy runes"
                                ariaLabel="Copy line runes"
                                text={line.runes}
                                variant="dark"
                              />
                            </div>
                          )}
                          <div className="inscription-translit-row">
                            <div className="inscription-translit">{line.text}</div>
                            <CopyButton
                              label="Copy"
                              ariaLabel="Copy line reading"
                              text={line.text}
                              variant="dark"
                            />
                          </div>
                          {line.cleaned && line.cleaned !== line.text && (
                            <div className="inscription-line-cleaned">Cleaned reading: {line.cleaned}</div>
                          )}
                          {line.damage && line.damage.length > 0 && (
                            <div className="inscription-line-damage">
                              Damage/uncertainty:{" "}
                              {line.damage
                                .map((d) => `${d.kind} (${d.start}..${d.end})`)
                                .join(", ")}
                            </div>
                          )}
                          {note && <div className="inscription-line-note">{note}</div>}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    {detail.runes ? (
                      <div className="inscription-runes-row">
                        <div
                          className={
                            isStaveless
                              ? "inscription-runes-large runes-staveless"
                              : "inscription-runes-large"
                          }
                        >
                          {linkedRuneSegments.map((seg, idx) =>
                            seg.data ? (
                              isStaveless ? (
                                <Link
                                  key={`rune-${idx}`}
                                  to={entryHref(seg.data.links[0].entry)}
                                  className="inscription-token-link"
                                  title={seg.data.links
                                    .map((l) => current?.entryLabels[l.entry] ?? l.entry)
                                    .join(", ")}
                                >
                                  {seg.text}
                                </Link>
                              ) : (
                                <LinkedRuneSegment
                                  key={`rune-${idx}`}
                                  text={seg.text}
                                  to={entryHref(seg.data.links[0].entry)}
                                  title={seg.data.links
                                    .map((l) => current?.entryLabels[l.entry] ?? l.entry)
                                    .join(", ")}
                                  keyPrefix={`lr-${idx}`}
                                  activeId={activeBindruneSelection?.id ?? null}
                                  noteId={bindruneNoteId}
                                  onSelect={handleSelectBindrune}
                                  triggerRefs={bindruneTriggerRefs}
                                />
                              )
                            ) : isStaveless ? (
                              <span key={`rune-${idx}`}>{seg.text}</span>
                            ) : (
                              <BindruneRuns
                                key={`rune-${idx}`}
                                text={seg.text}
                                keyPrefix={`ur-${idx}`}
                                activeId={activeBindruneSelection?.id ?? null}
                                noteId={bindruneNoteId}
                                onSelect={handleSelectBindrune}
                                triggerRefs={bindruneTriggerRefs}
                              />
                            ),
                          )}
                        </div>
                        <CopyButton
                          label="Copy runes"
                          ariaLabel="Copy runes"
                          text={detail.runes}
                          variant="dark"
                        />
                      </div>
                    ) : (
                      <p className="inscription-certainty-note">
                        {formatNoRunesReason(detail.runes_reason)}
                      </p>
                    )}
                    <div className="inscription-translit-row">
                      <div className="inscription-translit">
                        {linkedTranslitSegments.map((seg, idx) =>
                          seg.data ? (
                            <Link
                              key={`tr-${idx}`}
                              to={entryHref(seg.data.links[0].entry)}
                              className="inscription-token-link"
                              title={seg.data.links
                                .map((l) => current?.entryLabels[l.entry] ?? l.entry)
                                .join(", ")}
                            >
                              {seg.text}
                            </Link>
                          ) : (
                            <span key={`tr-${idx}`}>{seg.text}</span>
                          ),
                        )}
                      </div>
                      <CopyButton
                        label="Copy"
                        ariaLabel="Copy transliteration"
                        text={detail.transliteration}
                        variant="dark"
                      />
                    </div>
                  </>
                )}
                {activeBindruneSelection && (
                  <BindruneNoteCard
                    id={bindruneNoteId}
                    raw={activeBindruneSelection.raw}
                    combinations={resolvedBindruneCombos}
                    onClose={handleCloseBindruneNote}
                  />
                )}
                {detail.runes_note && (
                  <p className="inscription-certainty-note">{detail.runes_note}</p>
                )}
                {isStaveless && (
                  <p className="inscription-certainty-note">
                    Staveless runes share Unicode code points with short-twig runes and are displayed using a dedicated staveless font.
                  </p>
                )}
                {detail.certainty_note && (
                  <p className="inscription-certainty-note">{detail.certainty_note}</p>
                )}
              </div>

              {!longReadings && readingsCard}

              {objectBesidePhoto && objectCard}

              {!hasPhotos && (
                <InscriptionPhotoSection
                  signum={detail.signum}
                  entry={photos.entry}
                  version={photos.version}
                />
              )}
            </div>
          </div>

          {longReadings && readingsCard}

          <Suspense fallback={null}>
            <LazyWhereFoundMap
              inscription={detail}
              allInscriptions={inscriptionsList?.inscriptions ?? null}
              photoList={photoList}
              photoListReady={photoListReady}
            />
          </Suspense>

          {detail.id.toLowerCase() === "n-a104" && (
            <Suspense fallback={null}>
              <LazyInscriptionKenningsCard inscriptionId={detail.id} />
            </Suspense>
          )}

          {(vikingAge || medieval) && detail.sections && detail.sections.length > 1 && (
            <section className="card" aria-label="Sections">
              <h2 className="section-heading">Sections</h2>
              <div className="inscription-sections-list">
                {detail.sections.map((section) => (
                  <div key={section.label} className="inscription-section-item">
                    <h3 className="inscription-reading-label">{section.label}</h3>
                    {section.lines.map((line) => (
                      <div key={`${section.label}-${line.index}`} className="inscription-section-line">
                        {line.runes && (
                          <div className={isStaveless ? "runes runes-staveless" : "runes"}>
                            {isStaveless ? (
                              line.runes
                            ) : (
                              <BindruneRuns
                                text={line.runes}
                                keyPrefix={`sec-${section.label}-${line.index}`}
                                activeId={activeBindruneSelection?.id ?? null}
                                noteId={bindruneNoteId}
                                onSelect={handleSelectBindrune}
                                triggerRefs={bindruneTriggerRefs}
                              />
                            )}
                          </div>
                        )}
                        <div className="lemma">{line.text}</div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="card" aria-label="Linked words">
            <h2 className="section-heading">Linked words</h2>
            {linkedRows.length === 0 ? (
              <p className="inscription-muted">No accepted links to dictionary entries.</p>
            ) : (
              <div
                className="paradigm-scroll scroll-table-wrap wurda-scroll"
                tabIndex={0}
                role="region"
                aria-label="Token links"
              >
                <table className="inscription-tokens-table">
                  <thead>
                    <tr>
                      <th scope="col">Token</th>
                      {showLinkedRunes && <th scope="col">Runes</th>}
                      <th scope="col">Dictionary entry</th>
                      <th scope="col">Match</th>
                      <th scope="col">Basis</th>
                    </tr>
                  </thead>
                  <tbody>
                    {linkedRows.map((row) => (
                      <tr key={row.key}>
                        <td className="lemma">{normalizeLemmaForDisplay(row.raw)}</td>
                        {showLinkedRunes && (
                          <td
                            className={
                              !row.runes
                                ? "inscription-muted"
                                : isStaveless
                                  ? "runes runes-staveless"
                                  : "runes"
                            }
                          >
                            {row.runes ?? "No runes"}
                          </td>
                        )}
                        <td>
                          <Link to={entryHref(row.entry)} className="lemma">
                            {normalizeLemmaForDisplay(row.lemmaLabel)}
                          </Link>
                        </td>
                        <td>
                          <span
                            className={
                              row.kind === "direct"
                                ? "inscription-kind-pill inscription-kind-direct"
                                : "inscription-kind-pill"
                            }
                          >
                            {row.kind === "compound"
                              ? `compound · in ${row.matchedForm}`
                              : "direct"}
                          </span>
                        </td>
                        <td className="inscription-muted">{formatLinkBasis(row.basis)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <InscriptionAttribution source={detail.source} />
          </section>
        </>
      )}
    </div>
  );
}
