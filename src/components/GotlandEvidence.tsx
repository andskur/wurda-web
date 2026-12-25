import { Fragment, useState } from "react";
import { Link } from "react-router-dom";

import { formatGlossPair, groupTextForms, type TextFormGroup } from "../lib/textEvidence";
import { entryHref, formatPosLine, formatSlotChips, renderLemma } from "../lib/format";
import { inscriptionHref } from "../lib/inscriptionsFormat";
import type { RegionalEvidence, TextEvidence } from "../wasm/pkg/web/types";
import { LanguageBadge } from "./LanguageBadge";

const PLACES_SHOWN = 8;
const FORMS_SHOWN = 6;

function PlacesList({ places }: { places: string[] }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? places : places.slice(0, PLACES_SHOWN);
  return (
    <>
      {shown.join(", ")}
      {places.length > PLACES_SHOWN && (
        <>
          {" "}
          <button
            type="button"
            className="link-btn gloss-toggle-btn"
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? "Show less" : `and ${places.length - PLACES_SHOWN} more`}
          </button>
        </>
      )}
    </>
  );
}

function FormGroupItem({ group }: { group: TextFormGroup }) {
  return (
    <li className="text-form-item">
      <span className="text-form-word lemma">{group.form}</span>
      <span className="text-form-detail">
        {group.slot && (
          <span className="text-form-slot">{formatSlotChips(group.slot).join(", ")}</span>
        )}
        {group.texts.map((t) => (
          <span key={`${t.id}-${t.note ?? ""}`} className="text-form-places">
            <em>{t.name}</em> <PlacesList places={t.places} />
            {t.note && ` (${t.note})`}
          </span>
        ))}
      </span>
    </li>
  );
}

/** The forms a word has in the medieval texts, with page and line of the edition. */
export function TextFormsList({
  evidence,
  limit,
}: {
  evidence: TextEvidence;
  limit?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const groups = groupTextForms(evidence);
  const canToggle = limit !== undefined && groups.length > limit;
  const shown = canToggle && !expanded ? groups.slice(0, limit) : groups;
  const placesUnder = evidence.places_under ?? [];

  return (
    <>
      {shown.length > 0 && (
        <ul className="text-form-list">
          {shown.map((g) => (
            <FormGroupItem key={`${g.form}\0${g.slot ?? ""}`} group={g} />
          ))}
        </ul>
      )}
      {canToggle && (
        <button
          type="button"
          className="link-btn text-form-toggle"
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? "Show fewer forms" : `Show all ${groups.length} forms`}
        </button>
      )}
      {placesUnder.length > 0 && (
        <p className="entry-muted">
          The edition gives the places under{" "}
          {placesUnder.map((ref, idx) => (
            <Fragment key={ref.entry_id}>
              {idx > 0 && ", "}
              <Link to={entryHref(ref.entry_id)} className="lemma">
                {ref.lemma}
              </Link>
            </Fragment>
          ))}
          .
        </p>
      )}
      {groups.length === 0 && placesUnder.length === 0 && (
        <p className="entry-muted">The edition gives no places for this word.</p>
      )}
      {!evidence.headword_attested && (
        <p className="entry-muted">
          The dictionary form itself does not stand in the texts. The edition gives it as the
          headword.
        </p>
      )}
      {evidence.uncertain && (
        <p className="entry-muted">The edition marks this word as uncertain.</p>
      )}
    </>
  );
}

/** What the line numbers mean, once for all texts that are cited. */
export function TextSourcesNote({ evidence }: { evidence: TextEvidence[] }) {
  const texts = new Map(evidence.flatMap((e) => e.texts).map((t) => [t.id, t]));
  if (texts.size === 0) return null;
  const list = [...texts.values()];
  return (
    <p className="text-sources-note">
      Numbers are page and line in {list[0].source}. {list
        .map((t) => `${t.name}: ${t.description}.`)
        .join(" ")}
    </p>
  );
}

/** The "On Gotland" card on an Old Norse page. */
export function RegionalCard({ regional }: { regional: RegionalEvidence }) {
  return (
    <section className="card regional-card" aria-label={regional.place_label}>
      <div className="regional-head">
        <h2 className="section-heading">{regional.place_label}</h2>
        <LanguageBadge language={regional.language} />
      </div>
      {regional.words.map((word) => (
        <article key={word.entry.id} className="regional-word">
          <div className="regional-word-head">
            <Link to={entryHref(word.entry.id)} className="lemma regional-lemma">
              {renderLemma(word.entry.lemma, word.entry.label)}
            </Link>
            <span className="entry-muted">
              {formatPosLine(word.entry.pos, word.entry.gender, word.entry.class)}
            </span>
          </div>
          {word.senses.map((sense) => {
            const { english, original } = formatGlossPair(sense);
            return (
              <p key={sense.id} className="regional-meaning">
                {english}
                {original && (
                  <span className="gloss-original">
                    {" "}
                    Swedish: <span lang="sv">{original}</span>
                  </span>
                )}
              </p>
            );
          })}
          <TextFormsList evidence={word.evidence} limit={FORMS_SHOWN} />
          {word.reason && <p className="regional-reason">Why linked: {word.reason}</p>}
        </article>
      ))}
      {regional.inscriptions && regional.inscriptions.length > 0 && (
        <p className="regional-inscriptions">
          Carved on Gotland:{" "}
          {regional.inscriptions.map((att, idx) => (
            <Fragment key={`${att.inscription_id}-${att.token_raw}-${idx}`}>
              {idx > 0 && ", "}
              <span className="lemma">{att.token_raw}</span> (
              <Link to={inscriptionHref(att.inscription_id)}>{att.signum}</Link>)
            </Fragment>
          ))}
        </p>
      )}
      <p className="text-sources-note">
        The meanings are of the word on Gotland, translated by Wurda from the edition&rsquo;s
        Swedish.
      </p>
      <TextSourcesNote evidence={regional.words.map((w) => w.evidence)} />
    </section>
  );
}
