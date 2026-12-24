import { Link } from "react-router-dom";

import { entryHref, renderLemma } from "../lib/format";
import type { EtymologyResult } from "../wasm/pkg/web/types";
import { LabelPill } from "./LabelPill";
import { LanguageBadge } from "./LanguageBadge";

export function EtymologyTree({
  etym,
  depth,
  onDepthChange,
}: {
  etym: EtymologyResult;
  depth: number;
  onDepthChange: (next: number) => void;
}) {
  return (
    <div className="etym-tree">
      <div className="etym-tree-header">
        <h3 className="section-heading">Etymology tree</h3>
        <label className="depth-control">
          <span>Depth</span>
          <select
            aria-label="Etymology tree depth"
            value={depth}
            onChange={(e) => onDepthChange(Number(e.target.value))}
          >
            {[1, 2, 3, 4].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
      </div>

      {etym.steps.length === 0 ? (
        <p className="entry-muted">No linked parent entries within depth {depth}.</p>
      ) : (
        <ul className="etym-steps">
          {etym.steps.map((step) => (
            <li
              key={`${step.entry.id}-${step.depth}`}
              className="etym-step"
              style={{ paddingLeft: `${Math.max(0, step.depth) * 16}px` }}
            >
              <Link to={entryHref(step.entry.id)} className="lemma">
                {renderLemma(step.entry.lemma, step.entry.label)}
              </Link>{" "}
              <LanguageBadge language={step.entry.language} compact />
              {step.via_relation && <span className="entry-muted"> ({step.via_relation})</span>}
              {step.entry.gloss_preview && (
                <span className="entry-muted"> — {step.entry.gloss_preview}</span>
              )}{" "}
              <LabelPill label={step.entry.label} showInscriptions={false} />
            </li>
          ))}
        </ul>
      )}

      {(etym.truncated || etym.cycle_detected) && (
        <p className="entry-muted">
          {etym.truncated ? "Tree truncated at depth limit. " : ""}
          {etym.cycle_detected ? "Cycle detected and stopped." : ""}
        </p>
      )}
    </div>
  );
}
