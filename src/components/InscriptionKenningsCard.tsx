import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { useWurda } from "../context/WurdaContext";
import { scriptClassForScript, scriptLangForScript } from "../lib/pairings";
import { primaryRuneName, runeHref } from "../lib/runeRoutes";
import "../styles/rune.css";
import type { LoreKenning, ScriptLetter } from "../wasm/pkg/web/types";

export interface InscriptionKenningsCardProps {
  inscriptionId: string;
}

export function InscriptionKenningsCard({ inscriptionId }: InscriptionKenningsCardProps) {
  const { status, client, meta, runeLoreState, ensureRuneLore } = useWurda();
  const [items, setItems] = useState<LoreKenning[] | null>(null);

  useEffect(() => {
    if (status !== "ready" || !client) return;
    if (runeLoreState.status === "idle") {
      void ensureRuneLore();
    }
  }, [status, client, runeLoreState.status, ensureRuneLore]);

  useEffect(() => {
    if (status !== "ready" || !client || runeLoreState.status !== "ready" || !meta) return;
    let active = true;
    const medScript = meta.scripts.find((s) => s.id === "medieval-runes");
    const letters = medScript?.letters ?? [];
    Promise.all(
      letters.map((l) =>
        client.kennings({ query: l.id, script: "medieval-runes", all: true }).catch(() => null),
      ),
    )
      .then((results) => {
        if (!active) return;
        const seen = new Set<string>();
        const matches: LoreKenning[] = [];
        for (const env of results) {
          if (!env || !env.ok) continue;
          for (const k of env.result.items) {
            if (
              k.inscription_id?.toLowerCase() === inscriptionId.toLowerCase() &&
              !seen.has(k.id)
            ) {
              seen.add(k.id);
              matches.push(k);
            }
          }
        }
        matches.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
        setItems(matches);
      })
      .catch(() => {
        if (active) setItems([]);
      });
    return () => {
      active = false;
    };
  }, [status, client, meta, inscriptionId, runeLoreState.status]);

  if (!items || items.length === 0) return null;

  const lettersById = new Map<string, { scriptId: string; letter: ScriptLetter }>();
  for (const s of meta?.scripts ?? []) {
    for (const l of s.letters) {
      lettersById.set(l.id, { scriptId: s.id, letter: l });
    }
  }

  return (
    <section className="card" aria-label="Kennings">
      <h2 className="section-heading">Kennings</h2>
      <ul className="rune-list">
        {items.map((k) => {
          const letterInfo = k.letter_id ? lettersById.get(k.letter_id) : undefined;
          const runeChar = letterInfo?.letter.char ?? "";
          const runeName = letterInfo ? primaryRuneName(letterInfo.letter) : (k.letter_id ?? "");
          const href =
            letterInfo && k.letter_id ? runeHref(letterInfo.scriptId, k.letter_id) : null;
          const meaning = k.translations.en?.literal ?? null;

          return (
            <li key={k.id} className="rune-list-item">
              <div className="rune-kenning-row">
                <div className="rune-kenning-main">
                  <span className="rune-kenning-phrase">{k.normalised}</span>
                  {meaning && <span className="rune-kenning-meaning">{meaning}</span>}
                </div>
                {href && (
                  <div className="rune-kenning-sources">
                    <Link to={href}>
                      {runeChar && (
                        <span
                          className={scriptClassForScript(letterInfo!.scriptId)}
                          lang={scriptLangForScript(letterInfo!.scriptId)}
                        >
                          {runeChar}{" "}
                        </span>
                      )}
                      {runeName}
                    </Link>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
