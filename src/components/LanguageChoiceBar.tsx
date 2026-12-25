import { useLanguage } from "../context/LanguageContext";
import { LANGUAGES, formatBytesMb, languageLabel } from "../lib/pairings";

export function LanguageChoiceBar() {
  const { languageChoice, setLanguageChoice, languagePacks } = useLanguage();

  const downloads = Object.values(languagePacks).filter(
    (pack) =>
      pack.available && !pack.loaded && pack.sizeBytes !== null && pack.state.status !== "loading",
  );

  return (
    <div className="language-bar" role="region" aria-label="Dictionary">
      <span className="language-bar-label" id="lang-choice-label">
        Dictionary
      </span>
      <div className="language-segmented" role="radiogroup" aria-labelledby="lang-choice-label">
        {LANGUAGES.map(({ code, label, shortLabel }) => {
          const active = languageChoice === code;
          return (
            <button
              key={code}
              type="button"
              role="radio"
              aria-checked={active}
              className={active ? "lang-choice-btn active" : "lang-choice-btn"}
              onClick={() => setLanguageChoice(code)}
            >
              <span className="lang-choice-full">{label}</span>
              <span className="lang-choice-short">{shortLabel}</span>
            </button>
          );
        })}
      </div>
      {downloads.length > 0 && (
        <span className="language-bar-hint">
          {downloads.length === 1 ? "Downloads once: " : "Each downloads once: "}
          {downloads
            .map((pack) => `${languageLabel(pack.language)} ${formatBytesMb(pack.sizeBytes ?? 0)}`)
            .join(", ")}
        </span>
      )}
    </div>
  );
}
