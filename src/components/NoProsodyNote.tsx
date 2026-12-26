import { useLanguage } from "../context/LanguageContext";
import { languageLabel, type LanguageCode } from "../lib/pairings";

/** Notice shown on Verse and Metre when the chosen language has no prosody support. */
export function NoProsodyNote({ language, what }: { language: LanguageCode | null; what: string }) {
  const { availableLanguages, selectLanguage } = useLanguage();
  if (!language) return null;
  const name = languageLabel(language);
  const prosodyLanguages = availableLanguages.filter((l) => l.settings.hasProsody);

  return (
    <section className="card" role="note" aria-label={`Not available for ${name}`}>
      <p className="entry-muted" style={{ margin: "0 0 12px" }}>
        {what} not available for {name}.
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
        {prosodyLanguages.map((lang) => (
          <button
            key={lang.code}
            type="button"
            className="btn-primary"
            onClick={() => selectLanguage(lang.code)}
          >
            Switch to {lang.label}
          </button>
        ))}
      </div>
    </section>
  );
}
