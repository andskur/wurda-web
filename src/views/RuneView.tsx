import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { CopyButton } from "../components/CopyButton";
import { ErrorBanner } from "../components/ErrorBanner";
import { InscriptionThumb } from "../components/InscriptionThumb";
import { AboutSkeleton } from "../components/PageSkeleton";
import { useInscriptions } from "../context/InscriptionsContext";
import { useWurda } from "../context/WurdaContext";
import { defaultThumbKindFor, useDefaultThumbs } from "../lib/defaultThumbs";
import { formatDatingWithYears, inscriptionHref } from "../lib/inscriptionsFormat";
import { isStavelessScript, scriptClassForScript, scriptLangForScript } from "../lib/pairings";
import {
  ELDER_LATER_FORMS_SUBTITLE,
  isNordicId,
  LATER_MANUSCRIPTS_SUBTITLE,
  presentRuneKennings,
  sameRuneIds,
  type PresentedKenningRow,
} from "../lib/runeKennings";
import {
  cleanRuneGloss,
  findLetterBySlug,
  formatVerseText,
  inscriptionRuneFilterForScript,
  isRuneNameUncertain,
  poemHref,
  primaryRuneName,
  runeHref,
  scriptDisplayLabel,
} from "../lib/runeRoutes";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import { usePhotoListState } from "../lib/usePhotoList";
import "../styles/rune.css";
import type {
  InscriptionSummary,
  LoreKenning,
  LoreStanzaMatch,
  LoreWork,
  RuneBlock,
} from "../wasm/pkg/web/types";

interface LoadedRuneData {
  key: string;
  block: RuneBlock | null;
  blocksById: Record<string, RuneBlock>;
  kenningsByLetterId: Record<string, LoreKenning[]>;
  worksById: Record<string, LoreWork>;
  error: { code: string; message: string } | null;
}

interface StanzaDisplayEntry {
  id: string;
  match: LoreStanzaMatch;
  sourceScriptId: string;
  sourceRuneChar: string;
  sourceRuneName: string;
  isOwn: boolean;
}

function formatSwedishCredit(credit: string): string {
  const cut = credit.indexOf(" (");
  return cut >= 0 ? credit.slice(0, cut) : credit;
}

