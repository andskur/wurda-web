import { useState } from "react";

import { useWurda } from "../context/WurdaContext";
import { buildParadigmView } from "../lib/paradigmGrid";
import { buildWriteRequest } from "../lib/requests";
import type { ParadigmForm, ParadigmRow } from "../wasm/pkg/web/types";
import { LabelPill } from "./LabelPill";

function FormCell({
  forms,
  pairing,
  onSelect,
  selectedKey,
  runeText,
  runeLoading,
}: {
  forms: ParadigmForm[];
  pairing?: string;
  onSelect: (form: ParadigmForm, key: string) => void;
  selectedKey: string | null;
  runeText?: string;
  runeLoading: boolean;
}) {
  if (forms.length === 0) return <span className="muted-dash">–</span>;

  return (
    <div className="form-cell-stack">
      {forms.map((f, idx) => {
        const key = `${f.form}\0${idx}`;
        const active = selectedKey === key;
        const suffix = idx < forms.length - 1 ? "," : "";
        return (
          <button
            key={key}
            type="button"
            className={active ? "form-btn active" : "form-btn"}
            onClick={() => onSelect(f, key)}
            onMouseEnter={() => {
              if (!active) onSelect(f, key);
            }}
            title={`${f.form} · ${f.label.kind}${f.origin ? ` · ${f.origin}` : ""}`}
            aria-expanded={active}
          >
            <span className="lemma">
              {f.form}
              {suffix}
            </span>
            {active && (
              <span className="form-popover">
                <LabelPill label={f.label} />
                <span className="form-origin">Origin: {f.origin}</span>
                {pairing && (
                  <span className="form-runes runes">
                    {runeLoading ? "…" : runeText ?? ""}
                  </span>
                )}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function ParadigmTable({ rows }: { rows: ParadigmRow[] }) {
  const { client, meta } = useWurda();
  const pairing = meta?.pairings[0]?.id;
  const [selected, setSelected] = useState<{ cellKey: string; formKey: string; form: string } | null>(
    null,
  );
  const [runeCache, setRuneCache] = useState<Record<string, string>>({});
  const [loadingForm, setLoadingForm] = useState<string | null>(null);

  if (rows.length === 0) {
    return <p className="entry-muted">No stored paradigm forms for this entry.</p>;
  }

  function handleSelect(cellKey: string, form: ParadigmForm, formKey: string) {
    setSelected({ cellKey, formKey, form: form.form });
    if (!client || !pairing || form.form in runeCache) return;
    setLoadingForm(form.form);
    void client
      .write(buildWriteRequest({ textOrId: form.form, pairing, trace: false, maxAlternatives: 0 }))
      .then((env) => {
        if (env.ok) {
          setRuneCache((prev) => ({ ...prev, [form.form]: env.result.text }));
        }
      })
      .finally(() => {
        setLoadingForm((prev) => (prev === form.form ? null : prev));
      });
  }

  const view = buildParadigmView(rows);

  return (
    <div className="paradigm-views">
      {view.summary.length > 0 && (
        <dl className="paradigm-summary">
          {view.summary.map((item) => (
            <div key={item.label} className="paradigm-summary-item">
              <dt>{item.label}</dt>
              <dd className="lemma">{item.forms.map((f) => f.form).join(", ")}</dd>
            </div>
          ))}
        </dl>
      )}

      {view.tables.map((block) => (
        <div key={block.id} className="paradigm-block">
          {block.title && <h3 className="paradigm-block-title">{block.title}</h3>}
          <div className="paradigm-scroll">
            <table className="paradigm-table">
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
                    {row.cells.map((forms, colIdx) => {
                      const col = block.columns[colIdx];
                      const cellKey = `${block.id}|${row.label}|${col}`;
                      return (
                        <td key={cellKey}>
                          <FormCell
                            forms={forms}
                            pairing={pairing}
                            selectedKey={selected?.cellKey === cellKey ? selected.formKey : null}
                            runeText={
                              selected?.cellKey === cellKey ? runeCache[selected.form] : undefined
                            }
                            runeLoading={
                              selected?.cellKey === cellKey && loadingForm === selected.form
                            }
                            onSelect={(f, fk) => handleSelect(cellKey, f, fk)}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {view.leftover.length > 0 && (
        <div className="paradigm-block">
          {view.tables.length > 0 && <h3 className="paradigm-block-title">Other forms</h3>}
          <div className="paradigm-scroll">
            <table className="paradigm-table">
              <thead>
                <tr>
                  <th>Slot</th>
                  <th>Forms</th>
                </tr>
              </thead>
              <tbody>
                {view.leftover.map((row) => {
                  const cellKey = `leftover|${row.slot}`;
                  return (
                    <tr key={row.slot}>
                      <th scope="row">{row.label}</th>
                      <td>
                        <FormCell
                          forms={row.forms}
                          pairing={pairing}
                          selectedKey={selected?.cellKey === cellKey ? selected.formKey : null}
                          runeText={
                            selected?.cellKey === cellKey ? runeCache[selected.form] : undefined
                          }
                          runeLoading={
                            selected?.cellKey === cellKey && loadingForm === selected.form
                          }
                          onSelect={(f, fk) => handleSelect(cellKey, f, fk)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
