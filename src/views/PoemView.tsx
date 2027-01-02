import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";

import { ErrorBanner } from "../components/ErrorBanner";
import { AboutSkeleton } from "../components/PageSkeleton";
import { useWurda } from "../context/WurdaContext";
import { scriptClassForScript, scriptLangForScript } from "../lib/pairings";
import { formatVerseText, runeHref } from "../lib/runeRoutes";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/rune.css";
import "../styles/poem.css";
import type { LorePoem } from "../wasm/pkg/web/types";

function formatCreditName(credit: string): string {
  const cut = credit.indexOf(" (");
  return cut >= 0 ? credit.slice(0, cut) : credit;
}

export function PoemView() {
  const { poemId = "" } = useParams();
  const location = useLocation();
  const { status, client, runeLoreState, ensureRuneLore } = useWurda();
  const [loaded, setLoaded] = useState<{
    key: string;
    poem: LorePoem | null;
    error: { code: string; message: string } | null;
  } | null>(null);

  const current = loaded?.key === poemId ? loaded : null;
  const poem = current?.poem ?? null;
  const hashId = location.hash ? decodeURIComponent(location.hash.slice(1)) : "";

  usePageTitle(formatPageTitle(poem ? poem.name : poemId || "Rune poem"));

  useEffect(() => {
    if (status !== "ready" || !client) return;
    if (runeLoreState.status === "idle") {
      void ensureRuneLore();
    }
  }, [status, client, runeLoreState.status, ensureRuneLore]);

  useEffect(() => {
    if (status !== "ready" || !client || !poemId || runeLoreState.status !== "ready") return;
    let active = true;
    void client
      .poem({ id: poemId })
      .then((env) => {
        if (!active) return;
        if (env.ok && env.result.poem) {
          setLoaded({ key: poemId, poem: env.result.poem, error: null });
        } else if (env.ok) {
          setLoaded({
            key: poemId,
            poem: null,
            error: { code: "not_found", message: `Unknown poem: ${poemId}` },
          });
        } else {
          setLoaded({ key: poemId, poem: null, error: env.error });
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoaded({
          key: poemId,
          poem: null,
          error: {
            code: "worker_error",
            message: err instanceof Error ? err.message : String(err),
          },
        });
      });
    return () => {
      active = false;
    };
  }, [status, client, poemId, runeLoreState.status]);

  useEffect(() => {
    if (!poem || !hashId) return;
    const el = document.getElementById(hashId);
    if (el) {
      el.scrollIntoView({ behavior: "auto", block: "start" });
    }
  }, [poem, hashId]);

  const activeError =
    runeLoreState.status === "error"
      ? {
          code: runeLoreState.errorCode ?? "load_failed",
          message: runeLoreState.error ?? "Failed to load rune poem.",
        }
      : current?.error ?? null;

  return (
    <div className="poem-page">
      <div className="rune-nav-row">
        <Link to="/poem">← All rune poems</Link>
        <Link to="/runes/alphabets">Runic alphabets</Link>
      </div>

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
      {!poem && !activeError && <AboutSkeleton label="Loading poem…" />}

      {poem && (
        <>
          <header className="card">
            <h1 className="page-title" style={{ marginTop: 0 }}>
              {poem.name}
            </h1>
            <dl className="poem-meta-dl">
              {poem.native_name && (
                <>
                  <dt>Title</dt>
                  <dd>{poem.native_name}</dd>
                </>
              )}
              <dt>Language</dt>
              <dd>{poem.language}</dd>
              <dt>Date</dt>
              <dd>{poem.date}</dd>
              {poem.place && (
                <>
                  <dt>Place</dt>
                  <dd>{poem.place}</dd>
                </>
              )}
              <dt>Stanzas</dt>
              <dd>{poem.stanzas.length}</dd>
            </dl>
            {poem.notes && <p className="poem-list-meta" style={{ marginTop: 12 }}>{poem.notes}</p>}
          </header>

          <div className="poem-stanzas">
            {poem.stanzas.map((stanza) => {
              const tr = stanza.translations.en;
              const isHighlighted = hashId === stanza.id;
              return (
                <article
                  key={stanza.id}
                  id={stanza.id}
                  className={
                    isHighlighted
                      ? "card poem-stanza-card poem-stanza-card-highlight"
                      : "card poem-stanza-card"
                  }
                >
                  <div className="poem-stanza-layout">
                    <div className="poem-stanza-runes">
                      {stanza.runes.map((r, ridx) => {
                        const glyph = r.rune_in_source ?? "";
                        if (!glyph) return null;
                        if (r.letter_id) {
                          return (
                            <Link
                              key={`${r.letter_id}-${ridx}`}
                              to={runeHref(poem.script_id, r.letter_id)}
                              className={`poem-rune-link ${scriptClassForScript(poem.script_id)}`.trim()}
                              lang={scriptLangForScript(poem.script_id)}
                              title={r.rune_name_in_source ?? r.letter_id}
                              aria-label={r.rune_name_in_source ?? r.letter_id}
                            >
                              {glyph}
                            </Link>
                          );
                        }
                        return (
                          <span
                            key={`unmapped-${ridx}`}
                            className={`poem-rune-link ${scriptClassForScript(poem.script_id)}`.trim()}
                            title={r.rune_name_in_source ?? glyph}
                          >
                            {glyph}
                          </span>
                        );
                      })}
                    </div>
                    <div className="poem-stanza-body">
                      <div className="poem-stanza-heading">
                        <span>Stanza {stanza.order}</span>
                        {stanza.edition_label && <span>· {stanza.edition_label}</span>}
                      </div>
                      <p className="poem-stanza-verse">{formatVerseText(stanza.edition_text)}</p>
                      {tr?.text ? (
                        <p className="poem-stanza-trans">{tr.text}</p>
                      ) : (
                        tr?.note && <p className="poem-stanza-credit">{tr.note}</p>
                      )}
                      {tr?.credit && (
                        <p className="poem-stanza-credit">
                          <span>© {formatCreditName(tr.credit)}, used with permission</span>
                          {tr.source_url && (
                            <a href={tr.source_url} target="_blank" rel="noreferrer">
                              Source
                            </a>
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
