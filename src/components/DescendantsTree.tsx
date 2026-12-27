import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { buildCrossLinkMap, resolveDescendantTargetId } from "../lib/entryHelpers";
import { entryHref, normalizeLemmaForDisplay, scriptFontClass } from "../lib/format";
import { flattenDescendants } from "../lib/paradigmGrid";
import type { CrossLinkInfo, DescendantNode } from "../wasm/pkg/web/types";

export function DescendantsTree({
  nodes,
  crossLinks,
}: {
  nodes: DescendantNode[];
  crossLinks?: CrossLinkInfo[];
}) {
  const [expanded, setExpanded] = useState(false);

  const linkMap = useMemo(() => buildCrossLinkMap(crossLinks), [crossLinks]);

  if (nodes.length === 0) {
    return <p className="entry-muted">No descendants recorded.</p>;
  }

  const { items, truncated } = flattenDescendants(
    nodes,
    expanded ? { maxDepth: 12, maxNodes: 400 } : { maxDepth: 2, maxNodes: 40 },
  );

  return (
    <div className="desc-tree-wrap">
      <div
        className="scroll-card-body wurda-scroll"
        tabIndex={0}
        role="region"
        aria-label="Descendants list"
      >
        <ul className="desc-list">
        {items.map(({ node, depth, key }) => {
          const fontCls = scriptFontClass(node.lang);
          const resolvedTargetId = resolveDescendantTargetId(node, linkMap);
          return (
            <li key={key} className="desc-item" style={{ paddingLeft: `${depth * 14}px` }}>
              <span className="desc-lang">{node.lang}</span>{" "}
              {resolvedTargetId ? (
                <Link to={entryHref(resolvedTargetId)} className={fontCls}>
                  {fontCls === "lemma" ? normalizeLemmaForDisplay(node.term) : node.term}
                </Link>
              ) : (
                <span className={fontCls}>
                  {fontCls === "lemma" ? normalizeLemmaForDisplay(node.term) : node.term}
                </span>
              )}
              {fontCls === "gothic" && node.roman && (
                <>
                  {" "}
                  <span className="lemma">{normalizeLemmaForDisplay(node.roman)}</span>
                </>
              )}
              {node.uncertain && <span className="entry-muted"> (?)</span>}
            </li>
          );
        })}
        </ul>
      </div>

      {(truncated || expanded) && (
        <button type="button" className="link-btn" onClick={() => setExpanded((prev) => !prev)}>
          {expanded ? "Show fewer descendants" : "Show full tree"}
        </button>
      )}
      {expanded && truncated && (
        <p className="entry-muted">Display capped at 400 nodes to keep the page responsive.</p>
      )}
    </div>
  );
}
