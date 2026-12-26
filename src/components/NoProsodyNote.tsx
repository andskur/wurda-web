import { languageLabel, type LanguageCode } from "../lib/pairings";

/** Says why a verse page answers in Proto-Germanic when another dictionary is chosen. */
export function NoProsodyNote({ language, what }: { language: LanguageCode | null; what: string }) {
  if (!language) return null;
  const name = languageLabel(language);
  return (
    <div className="card" role="note" aria-label={`Not available for ${name}`}>
      <p className="entry-muted" style={{ margin: 0 }}>
        {what} not available for {name}. This page uses Proto-Germanic instead.
      </p>
    </div>
  );
}