function KenningRowView({
  row,
  isVariant,
}: {
  row: PresentedKenningRow;
  isVariant: boolean;
}) {
  return (
    <div className={isVariant ? "rune-kenning-row rune-kenning-variant" : "rune-kenning-row"}>
      <div className="rune-kenning-main">
        <span className="rune-kenning-phrase">{row.phrase}</span>
        {row.meaning && <span className="rune-kenning-meaning">{row.meaning}</span>}
        {isVariant && row.manuscript && (
          <span className="rune-kenning-ms">Manuscript: {row.manuscript}</span>
        )}
      </div>
      <div className="rune-kenning-sources">
        {row.sources.map((src, idx) => {
          if (src.kind === "poem") {
            return (
              <Link key={`${src.stanzaId}-${idx}`} to={src.href}>
                {src.label}
              </Link>
            );
          }
          if (src.kind === "inscription") {
            return (
              <Link key={`${src.id}-${idx}`} to={src.href}>
                {src.label}
              </Link>
            );
          }
          if (src.url) {
            return (
              <a key={`${src.label}-${idx}`} href={src.url} target="_blank" rel="noreferrer">
                {src.label}
              </a>
            );
          }
          return (
            <span key={`${src.label}-${idx}`} className="rune-caption">
              {src.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function RuneView() {
  const { scriptId = "", runeSlug = "" } = useParams();
  const { status, client, meta, runeLoreState, ensureRuneLore } = useWurda();
  const { data: inscriptionsList } = useInscriptions();
  const { photoList, ready: photoListReady } = usePhotoListState();
  const { thumbs: defaultThumbs } = useDefaultThumbs();
  const routeKey = `${scriptId}/${runeSlug}`;

  const [loaded, setLoaded] = useState<LoadedRuneData | null>(null);
  const [expandedPoemsKey, setExpandedPoemsKey] = useState<string>("");
  const [expandedManuscriptsKey, setExpandedManuscriptsKey] = useState<string>("");

  const effectiveShowAllPoems = expandedPoemsKey === routeKey;
  const effectiveShowAllManuscripts = expandedManuscriptsKey === routeKey;

  const matched = useMemo(
    () => (meta ? findLetterBySlug(meta.scripts, scriptId, runeSlug) : null),
    [meta, scriptId, runeSlug],
  );

  const letterId = matched?.letter.id ?? null;
  const pageTitle = matched
    ? `${primaryRuneName(matched.letter)}, ${scriptDisplayLabel(matched.script.id)}`
    : runeSlug || "Rune";
  usePageTitle(formatPageTitle(pageTitle));

  useEffect(() => {
    if (status !== "ready" || !client) return;
    if (runeLoreState.status === "idle") {
      void ensureRuneLore();
    }
  }, [status, client, runeLoreState.status, ensureRuneLore]);

  useEffect(() => {
    if (status !== "ready" || !client || !matched || !letterId) return;
    if (runeLoreState.status !== "ready") return;
    let active = true;

    async function load() {
      const runeEnv = await client!.rune({ query: letterId!, script: matched!.script.id });
      if (!active) return;
      if (!runeEnv.ok) {
        setLoaded({
          key: routeKey,
          block: null,
          blocksById: {},
          kenningsByLetterId: {},
          worksById: {},
          error: runeEnv.error,
        });
        return;
      }

      const mainBlock =
        runeEnv.result.blocks.find((b) => b.letter_id === letterId) ??
        runeEnv.result.blocks[0] ??
        null;
      if (!mainBlock) {
        setLoaded({
          key: routeKey,
          block: null,
          blocksById: {},
          kenningsByLetterId: {},
          worksById: {},
          error: { code: "not_found", message: "Rune not found in rune-lore data." },
        });
        return;
      }

      const blocksById: Record<string, RuneBlock> = { [mainBlock.letter_id]: mainBlock };
      const worksById: Record<string, LoreWork> = {};
      for (const w of runeEnv.result.sources) worksById[w.id] = w;

      const relIds = Array.from(
        new Set(
          mainBlock.related_runes
            .filter((r) => r.kind === "same" || r.kind === "derived")
            .map((r) => r.letter_id),
        ),
      );

      // Load one hop of related blocks so `sameRuneIds` and stanzas work completely.
      await Promise.all(
        relIds.map(async (rid) => {
          const rEnv = await client!.rune({ query: rid });
          if (rEnv.ok) {
            for (const w of rEnv.result.sources) worksById[w.id] = w;
            for (const b of rEnv.result.blocks) blocksById[b.letter_id] = b;
          }
        }),
      );

      // Check second-hop same links (e.g. short-twig -> long-branch -> anglo-saxon).
      const secondHop = new Set<string>();
      for (const b of Object.values(blocksById)) {
        for (const r of b.related_runes) {
          if (r.kind === "same" && !blocksById[r.letter_id]) secondHop.add(r.letter_id);
        }
      }
      if (secondHop.size > 0) {
        await Promise.all(
          Array.from(secondHop).map(async (rid) => {
            const rEnv = await client!.rune({ query: rid });
            if (rEnv.ok) {
              for (const w of rEnv.result.sources) worksById[w.id] = w;
              for (const b of rEnv.result.blocks) blocksById[b.letter_id] = b;
            }
          }),
        );
      }

      const allSameIds = Array.from(sameRuneIds(mainBlock.letter_id, blocksById));
      const kenningsByLetterId: Record<string, LoreKenning[]> = {};

      await Promise.all(
        allSameIds.map(async (lid) => {
          const blk = blocksById[lid];
          const kEnv = await client!.kennings({
            query: lid,
            script: blk?.script_id ?? null,
            all: true,
          });
          if (kEnv.ok) {
            for (const w of kEnv.result.sources) worksById[w.id] = w;
            kenningsByLetterId[lid] = kEnv.result.items;
          }
        }),
      );

      if (!active) return;
      setLoaded({
        key: routeKey,
        block: mainBlock,
        blocksById,
        kenningsByLetterId,
        worksById,
        error: null,
      });
    }

    load().catch((err: unknown) => {
      if (!active) return;
      setLoaded({
        key: routeKey,
        block: null,
        blocksById: {},
        kenningsByLetterId: {},
        worksById: {},
        error: {
          code: "worker_error",
          message: err instanceof Error ? err.message : String(err),
        },
      });
    });

    return () => {
      active = false;
    };
  }, [status, client, matched, letterId, routeKey, runeLoreState.status]);

  const current = loaded?.key === routeKey ? loaded : null;
  const block = current?.block ?? null;

  const kenningsPresentation = useMemo(() => {
    if (!block || !current) return null;
    return presentRuneKennings(
      block,
      current.blocksById,
      current.kenningsByLetterId,
      current.worksById,
    );
  }, [block, current]);

  const stanzaGroups = useMemo(() => {
    if (!block || !current) return { own: [] as StanzaDisplayEntry[], related: [] as StanzaDisplayEntry[] };
    const seen = new Set<string>();
    const own: StanzaDisplayEntry[] = [];
    for (const m of block.stanzas) {
      const id = `${m.poem_id}:${m.stanza.id}`;
      if (seen.has(id)) continue;
      seen.add(id);
      own.push({
        id,
        match: m,
        sourceScriptId: block.script_id,
        sourceRuneChar: block.char ?? "",
        sourceRuneName: primaryRuneName(block),
        isOwn: true,
      });
    }
    const related: StanzaDisplayEntry[] = [];
    const isElder = block.script_id === "elder-futhark";
    const isNordic =
      block.script_id.startsWith("younger-futhark") || block.script_id === "medieval-runes";
    const relIds = Array.from(sameRuneIds(block.letter_id, current.blocksById))
      .filter((id) => id !== block.letter_id)
      .filter((id) => (isElder ? true : isNordic ? isNordicId(id) : false))
      .sort();
    for (const rid of relIds) {
      const rb = current.blocksById[rid];
      if (!rb) continue;
      for (const m of rb.stanzas) {
        const id = `${m.poem_id}:${m.stanza.id}`;
        if (seen.has(id)) continue;
        seen.add(id);
        related.push({
          id,
          match: m,
          sourceScriptId: rb.script_id,
          sourceRuneChar: rb.char ?? "",
          sourceRuneName: primaryRuneName(rb),
          isOwn: false,
        });
      }
    }
    return { own, related };
  }, [block, current]);

  const matchingInscriptions = useMemo(() => {
    const ch = block?.char;
    const sid = block?.script_id;
    const all = inscriptionsList?.inscriptions ?? [];
    if (!ch || !sid || all.length === 0) return { total: 0, examples: [] as InscriptionSummary[] };
    const matchesScript = (ins: InscriptionSummary): boolean => {
      const corpus = ins.corpus ?? "";
      const variants = (ins.rune_variant ?? []).map((v) => v.toLowerCase());
      switch (sid) {
        case "elder-futhark":
          return corpus === "scandinavia" || corpus === "continental";
        case "anglo-frisian-futhorc":
          return corpus === "old-english";
        case "younger-futhark.long-branch":
          return corpus === "viking-age" && !variants.includes("staveless");
        case "younger-futhark.short-twig":
          return variants.includes("short-twig");
        case "younger-futhark.staveless":
          return variants.includes("staveless");
        case "medieval-runes":
          return corpus === "medieval" || corpus === "gotland-medieval";
        default:
          return false;
      }
    };
    const hits: InscriptionSummary[] = [];
    for (const ins of all) {
      if (matchesScript(ins) && ins.runes && ins.runes.includes(ch)) {
        hits.push(ins);
      }
    }
    const thumbSet = photoList?.withThumb ?? null;
    const withPhoto = hits.filter((i) => thumbSet?.has(i.id));
    const withoutPhoto = hits.filter((i) => !thumbSet?.has(i.id));
    return { total: hits.length, examples: [...withPhoto, ...withoutPhoto].slice(0, 3) };
  }, [block, inscriptionsList, photoList]);

  const derivedOrigin = useMemo(() => {
    if (!block || !current || block.meaning) return null;
    const rel = block.related_runes.find((r) => r.kind === "derived" && r.direction === "outgoing");
    if (!rel) return null;
    const base = current.blocksById[rel.letter_id];
    return base ? { rel, base } : null;
  }, [block, current]);

  const otherAlphabetLinks = useMemo(() => {
    if (!block || !current) return [];
    const seen = new Set<string>([block.letter_id]);
    const out: Array<{
      letterId: string;
      scriptId: string;
      char: string | null;
      name: string;
      scriptLabel: string;
    }> = [];
    for (const rel of block.related_runes) {
      if (rel.script_id === block.script_id || seen.has(rel.letter_id)) continue;
      seen.add(rel.letter_id);
      const target = current.blocksById[rel.letter_id];
      out.push({
        letterId: rel.letter_id,
        scriptId: rel.script_id,
        char: target?.char ?? rel.char,
        name: target ? primaryRuneName(target) : (rel.name ?? rel.letter_id),
        scriptLabel: scriptDisplayLabel(rel.script_id),
      });
    }
    return out;
  }, [block, current]);

  const thumbSet = photoList?.withThumb ?? null;

  if (status === "ready" && !matched) {
    return (
      <div className="rune-page">
        <div className="rune-nav-row">
          <Link to="/runes/alphabets">← Back to alphabets</Link>
        </div>
        <ErrorBanner code="not_found" message={`Unknown rune: ${scriptId}/${runeSlug}`} />
      </div>
    );
  }

  const loadingError = runeLoreState.status === "error"
    ? { code: runeLoreState.errorCode ?? "load_failed", message: runeLoreState.error ?? "Failed to load rune data." }
    : current?.error ?? null;

  const indexInScript = matched
    ? matched.script.letters.findIndex((l) => l.id === matched.letter.id) + 1
    : 0;
  const totalInScript = matched?.script.letters.length ?? 0;
  const runeName = block
    ? primaryRuneName(block)
    : matched
      ? primaryRuneName(matched.letter)
      : runeSlug;
  const nameUncertain = block
    ? isRuneNameUncertain(block)
    : matched
      ? isRuneNameUncertain(matched.letter)
      : false;
  const sounds = (block?.sounds ?? matched?.letter.sounds ?? []).join(", ");
  const glyph = block?.char ?? matched?.letter.char ?? "";
  const isStaveless = isStavelessScript(scriptId);
  const runicClass = scriptClassForScript(scriptId);
  const runicLang = scriptLangForScript(scriptId);
  const insFilterSlug = inscriptionRuneFilterForScript(scriptId);
  const combinedStanzas = [...stanzaGroups.own, ...stanzaGroups.related];
  const visibleStanzas = effectiveShowAllPoems ? combinedStanzas : combinedStanzas.slice(0, 2);
  const isElderOnlyStanzas =
    block?.script_id === "elder-futhark" &&
    stanzaGroups.own.length === 0 &&
    stanzaGroups.related.length > 0;

  return (
    <div className="rune-page">
      <div className="rune-nav-row">
        <Link to="/runes/alphabets">← Back to alphabets</Link>
        <Link to="/poem">Rune poems</Link>
      </div>

      {loadingError && (
        <ErrorBanner
          code={loadingError.code}
          message={loadingError.message}
          onRetry={
            runeLoreState.status === "error"
              ? () => {
                  void ensureRuneLore({ forceReload: true });
                }
              : undefined
          }
        />
      )}

      {!block && !loadingError && <AboutSkeleton label="Loading rune details…" />}

      {block && (
        <>
          <header className="rune-hero">
            <div className="rune-hero-main">
              <span
                className={`rune-hero-glyph ${runicClass}`.trim()}
                lang={runicLang}
                aria-label={`Rune ${runeName.replace(/\*/g, "")}`}
              >
                {glyph}
              </span>
              <div className="rune-hero-info">
                <h1 className="rune-hero-title">
                  {runeName}
                  {nameUncertain ? " (uncertain)" : ""}
                </h1>
                <div className="rune-hero-meta">
                  {sounds
                    ? `${scriptDisplayLabel(block.script_id)} · Sound: ${sounds}`
                    : scriptDisplayLabel(block.script_id)}
                </div>
                {indexInScript > 0 && totalInScript > 0 && (
                  <div className="rune-hero-meta">
                    Rune {indexInScript} of {totalInScript}
                  </div>
                )}
              </div>
            </div>
            {isStaveless && glyph && (
              <div className="rune-hero-actions">
                <CopyButton label="Copy rune" ariaLabel="Copy rune" text={glyph} variant="dark" />
                <span className="rune-hero-meta">
                  Copied text uses standard short-twig Unicode characters.
                </span>
              </div>
            )}
          </header>

          {(block.meaning || derivedOrigin) && (
            <section className="card" aria-label="Meaning">
              <h2 className="section-heading">Meaning</h2>
              {block.meaning ? (
                <div className="rune-meaning-body">
                  {(() => {
                    const gloss = cleanRuneGloss(block.meaning.meanings.en?.gloss);
                    const exps = block.meaning.competing_explanations;
                    return (
                      <>
                        {gloss && <p className="rune-meaning-text">{gloss}</p>}
                        {!gloss && exps.length === 0 && (
                          <>
                            <p className="rune-meaning-text">No agreed meaning.</p>
                            {block.meaning.unknown_reason && (
                              <p className="rune-muted">{block.meaning.unknown_reason}</p>
                            )}
                          </>
                        )}
                        {exps.map((exp, idx) => (
                          <div
                            key={`${exp.proposed_by}-${idx}`}
                            className={
                              idx === 0 && !gloss
                                ? "rune-explanation rune-explanation-first"
                                : "rune-explanation"
                            }
                          >
                            <p className="rune-meaning-text">{exp.proposal}</p>
                            {(exps.length > 1 || exp.proposed_by) && (
                              <p className="rune-caption">{exp.proposed_by}</p>
                            )}
                          </div>
                        ))}
                      </>
                    );
                  })()}
                </div>
              ) : (
                derivedOrigin && (
                  <Link
                    to={runeHref(derivedOrigin.base.script_id, derivedOrigin.base.letter_id)}
                    className="rune-origin-link"
                  >
                    <span>
                      {(derivedOrigin.rel.note ?? "").toLowerCase().includes("dotted")
                        ? "Dotted form of "
                        : (derivedOrigin.rel.note ?? "").toLowerCase().includes("reversed variant")
                          ? "Reversed variant of "
                          : "Derived from "}
                      <span className={scriptClassForScript(derivedOrigin.base.script_id)}>
                        {derivedOrigin.base.char ?? ""}
                      </span>{" "}
                      <strong>{primaryRuneName(derivedOrigin.base)}.</strong>
                    </span>
                    <span aria-hidden="true">→</span>
                  </Link>
                )
              )}
            </section>
          )}

          {matchingInscriptions.total > 0 && matchingInscriptions.examples.length > 0 && (
            <section className="card" aria-label="Inscriptions">
              <div className="rune-section-head">
                <h2 className="section-heading">Inscriptions</h2>
                {insFilterSlug && (
                  <Link
                    to={`/inscriptions?age=all&runes=${encodeURIComponent(insFilterSlug)}`}
                    className="rune-section-link"
                  >
                    Show all {matchingInscriptions.total.toLocaleString("en-US")}
                  </Link>
                )}
              </div>
              <ul className="rune-list">
                {matchingInscriptions.examples.map((ins) => {
                  const metaLine = [
                    ins.object_type_en,
                    ins.find_place.place,
                    formatDatingWithYears(ins.dating),
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <li key={ins.id} className="rune-list-item">
                      <Link to={inscriptionHref(ins.id)} className="rune-ins-row">
                        <InscriptionThumb
                          inscriptionId={ins.id}
                          hasThumb={Boolean(thumbSet?.has(ins.id))}
                          defaultKind={defaultThumbKindFor(defaultThumbs, ins.id)}
                          ready={photoListReady}
                          version={photoList?.version}
                          size={56}
                        />
                        <div className="rune-ins-body">
                          <span className="rune-ins-signum">{ins.signum}</span>
                          {metaLine && <span className="rune-ins-meta">{metaLine}</span>}
                          {ins.runes && (
                            <span
                              className={`rune-ins-snippet ${
                                ins.rune_variant?.includes("staveless") ? "runes-staveless" : ""
                              }`.trim()}
                            >
                              {ins.runes}
                            </span>
                          )}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {combinedStanzas.length > 0 && (
            <section className="card" aria-label="Rune poems">
              <h2 className="section-heading">Rune poems</h2>
              {isElderOnlyStanzas && (
                <p className="rune-muted" style={{ marginBottom: 10 }}>
                  {ELDER_LATER_FORMS_SUBTITLE}
                </p>
              )}
              <ul className="rune-list">
                {visibleStanzas.map((entry, idx) => {
                  const prevIsOwn = idx > 0 ? visibleStanzas[idx - 1].isOwn : true;
                  const showRelatedLabel =
                    !entry.isOwn && prevIsOwn && stanzaGroups.own.length > 0;
                  const tr = entry.match.stanza.translations.en;
                  const shortPoem = entry.match.poem_name.replace(/ Rune Poem$/i, "");
                  return (
                    <li key={entry.id} className="rune-list-item">
                      {showRelatedLabel && <div className="rune-subheading rune-subheading-first">Related</div>}
                      <div className="rune-stanza-head">
                        <span className="rune-stanza-source">
                          <span>{shortPoem} ·</span>
                          {entry.sourceRuneChar && (
                            <span className={scriptClassForScript(entry.sourceScriptId)}>
                              {entry.sourceRuneChar}
                            </span>
                          )}
                          <span>{entry.sourceRuneName}</span>
                        </span>
                        <Link
                          to={poemHref(entry.match.poem_id, entry.match.stanza.id)}
                          className="rune-section-link"
                        >
                          Open poem
                        </Link>
                      </div>
                      <p className="rune-stanza-verse">
                        {formatVerseText(entry.match.stanza.edition_text)}
                      </p>
                      {tr?.text ? (
                        <p className="rune-stanza-trans">{tr.text}</p>
                      ) : (
                        tr?.note && <p className="rune-caption">{tr.note}</p>
                      )}
                      {tr?.credit && (
                        <p className="rune-stanza-credit">
                          <span>© {formatSwedishCredit(tr.credit)}, used with permission</span>
                          {tr.source_url && (
                            <a href={tr.source_url} target="_blank" rel="noreferrer">
                              Source
                            </a>
                          )}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
              {combinedStanzas.length > 2 && !effectiveShowAllPoems && (
                <button
                  type="button"
                  className="rune-expand-btn"
                  onClick={() => setExpandedPoemsKey(routeKey)}
                >
                  Show all {combinedStanzas.length}
                </button>
              )}
            </section>
          )}

          {kenningsPresentation && !kenningsPresentation.isEmpty && (
            <section className="card" aria-label="Kennings">
              <h2 className="section-heading">Kennings</h2>
              {kenningsPresentation.isElderOnlyRelated && (
                <p className="rune-muted" style={{ marginBottom: 10 }}>
                  {ELDER_LATER_FORMS_SUBTITLE}
                </p>
              )}

              {kenningsPresentation.kenningRows.length > 0 && (
                <ul className="rune-list">
                  {kenningsPresentation.kenningRows.map((row) => (
                    <li key={row.id} className="rune-list-item">
                      <KenningRowView row={row} isVariant={false} />
                      {row.variants.map((v) => (
                        <KenningRowView key={v.id} row={v} isVariant={true} />
                      ))}
                    </li>
                  ))}
                </ul>
              )}

              {kenningsPresentation.descriptionRows.length > 0 && (
                <>
                  <h3
                    className={
                      kenningsPresentation.kenningRows.length === 0
                        ? "rune-subheading rune-subheading-first"
                        : "rune-subheading"
                    }
                  >
                    Descriptions
                  </h3>
                  <ul className="rune-list">
                    {kenningsPresentation.descriptionRows.map((row) => (
                      <li key={row.id} className="rune-list-item">
                        <KenningRowView row={row} isVariant={false} />
                        {row.variants.map((v) => (
                          <KenningRowView key={v.id} row={v} isVariant={true} />
                        ))}
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {kenningsPresentation.manuscriptRows.length > 0 && (
                <>
                  <h3
                    className={
                      kenningsPresentation.hasPoemOrInscriptionRows
                        ? "rune-subheading-plain"
                        : "rune-subheading-plain rune-subheading-first"
                    }
                  >
                    Later manuscripts
                  </h3>
                  <p className="rune-muted" style={{ marginBottom: 10 }}>
                    {LATER_MANUSCRIPTS_SUBTITLE}
                  </p>
                  <ul className="rune-list">
                    {(effectiveShowAllManuscripts
                      ? kenningsPresentation.manuscriptRows
                      : kenningsPresentation.manuscriptRows.slice(0, 3)
                    ).map((row) => (
                      <li key={row.id} className="rune-list-item">
                        <KenningRowView row={row} isVariant={false} />
                      </li>
                    ))}
                  </ul>
                  {kenningsPresentation.totalManuscriptCount > 3 && (
                    <button
                      type="button"
                      className="rune-expand-btn"
                      onClick={() =>
                        setExpandedManuscriptsKey((prev) => (prev === routeKey ? "" : routeKey))
                      }
                    >
                      {effectiveShowAllManuscripts
                        ? "Show fewer"
                        : `Show all ${kenningsPresentation.totalManuscriptCount}`}
                    </button>
                  )}
                </>
              )}
            </section>
          )}

          {otherAlphabetLinks.length > 0 && (
            <section className="card" aria-label="Other alphabets">
              <h2 className="section-heading">Other alphabets</h2>
              <ul className="rune-list">
                {otherAlphabetLinks.map((link) => (
                  <li key={link.letterId} className="rune-list-item">
                    <Link
                      to={runeHref(link.scriptId, link.letterId)}
                      className="rune-other-link"
                    >
                      <span
                        className={`rune-other-glyph ${scriptClassForScript(link.scriptId)}`.trim()}
                        lang={scriptLangForScript(link.scriptId)}
                      >
                        {link.char ?? ""}
                      </span>
                      <span className="rune-other-body">
                        <span className="rune-other-name">{link.name}</span>
                        <span className="rune-other-script">{link.scriptLabel}</span>
                      </span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
