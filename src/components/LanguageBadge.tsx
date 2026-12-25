import { languageLabel, languageSettings, languageShortLabel } from "../lib/pairings";

export function LanguageBadge({
  language,
  compact = false,
}: {
  language: string | null | undefined;
  compact?: boolean;
}) {
  if (!language) return null;
  const cls = ["lang-badge", languageSettings(language)?.badgeClass].filter(Boolean).join(" ");
  const text = compact ? languageShortLabel(language) : languageLabel(language);
  const full = languageLabel(language);
  return (
    <span className={cls} title={full} aria-label={full}>
      {compact ? text : full}
    </span>
  );
}
