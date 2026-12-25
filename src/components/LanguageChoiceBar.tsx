import { useLanguage } from "../context/LanguageContext";
import { LANGUAGES, formatBytesMb, isOptionalLanguage, languageLabel } from "../lib/pairings";

export function LanguageChoiceBar() {
  const { languageChoice, setLanguageChoice, packs } = useLanguage();

  const chosen = isOptionalLanguage(languageChoice) ? packs[languageChoice] : null;
  const pending = (chosen ? [chosen] : Object.values(packs)).filter(
    (p) => !p.loaded && p.available && p.sizeBytes && p.state.status !== "loading",
  );
  const hint = pending
    .map((p) => `${languageLabel(p.language)} ${formatBytesMb(p.sizeBytes ?? 0)}`)
    .join(", ");

  return (
    <div className="language-bar" role="region" aria-label="Dictionary">
      <span className="language-bar-label" id="lang-choice-label">
        Dictionary
      </span>
      <div className="language-segmented" role="radiogroup" aria-labelledby="lang-choice-label">
        {LANGUAGES.map((choice) => {
          const active = languageChoice === choice.code;
          return (
            <button
              key={choice.code}
              type="button"
              role="radio"
              aria-checked={active}
              className={active ? "lang-choice-btn active" : "lang-choice-btn"}
              onClick={() => setLanguageChoice(choice.code)}
            >
              <span className="lang-choice-full">{choice.label}</span>
              <span className="lang-choice-short">{choice.shortLabel}</span>
            </button>
          );
        })}
      </div>
      {hint && <span className="language-bar-hint">Downloads once: {hint}</span>}
    </div>
  );
}
