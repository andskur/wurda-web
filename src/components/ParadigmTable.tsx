import { Fragment, useEffect, useMemo, useRef, useState } from "react";

import { normalizeLemmaForDisplay } from "../lib/format";

import { useDraft } from "../context/DraftContext";
import { useLanguage } from "../context/LanguageContext";
import { useWurda } from "../context/WurdaContext";
import {
  isStavelessPairing,
  languageForEntryId,
  pairingForLanguage,
  scriptClassForPairing,
  scriptLangForPairing,
  signNoun,
} from "../lib/pairings";
import { shortVerse, summariseFormLabels, verseTitle } from "../lib/verses";
import {
  buildParadigmView,
  formatLeftoverAsTsv,
  formatTableAsTsv,
} from "../lib/paradigmGrid";
import { buildWriteRequest } from "../lib/requests";
import type { ParadigmForm, ParadigmRow, TextSource } from "../wasm/pkg/web/types";
import { CopyButton } from "./CopyButton";
import { VerseLegend } from "./VerseLegend";

interface CachedRune {
  text: string;
  labelKind: string;
  basisKind: string;
  warnings: string[];
}

function FormCell({
  forms,
  showRunes,
  pairing,
  runeCache,
  entryId,
  slotLabel,
  onAddForm,
}: {
  forms: ParadigmForm[];
  showRunes: boolean;
  pairing?: string;
  runeCache: Record<string, CachedRune>;
  entryId?: string;
  slotLabel?: string;
  onAddForm?: (entryId: string, form: string, slot: string | null, runicText: string | null) => void;
}) {
  if (forms.length === 0) return <span className="muted-dash">–</span>;

  const entries = showRunes && pairing
    ? forms.map((f) => runeCache[`${pairing}\0${f.runic_text ?? f.form}`] ?? null)
    : null;
  const cellWarnings = entries
    ? Array.from(new Set(entries.flatMap((e) => e?.warnings ?? [])))
    : [];

  return (
    <div className="form-cell">
      <div className="form-line">
        {forms.map((f, idx) => {
          const display = normalizeLemmaForDisplay(f.form);
          return (
            <Fragment key={`${f.form}\0${idx}`}>
              {idx > 0 && ", "}
              <span className="form-word lemma" title={`Origin: ${f.origin}`}>
                {display}
              </span>
              {f.in_text && (
                <span className="form-verse" title={verseTitle(f.in_text)}>
                  {" "}
                  {shortVerse(f.in_text)}
                </span>
              )}
              {entryId && onAddForm && (
                <button
                  type="button"
                  className="draft-add-btn"
                  aria-label={`Add ${display} to draft`}
                  title={`Add ${display} to draft`}
                  onClick={() =>
                    onAddForm(entryId, f.form, slotLabel ?? null, f.runic_text ?? null)
                  }
                >
                  +
                </button>
              )}
            </Fragment>
          );
        })}
      </div>
      {entries !== null && (
        <div
          className={`form-runes runes ${scriptClassForPairing(pairing)}`.trim()}
          lang={scriptLangForPairing(pairing)}
        >
          {entries.map((e) => e?.text ?? "…").join(", ")}
          {cellWarnings.length > 0 && (
            <span
              className="form-rune-warn"
              title={cellWarnings.join("; ")}
              aria-label={`Warning: ${cellWarnings.join("; ")}`}
            >
              {" "}
              (!)
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function FormsPill({ forms }: { forms: ParadigmForm[] }) {
  const { kind, text } = summariseFormLabels(forms);
  return <span className={`pill pill-${kind}`}>{text}</span>;
}

export function ParadigmTable({
  rows,
  entryId,
  language,
  pairingOverride,
  noTableReason,
  otherForms = [],
  textSource,
}: {
  rows: ParadigmRow[];
  otherForms?: ParadigmForm[];
  textSource?: TextSource;
  entryId?: string;
  language?: string;
  pairingOverride?: string;
  noTableReason?: string | null;
}) {
  const { client } = useWurda();
  const { yfVariant } = useLanguage();
  const { addEntryItem } = useDraft();
  const handleAddForm = (
    id: string,
    form: string,
    slot: string | null,
    runicText: string | null,
  ) => {
    addEntryItem({ entryId: id, form, runicText, slot });
  };
  const resolvedLang = language ?? languageForEntryId(entryId);
  const pairing = pairingOverride ?? pairingForLanguage(resolvedLang, yfVariant);
  const [showRunes, setShowRunes] = useState(false);
  const [runeCache, setRuneCache] = useState<Record<string, CachedRune>>({});
  const cacheRef = useRef<Record<string, CachedRune>>({});

  useEffect(() => {
    cacheRef.current = runeCache;
  }, [runeCache]);

  const view = useMemo(() => buildParadigmView(rows), [rows]);

  const uniqueForms = useMemo(() => {
    const seen = new Set<string>();
    for (const row of rows) {
      for (const f of row.forms) seen.add(f.runic_text ?? f.form);
    }
    return Array.from(seen);
  }, [rows]);

  useEffect(() => {
    if (!showRunes || !client || !pairing) return;
    let active = true;
    const missing = uniqueForms.filter((form) => !(`${pairing}\0${form}` in cacheRef.current));
    if (missing.length === 0) return;

    async function loadChunks() {
      const chunkSize = 12;
      for (let i = 0; i < missing.length; i += chunkSize) {
        if (!active) return;
        const batch = missing.slice(i, i + chunkSize);
        const entries = await Promise.all(
          batch.map(async (form) => {
            try {
              const env = await client!.write(
                buildWriteRequest({ textOrId: form, pairing, trace: false, maxAlternatives: 0 }),
              );
              return env.ok
                ? ([
                    `${pairing}\0${form}`,
                    {
                      text: env.result.text,
                      labelKind: env.result.label.kind,
                      basisKind: env.result.basis.kind,
                      warnings: env.result.warnings.map((w) => w.message),
                    },
                  ] as const)
                : null;
            } catch {
              return null;
            }
          }),
        );
        if (!active) return;
        const updates: Record<string, CachedRune> = {};
        for (const pair of entries) {
          if (pair) updates[pair[0]] = pair[1];
        }
        if (Object.keys(updates).length > 0) {
          setRuneCache((prev) => ({ ...prev, ...updates }));
        }
      }
    }

    void loadChunks();
    return () => {
      active = false;
    };
  }, [showRunes, client, pairing, uniqueForms]);

  const runeSummary = useMemo(() => {
    if (!showRunes || !pairing) return null;
    const loaded = uniqueForms
      .map((form) => runeCache[`${pairing}\0${form}`])
      .filter((item): item is CachedRune => item !== undefined);
    const labelKinds = Array.from(new Set(loaded.map((item) => item.labelKind)));
    const basisKinds = Array.from(new Set(loaded.map((item) => item.basisKind)));
    const warnedCount = loaded.filter((item) => item.warnings.length > 0).length;
    const warnings = Array.from(new Set(loaded.flatMap((item) => item.warnings)));
    return {
      labelText: labelKinds.length > 0 ? labelKinds.join("/") : null,
      basisText: basisKinds.length > 0 ? basisKinds.join("/") : null,
      warnedCount,
      warnings,
    };
  }, [showRunes, pairing, uniqueForms, runeCache]);

  const listedForms = otherForms.length > 0 && (
    <div className="paradigm-block" aria-label="Forms without a place in the table" role="group">
      <h3 className="paradigm-block-title">Forms without a place in the table</h3>
      <p className="entry-muted">
        Wiktionary lists these as forms of this word and does not say which case or person they are.
      </p>
      <ul className="listed-forms">
        {otherForms.map((form) => (
          <li key={form.form}>
            <span className="lemma">{normalizeLemmaForDisplay(form.form)}</span>
            {form.in_text && (
              <span className="form-verse" title={verseTitle(form.in_text)}>
                {" "}
                {shortVerse(form.in_text)}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
  const legend = (
    <VerseLegend forms={[...rows.flatMap((row) => row.forms), ...otherForms]} source={textSource} />
  );

  if (rows.length === 0) {
    const cleaned = noTableReason?.trim().replace(/\.$/, "");
    return (
      <>
        {cleaned ? (
          <p className="entry-muted paradigm-no-table">No inflection table: {cleaned}.</p>
        ) : (
          <p className="entry-muted">No stored paradigm forms for this entry.</p>
        )}
        {listedForms}
        {listedForms && legend}
      </>
    );
  }

  const staveless = isStavelessPairing(pairing);

  const renderTableBlock = (block: (typeof view.tables)[number]) => (
    <div key={block.id} className="paradigm-block">
      <div className="paradigm-block-head">
        <div className="paradigm-block-meta">
          {block.title && <h3 className="paradigm-block-title">{block.title}</h3>}
          <FormsPill forms={block.rows.flatMap((row) => row.cells.flat())} />
        </div>
        <CopyButton
          label="Copy table"
          ariaLabel={block.title ? `Copy ${block.title} table` : "Copy table"}
          text={formatTableAsTsv(block)}
        />
      </div>
      <div
        className="paradigm-scroll scroll-table-wrap wurda-scroll"
        tabIndex={0}
        role="region"
        aria-label={block.title ? `${block.title} table` : "Forms table"}
      >
        <table
          className={
            block.id === "nominal-definite"
              ? "paradigm-table paradigm-table--definite"
              : "paradigm-table"
          }
        >
          <thead>
            <tr>
              <th>{block.cornerHeader}</th>
              {block.columns.map((col) => (
                <th key={col}>{col}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                {row.cells.map((cell, colIdx) => (
                  <td key={`${block.id}|${row.label}|${block.columns[colIdx]}`}>
                    <FormCell
                      forms={cell}
                      showRunes={showRunes}
                      pairing={pairing}
                      runeCache={runeCache}
                      entryId={entryId}
                      slotLabel={`${block.title ? `${block.title} · ` : ""}${row.label} ${block.columns[colIdx]}`}
                      onAddForm={handleAddForm}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="paradigm-views">
      {pairing && (
        <div className="paradigm-toolbar">
          <div className="paradigm-toolbar-top">
            <label className="paradigm-toggle">
              <input
                type="checkbox"
                checked={showRunes}
                onChange={(e) => setShowRunes(e.target.checked)}
              />
              <span>Show {signNoun(pairing, 2)}</span>
            </label>
            {runeSummary && (
              <span className="paradigm-runes-note">
                {signNoun(pairing, 2) === "letters" ? "Letters" : "Runes"}:{" "}
                {runeSummary.labelText ? `${runeSummary.labelText} · ` : ""}
                {runeSummary.basisText ? `basis: ${runeSummary.basisText} · ` : ""}
                draft spelling rules (pairing {pairing})
                {staveless ? " · Copied text uses standard short-twig Unicode characters." : ""}
                {runeSummary.warnedCount > 0 && (
                  <>
                    {" · "}
                    <span
                      className="form-rune-warn"
                      title={runeSummary.warnings.join("; ")}
                    >
                      {runeSummary.warnedCount} form
                      {runeSummary.warnedCount === 1 ? "" : "s"} with notes
                    </span>
                  </>
                )}
              </span>
            )}
          </div>
          {runeSummary && runeSummary.warnings.length > 0 && (
            <ul className="paradigm-rune-warnings">
              {runeSummary.warnings.map((msg, idx) => (
                <li key={idx}>{msg}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {view.summary.length > 0 && (
        <dl className="paradigm-summary">
          {view.summary.map((item) => (
            <div key={item.label} className="paradigm-summary-item">
              <dt>{item.label}</dt>
              <dd>
                <FormCell
                  forms={item.forms}
                  showRunes={showRunes}
                  pairing={pairing}
                  runeCache={runeCache}
                  entryId={entryId}
                  slotLabel={item.label}
                  onAddForm={handleAddForm}
                />
              </dd>
            </div>
          ))}
        </dl>
      )}

      {view.tables.map(renderTableBlock)}

      {view.mediopassive && (
        <details className="paradigm-mid-details">
          <summary className="paradigm-mid-summary">Mediopassive (-sk) forms</summary>
          <div className="paradigm-mid-body">
            {view.mediopassive.summary.length > 0 && (
              <dl className="paradigm-summary">
                {view.mediopassive.summary.map((item) => (
                  <div key={item.label} className="paradigm-summary-item">
                    <dt>{item.label}</dt>
                    <dd>
                      <FormCell
                        forms={item.forms}
                        showRunes={showRunes}
                        pairing={pairing}
                        runeCache={runeCache}
                        entryId={entryId}
                        slotLabel={`Mediopassive · ${item.label}`}
                        onAddForm={handleAddForm}
                      />
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {view.mediopassive.tables.map(renderTableBlock)}
          </div>
        </details>
      )}

      {view.leftover.length > 0 && (
        <div className="paradigm-block">
          <div className="paradigm-block-head">
            <div className="paradigm-block-meta">
              {view.tables.length > 0 && <h3 className="paradigm-block-title">Other forms</h3>}
              <FormsPill forms={view.leftover.flatMap((row) => row.forms)} />
            </div>
            <CopyButton
              label="Copy table"
              ariaLabel="Copy other forms table"
              text={formatLeftoverAsTsv(view.leftover)}
            />
          </div>
          <div
            className="paradigm-scroll scroll-table-wrap wurda-scroll"
            tabIndex={0}
            role="region"
            aria-label="Other forms table"
          >
            <table className="paradigm-table">
              <thead>
                <tr>
                  <th>Slot</th>
                  <th>Forms</th>
                </tr>
              </thead>
              <tbody>
                {view.leftover.map((row) => (
                  <tr key={row.slot}>
                    <th scope="row">{row.label}</th>
                    <td>
                      <FormCell
                        forms={row.forms}
                        showRunes={showRunes}
                        pairing={pairing}
                        runeCache={runeCache}
                        entryId={entryId}
                        slotLabel={row.slot}
                        onAddForm={handleAddForm}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {listedForms}
      {legend}
    </div>
  );
}
