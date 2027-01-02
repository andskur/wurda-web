import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { ErrorBanner } from "../components/ErrorBanner";
import { AboutSkeleton } from "../components/PageSkeleton";
import { useWurda } from "../context/WurdaContext";
import { poemHref } from "../lib/runeRoutes";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/rune.css";
import "../styles/poem.css";
import type { LorePoemSummary } from "../wasm/pkg/web/types";

export function PoemsView() {
  usePageTitle(formatPageTitle("Rune poems"));
  const { status, client, runeLoreState, ensureRuneLore } = useWurda();
  const [poems, setPoems] = useState<LorePoemSummary[] | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);

  useEffect(() => {
    if (status !== "ready" || !client) return;
    if (runeLoreState.status === "idle") {
      void ensureRuneLore();
    }
  }, [status, client, runeLoreState.status, ensureRuneLore]);

  useEffect(() => {
    if (status !== "ready" || !client || runeLoreState.status !== "ready") return;
    let active = true;
    void client
      .poem({})
      .then((env) => {
        if (!active) return;
        if (env.ok) {
          setPoems(env.result.poems);
          setError(null);
        } else {
          setError(env.error);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError({
          code: "worker_error",
          message: err instanceof Error ? err.message : String(err),
        });
      });
    return () => {
      active = false;
    };
  }, [status, client, runeLoreState.status]);

  const activeError =
    runeLoreState.status === "error"
      ? {
          code: runeLoreState.errorCode ?? "load_failed",
          message: runeLoreState.error ?? "Failed to load rune poems.",
        }
      : error;

  return (
    <div className="poem-page">
      <div className="rune-nav-row">
        <Link to="/runes/alphabets">← Back to alphabets</Link>
      </div>
      <h1 className="page-title">Rune poems</h1>
      {activeError && (
        <ErrorBanner
          code={activeError.code}
          message={activeError.message}
          onRetry={
            runeLoreState.status === "error"
              ? () => {
                  void ensureRuneLore({ forceReload: true });
                }
              : undefined
          }
        />
      )}
      {!poems && !activeError && <AboutSkeleton label="Loading rune poems…" />}
      {poems && (
        <section className="card" aria-label="All rune poems">
          <ul className="poem-list">
            {poems.map((p) => (
              <li key={p.id} className="poem-list-item">
                <Link to={poemHref(p.id)} className="poem-list-link">
                  <div>
                    <div className="poem-list-title">{p.name}</div>
                    <div className="poem-list-meta">
                      {[p.native_name, p.language, p.date, `${p.stanza_count} stanzas`]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
