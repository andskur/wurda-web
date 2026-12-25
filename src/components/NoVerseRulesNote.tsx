import { useLanguage } from "../context/LanguageContext";
import { LANGUAGES, joinNames, languageInfo } from "../lib/languages";

/** Says that the verse tools do not cover the chosen dictionary. */
export function NoVerseRulesNote() {
  const { languageChoice } = useLanguage();
  const info = languageInfo(languageChoice);
  if (!info || info.hasVerseRules) return null;
  const covered = joinNames(LANGUAGES.filter((l) => l.hasVerseRules).map((l) => l.label));
  return (
    <div className="card" role="note" aria-label={`Not for ${info.label}`}>
      <p style={{ margin: 0 }}>
        Wurda has no verse rules for {info.label} yet. This page works for {covered}.
      </p>
    </div>
  );
}
