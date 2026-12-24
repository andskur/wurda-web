import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { useDraft } from "../context/DraftContext";
import { useWurda } from "../context/WurdaContext";
import {
  countRunesWithoutSeparators,
  draftItemText,
  draftSeparatorChar,
} from "../lib/draft";
import { isStavelessPairing, PGMC_PAIRING } from "../lib/pairings";
import { buildWriteRequest } from "../lib/requests";
import "../styles/draft.css";

export function DraftBar() {
  const { pathname } = useLocation();
  const { activeDraft } = useDraft();
  const { status, client } = useWurda();
  const pairing = activeDraft.pairing ?? PGMC_PAIRING;
  const staveless = isStavelessPairing(pairing);

  const isVisible = pathname !== "/draft" && activeDraft.items.length > 0;
  const cacheKey = useMemo(
    () => `${activeDraft.separator}\0${activeDraft.items.map(draftItemText).join("\0")}`,
    [activeDraft.separator, activeDraft.items],
  );
  const [rendered, setRendered] = useState<{ key: string; runes: string; count: number } | null>(
    null,
  );

  useEffect(() => {
    if (!isVisible || status !== "ready" || !client) return;
    let active = true;
    const sepChar = draftSeparatorChar(activeDraft.separator);

    Promise.all(
      activeDraft.items.map(async (item) => {
        try {
          const env = await client.write(
            buildWriteRequest({
              textOrId: draftItemText(item),
              pairing,
              separator: "none",
              trace: false,
              maxAlternatives: 0,
            }),
          );
          return env.ok ? env.result.text : "";
        } catch {
          return "";
        }
      }),
    ).then((parts) => {
      if (!active) return;
      const joined = parts.filter(Boolean).join(sepChar);
      const count = countRunesWithoutSeparators(parts.join(""));
      setRendered({ key: cacheKey, runes: joined, count });
    });

    return () => {
      active = false;
    };
  }, [isVisible, status, client, pairing, activeDraft.items, activeDraft.separator, cacheKey]);

  if (!isVisible) return null;

  const current = rendered && rendered.key === cacheKey ? rendered : null;
  const displayRunes = current?.runes || activeDraft.items.map(draftItemText).join(" ");

  return (
    <aside className="draft-bar" aria-label="Current draft inscription">
      <div className="draft-bar-inner">
        <div className="draft-bar-content">
          <span className={staveless ? "draft-bar-runes runes runes-staveless" : "draft-bar-runes runes"}>
            {displayRunes}
          </span>
          <span className="pill pill-reconstructed">reconstructed</span>
          <span className="draft-bar-meta">
            {current
              ? `${current.count} ${current.count === 1 ? "rune" : "runes"}`
              : `${activeDraft.items.length} ${activeDraft.items.length === 1 ? "word" : "words"}`}
          </span>
        </div>
        <Link to="/draft" className="draft-bar-link">
          Open draft
        </Link>
      </div>
    </aside>
  );
}
