import { useState } from "react";

import { useWurda } from "../context/WurdaContext";
import { displayLemma, formatSlotChips } from "../lib/format";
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
        const text = displayLemma(f.form, f.label);
        return (
          <button
            key={key}
            type="button"
            className={active ? "form-btn active" : "form-btn"}
            onClick={() => onSelect(f, key)}
            onMouseEnter={() => {
              if (!active) onSelect(f, key);
            }}
            title={`${text} · ${f.label.kind}${f.origin ? ` · ${f.origin}` : ""}`}
            aria-expanded={active}
          >
            <span className="lemma">{text}</span>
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

  if (view.kind === "grid") {
    return (
      <div className="paradigm-scroll">
        <table className="paradigm-table">
          <thead>
            <tr>
              <th>Case</th>
              {view.numbers.map((num) => (
                <th key={num}>{num}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.cases.map((c) => (
              <tr key={c}>
                <th scope="row">{c}</th>
                {view.numbers.map((num) => {
                  const cellKey = `${c}|${num}`;
                  const forms = view.cells[c]?.[num] ?? [];
                  return (
                    <td key={cellKey}>
                      <FormCell
                        forms={forms}
                        pairing={pairing}
                        selectedKey={selected?.cellKey === cellKey ? selected.formKey : null}
                        runeText={selected?.cellKey === cellKey ? runeCache[selected.form] : undefined}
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
    );
  }

  return (
    <div className="paradigm-scroll">
      <table className="paradigm-table">
        <thead>
          <tr>
            <th>Slot</th>
            <th>Forms</th>
          </tr>
        </thead>
        <tbody>
          {view.rows.map((row) => (
            <tr key={row.slot}>
              <th scope="row" title={row.slot}>
                {formatSlotChips(row.slot).join(" · ") || row.slot}
              </th>
              <td>
                <FormCell
                  forms={row.forms}
                  pairing={pairing}
                  selectedKey={selected?.cellKey === row.slot ? selected.formKey : null}
                  runeText={selected?.cellKey === row.slot ? runeCache[selected.form] : undefined}
                  runeLoading={selected?.cellKey === row.slot && loadingForm === selected.form}
                  onSelect={(f, fk) => handleSelect(row.slot, f, fk)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
