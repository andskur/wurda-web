import {
  PRINTED_DICTIONARIES,
  buildCrossLinkMap,
  isSenseFromWork,
  printedDictionaryOf,
  resolveDescendantTargetId,
} from "../../src/lib/entryHelpers";
import {
  entryHref,
  formatPosLabel,
  formatPosLine,
  normalizeLemmaForDisplay,
  renderLemma,
  scriptFontClass,
} from "../../src/lib/format";
import {
  formatCompactAttestationPlace,
  formatCoordinates,
  formatDatingEn,
  formatDatingWithYears,
  formatDetailFindPlace,
  formatLinkBasis,
  formatMaterialEn,
  formatNoRunesReason,
  formatObjectTypeEn,
  formatReadingLabel,
  inscriptionHref,
  isContinentalRecord,
} from "../../src/lib/inscriptionsFormat";
import {
  GOTHIC_RUNES_NOTE,
  GOTHIC_RUNES_PAIRING,
  OLD_FRISIAN_RUNES_NOTE,
  formatDictionarySource,
  isGothicPairing,
  isStavelessPairing,
  languageForEntryId,
  languageLabel,
  languageSettings,
  languageShortLabel,
  scriptClassForPairing,
  scriptLangForPairing,
} from "../../src/lib/pairings";
import { flattenDescendants } from "../../src/lib/paradigmGrid";
import { formatGlossPair, groupTextForms } from "../../src/lib/textEvidence";
import { formatPlaces } from "../../src/lib/verses";
import type {
  EntryDetail,
  InscriptionResult,
  InscriptionSourceInfo,
  Label,
  PackSourceSummary,
  PackSummary,
  RegionalEvidence,
  SourceInfo,
  TextEvidence,
} from "../../src/wasm/pkg/web/types";
import { escapeAttr, escapeHtml, escapeHtmlWithBreaks } from "./meta";

const MAX_STATIC_DESCENDANTS = 12;

export interface WordRenderContext {
  validEntryIds: ReadonlySet<string>;
  validInscriptionIds: ReadonlySet<string>;
  packByLang: ReadonlyMap<string, PackSummary>;
  inscriptionSourceByCorpus: ReadonlyMap<string, InscriptionSourceInfo>;
}

export interface InscriptionRenderContext {
  validEntryIds: ReadonlySet<string>;
  validInscriptionIds: ReadonlySet<string>;
  entryLabels: Readonly<Record<string, string>>;
}

function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("https://") || url.startsWith("http://")) return url;
  return null;
}

function renderShell(
  activeArea: "dictionary" | "inscriptions",
  kind: "entry" | "inscription",
  id: string,
  innerHtml: string,
  footerCreditHtml: string,
): string {
  const dictCls = activeArea === "dictionary" ? "area-pill active" : "area-pill";
  const insCls = activeArea === "inscriptions" ? "area-pill active" : "area-pill";
  return `<div class="app-shell"><header class="site-header"><div class="header-row-1"><div class="header-inner header-row-1-inner"><a href="/" class="brand"><span class="brand-name">Wurda</span></a><nav class="area-pills" aria-label="Primary"><a href="/" class="${dictCls}">Dictionary</a><a href="/inscriptions/" class="${insCls}">Inscriptions</a><a href="/runes/" class="area-pill">Runes</a></nav></div></div></header><main id="main-content" class="main-container"><div id="wurda-prerender" data-static-kind="${kind}" data-static-id="${escapeAttr(id)}">${innerHtml}</div></main><footer class="site-footer"><div class="footer-inner"><div class="footer-attr">${footerCreditHtml} · <a href="/licences/" class="footer-link">Licences</a></div></div></footer></div>`;
}

function renderLabelPillHtml(label: Label, showDictionarySources = true): string {
  const cls =
    label.kind === "attested"
      ? "pill pill-attested"
      : label.kind === "reconstructed"
        ? "pill pill-reconstructed"
        : "pill pill-mixed";
  const dictSources =
    showDictionarySources && label.dictionary_sources && label.dictionary_sources.length > 0
      ? `<span class="pill-inscriptions">${escapeHtml(label.dictionary_sources.map(formatDictionarySource).join(", "))}</span>`
      : "";
  return `<span class="${cls}">${escapeHtml(label.kind)}</span>${dictSources}`;
}

function renderLanguageBadgeHtml(language: string): string {
  const settings = languageSettings(language);
  const cls = settings ? `lang-badge ${settings.badgeClass}` : "lang-badge";
  return `<span class="${cls}">${escapeHtml(languageShortLabel(language))}</span>`;
}

function sourceRefLabel(source: SourceInfo): string {
  const rawLabel =
    source.page ?? source.work ?? source.citation ?? source.inscription ?? source.kind;
  const hasPages = source.work === "pipping-1905" || source.work === "richthofen-1840";
  const locator = hasPages && source.locator ? `, ${source.locator}` : "";
  return `${formatDictionarySource(rawLabel)}${locator}`;
}

function renderSourceRefHtml(source: SourceInfo): string {
  const label = sourceRefLabel(source);
  const url = safeExternalUrl(source.url);
  if (url) {
    return `<a href="${escapeAttr(url)}" rel="noreferrer">${escapeHtml(label)}</a>`;
  }
  return escapeHtml(label);
}

function isRundataSource(src: InscriptionSourceInfo): boolean {
  const db = src.database.toLowerCase();
  const url = src.url.toLowerCase();
  return db.includes("rundata") || db.includes("scandinavian runic") || url.includes("uu.se");
}

function isRunesDbSource(src: InscriptionSourceInfo): boolean {
  const db = src.database.toLowerCase();
  const url = src.url.toLowerCase();
  return (
    db.includes("runesdb") ||
    url.includes("runesdb.de") ||
    url.includes("zenodo.org/records/17531311")
  );
}

function compactInscriptionSourceText(src: InscriptionSourceInfo): string {
  if (isRundataSource(src)) {
    const licence = src.licence
      ? src.licence.includes("ODbL")
        ? "ODbL"
        : src.licence
      : "ODbL";
    return `Scandinavian Runic-text Database, Uppsala University (${licence})`;
  }
  if (isRunesDbSource(src)) {
    const licence = src.licence || "CC BY-SA 4.0";
    return `RunesDB.de, RuneS (${licence})`;
  }
  const label = src.attribution || `${src.database}${src.version ? ` (${src.version})` : ""}`;
  const licence = src.licence ? ` (${src.licence})` : "";
  return `${label}${licence}`;
}

function compactPackSourceText(src: PackSourceSummary): string {
  const idOrName = `${src.id} ${src.name}`.toLowerCase();
  if (idOrName.includes("wiktionary")) {
    return `Wiktionary contributors (${src.licence || "CC BY-SA 4.0"})`;
  }
  if (idOrName.includes("zoega") || idOrName.includes("zoëga")) {
    return `Zoëga 1910 (${src.licence || "public domain"})`;
  }
  if (idOrName.includes("clark-hall") || idOrName.includes("clark hall")) {
    return `Clark Hall 1916 (${src.licence || "public domain"})`;
  }
  if (idOrName.includes("richthofen")) {
    return `Richthofen 1840 (${src.licence || "public domain"})`;
  }
  if (idOrName.includes("pipping")) {
    return `Pipping 1905–1907 (${src.licence || "public domain"})`;
  }
  const name = src.name || src.id;
  return src.licence ? `${name} (${src.licence})` : name;
}

function packSourceLicence(
  packInfo: PackSummary | undefined,
  matcher: string,
  fallback: string,
): string {
  const needle = matcher.toLowerCase();
  const hit = packInfo?.sources.find((s) => `${s.id} ${s.name}`.toLowerCase().includes(needle));
  return hit?.licence || fallback;
}

function buildEntryFooterCredits(
  entry: EntryDetail,
  packInfo: PackSummary | undefined,
  linkedInscriptionSources: readonly InscriptionSourceInfo[],
): string {
  const credits: string[] = [];
  const seen = new Set<string>();
  const add = (text: string) => {
    if (!text || seen.has(text)) return;
    seen.add(text);
    credits.push(text);
  };

  // Detect which sources are actually referenced by this entry's senses/sources.
  const usedWorks = new Set<string>();
  let usedWiktionary = false;
  for (const s of entry.sources) {
    if (s.kind === "wiktionary") usedWiktionary = true;
    if (s.work) usedWorks.add(s.work);
  }
  for (const sense of entry.senses) {
    for (const tag of sense.tags) usedWorks.add(tag);
    for (const g of sense.glosses) {
      if (g.source.kind === "wiktionary") usedWiktionary = true;
      if (g.source.work) usedWorks.add(g.source.work);
    }
  }

  if (usedWiktionary) {
    add(`Wiktionary contributors (${packSourceLicence(packInfo, "wiktionary", "CC BY-SA 4.0")})`);
  }
  if (usedWorks.has("zoega-1910")) {
    add(`Zoëga 1910 (${packSourceLicence(packInfo, "zoega", "public domain")})`);
  }
  if (usedWorks.has("clark-hall-1916")) {
    add(`Clark Hall 1916 (${packSourceLicence(packInfo, "clark-hall", "public domain")})`);
  }
  if (usedWorks.has("richthofen-1840")) {
    add(`Richthofen 1840 (${packSourceLicence(packInfo, "richthofen", "public domain")})`);
  }
  if (usedWorks.has("pipping-1905")) {
    add(`Pipping 1905–1907 (${packSourceLicence(packInfo, "pipping", "public domain")})`);
  }

  if (credits.length === 0 && packInfo) {
    if (packInfo.sources.length > 0) {
      for (const src of packInfo.sources) add(compactPackSourceText(src));
    } else if (packInfo.attribution) {
      add(packInfo.attribution);
    }
  }
  for (const src of linkedInscriptionSources) {
    add(compactInscriptionSourceText(src));
  }
  if (credits.length === 0) {
    add(
      `Wiktionary contributors (${packSourceLicence(packInfo, "wiktionary", "CC BY-SA 4.0")}) · ${languageLabel(entry.language)}`,
    );
  }
  return credits.map(escapeHtml).join(" · ");
}

function renderInscriptionAttributionHtml(
  sources: ReadonlyArray<InscriptionSourceInfo | null | undefined>,
): string {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const src of sources) {
    if (!src) continue;
    const text = compactInscriptionSourceText(src);
    if (seen.has(text)) continue;
    seen.add(text);
    unique.push(text);
  }
  if (unique.length === 0) return "";
  return `<p class="rundata-attribution-line">${escapeHtml(unique.join(" · "))}</p>`;
}

function renderEntryLinkOrText(
  id: string | null | undefined,
  text: string,
  cls: string,
  validEntryIds: ReadonlySet<string>,
): string {
  if (id && validEntryIds.has(id)) {
    return `<a href="${escapeAttr(entryHref(id))}"${cls ? ` class="${cls}"` : ""}>${escapeHtml(text)}</a>`;
  }
  return cls ? `<span class="${cls}">${escapeHtml(text)}</span>` : escapeHtml(text);
}

function renderInscriptionLinkOrText(
  id: string,
  signum: string,
  cls: string,
  validInscriptionIds: ReadonlySet<string>,
): string {
  if (validInscriptionIds.has(id)) {
    return `<a href="${escapeAttr(inscriptionHref(id))}"${cls ? ` class="${cls}"` : ""}>${escapeHtml(signum)}</a>`;
  }
  return cls ? `<span class="${cls}">${escapeHtml(signum)}</span>` : escapeHtml(signum);
}

function renderTextFormsHtml(evidence: TextEvidence, validEntryIds: ReadonlySet<string>): string {
  const groups = groupTextForms(evidence);
  const parts: string[] = [];
  if (groups.length > 0) {
    const items = groups
      .slice(0, 8)
      .map((g) => {
        const texts = g.texts
          .map(
            (t) =>
              `<em>${escapeHtml(t.name)}</em> ${escapeHtml(t.places.slice(0, 4).join(", "))}${t.note ? ` (${escapeHtml(t.note)})` : ""}`,
          )
          .join("; ");
        return `<li class="text-form-item"><span class="lemma">${escapeHtml(g.form)}</span> ${texts}</li>`;
      })
      .join("");
    parts.push(`<ul class="text-form-list">${items}</ul>`);
  }
  const placesUnder = evidence.places_under ?? [];
  if (placesUnder.length > 0) {
    const refs = placesUnder
      .map((ref) => renderEntryLinkOrText(ref.entry_id, ref.lemma, "lemma", validEntryIds))
      .join(", ");
    parts.push(`<p class="entry-muted">The edition gives the places under ${refs}.</p>`);
  }
  return parts.join("");
}

function renderRegionalHtml(
  regional: RegionalEvidence,
  validEntryIds: ReadonlySet<string>,
  validInscriptionIds: ReadonlySet<string>,
): string {
  const wordsHtml = regional.words
    .map((word) => {
      const posLine = formatPosLine(
        word.entry.pos,
        word.entry.gender,
        word.entry.class,
        word.entry.lemma,
      );
      const senses = word.senses
        .map((sense) => {
          const { english, original } = formatGlossPair(sense);
          return `<p class="regional-meaning">${escapeHtml(english)}${original ? ` <span class="gloss-original">Swedish: <span lang="sv">${escapeHtml(original)}</span></span>` : ""}</p>`;
        })
        .join("");
      return `<article class="regional-word"><div class="regional-word-head">${renderEntryLinkOrText(word.entry.id, renderLemma(word.entry.lemma, word.entry.label), "lemma regional-lemma", validEntryIds)}${posLine ? ` <span class="entry-muted">${escapeHtml(posLine)}</span>` : ""}</div>${senses}${renderTextFormsHtml(word.evidence, validEntryIds)}</article>`;
    })
    .join("");
  let carvedHtml = "";
  if (regional.carved_on && regional.carved_on.count > 0) {
    const samples = regional.carved_on.sample
      .map((s) => renderInscriptionLinkOrText(s.inscription_id, s.signum, "", validInscriptionIds))
      .join(", ");
    const more = regional.carved_on.count - regional.carved_on.sample.length;
    carvedHtml = `<div class="regional-carved"><h3 class="regional-carved-heading">Carved ${escapeHtml(regional.place_label.charAt(0).toLowerCase() + regional.place_label.slice(1))}</h3><p class="entry-muted">${regional.carved_on.count === 1 ? "1 inscription: " : `${regional.carved_on.count} inscriptions: `}${samples}${more > 0 ? ` and ${more} more` : ""}</p></div>`;
  }
  return `<section class="card regional-card"><div class="regional-head"><h2 class="section-heading">${escapeHtml(regional.place_label)}</h2>${renderLanguageBadgeHtml(regional.language)}</div>${wordsHtml}${carvedHtml}</section>`;
}

export function renderWordPageBody(entry: EntryDetail, ctx: WordRenderContext): string {
  const foundLang = languageForEntryId(entry.id) ?? entry.language;
  const posLine = formatPosLine(entry.pos, entry.gender, entry.class, entry.lemma);
  const parts: string[] = [];

  parts.push('<a href="/" class="entry-back">&larr; Back to Search</a>');

  // Hero section
  const heroLeft: string[] = [
    `<h1 class="entry-headword">${escapeHtml(renderLemma(entry.lemma, entry.label))}</h1>`,
    `<div class="entry-label-row">${renderLabelPillHtml(entry.label, false)}${entry.language !== "gem-pro" ? renderLanguageBadgeHtml(entry.language) : ""}</div>`,
  ];
  if (posLine) {
    heroLeft.push(`<div class="entry-class-line">${escapeHtml(posLine)}</div>`);
  }
  if (entry.other_spellings && entry.other_spellings.length > 0) {
    heroLeft.push(
      `<div class="entry-other-spellings">Also spelled <span class="lemma">${escapeHtml(entry.other_spellings.map(normalizeLemmaForDisplay).join(", "))}</span></div>`,
    );
  }
  if (entry.in_text) {
    const fitNote =
      entry.in_text.fit === "several_words" ? " (another word has the same spelling)" : "";
    heroLeft.push(
      `<p class="entry-in-text"><strong>In the ${escapeHtml(entry.in_text.text)}:</strong> ${escapeHtml(formatPlaces(entry.in_text))}${fitNote}</p>`,
    );
  }
  if (entry.text_evidence?.printed) {
    heroLeft.push(
      `<p class="entry-muted">In the edition: ${escapeHtml(entry.text_evidence.printed)}</p>`,
    );
  }
  if (entry.text_evidence && !entry.runes) {
    heroLeft.push(
      '<p class="entry-muted">No runes: there is no sourced rule for how this spelling was carved.</p>',
    );
  }
  if (entry.runic_spellings && entry.runic_spellings.length > 0) {
    const items = entry.runic_spellings
      .map((sp) => `<span class="entry-runic-spelling-glyphs">${escapeHtml(sp.runes)}</span>`)
      .join(", ");
    heroLeft.push(`<p class="entry-runic-spellings">Runic spellings in Wiktionary: ${items}</p>`);
  }

  let runePanelHtml = "";
  const baseRunes = entry.runes;
  if (baseRunes) {
    const shownPairing = baseRunes.pairing.id;
    const isGothicScript = isGothicPairing(shownPairing);
    const isStaveless = isStavelessPairing(shownPairing);
    const scriptCls = scriptClassForPairing(shownPairing);
    const langAttrVal = scriptLangForPairing(shownPairing);
    const langAttr = langAttrVal ? ` lang="${escapeAttr(langAttrVal)}"` : "";
    const panelParts: string[] = [
      `<div class="entry-runes-large${scriptCls ? ` ${scriptCls}` : ""}"${langAttr}>${escapeHtml(baseRunes.text)}</div>`,
      `<div class="entry-translit">${escapeHtml(baseRunes.transliteration)}</div>`,
      `<div class="entry-rune-meta">${renderLabelPillHtml(baseRunes.label, false)}</div>`,
    ];
    if (
      entry.label.kind === "attested" &&
      baseRunes.label.kind === "reconstructed" &&
      !isGothicScript
    ) {
      const note = entry.text_evidence
        ? "The word stands in the texts in Latin letters. The runes follow the Old Norse rules."
        : foundLang === "ofs"
          ? OLD_FRISIAN_RUNES_NOTE
          : "";
      if (note) {
        panelParts.push(`<p class="entry-rune-note">${escapeHtml(note)}</p>`);
      }
    }
    if (isStaveless) {
      panelParts.push(
        '<p class="entry-rune-note">Displayed with a dedicated staveless font.</p>',
      );
    }
    const conventionRunes = isGothicScript
      ? baseRunes.variants?.find((v) => v.pairing_id === GOTHIC_RUNES_PAIRING)
      : undefined;
    if (conventionRunes) {
      panelParts.push(
        `<div class="entry-convention-runes"><div class="entry-convention-head"><span class="runes">${escapeHtml(conventionRunes.text)}</span><span class="pill pill-reconstructed">convention</span></div><p class="entry-rune-note">${escapeHtml(GOTHIC_RUNES_NOTE)}</p></div>`,
      );
    }
    runePanelHtml = `<div class="rune-panel entry-rune-panel">${panelParts.join("")}</div>`;
  }

  parts.push(
    `<header class="entry-hero"><div class="entry-hero-left">${heroLeft.join("")}</div>${runePanelHtml}</header>`,
  );

  // Inscriptions section
  const linkedInscriptionSources: InscriptionSourceInfo[] = [];
  if (
    entry.carved_on &&
    entry.carved_on.count > 0 &&
    !languageSettings(entry.language)?.listsFinds
  ) {
    const countLabel =
      entry.carved_on.count === 1 ? "1 inscription" : `${entry.carved_on.count} inscriptions`;
    const sampleCards = entry.carved_on.sample
      .map((sample) => {
        const place = formatCompactAttestationPlace(sample.signum, sample.find_place);
        const meta = [place, formatDatingEn(sample.dating)].filter(Boolean).join(" · ");
        return `<article class="attestation-card"><div class="attestation-card-title">${renderInscriptionLinkOrText(sample.inscription_id, sample.signum, "attestation-signum", ctx.validInscriptionIds)}${meta ? ` <span class="attestation-meta">${escapeHtml(meta)}</span>` : ""} <span class="attestation-form-pill">${escapeHtml(normalizeLemmaForDisplay(sample.token_raw))}</span></div></article>`;
      })
      .join("");
    const attSources = (entry.attestations ?? []).flatMap((a) => (a.source ? [a.source] : []));
    const insSources =
      attSources.length > 0
        ? attSources
        : (languageSettings(entry.language)?.carvedIn ?? [])
            .map((corpus) => ctx.inscriptionSourceByCorpus.get(corpus))
            .filter((s): s is InscriptionSourceInfo => Boolean(s));
    linkedInscriptionSources.push(...insSources);
    parts.push(
      `<section class="card attested-in-card"><h2 class="section-heading">Carved on: ${escapeHtml(countLabel)}</h2>${sampleCards ? `<div class="attestation-list">${sampleCards}</div>` : ""}${renderInscriptionAttributionHtml(insSources)}</section>`,
    );
  } else if (entry.attestations && entry.attestations.length > 0) {
    const attSources = entry.attestations.flatMap((a) => (a.source ? [a.source] : []));
    const insSources =
      attSources.length > 0
        ? attSources
        : (languageSettings(entry.language)?.carvedIn ?? [])
            .map((corpus) => ctx.inscriptionSourceByCorpus.get(corpus))
            .filter((s): s is InscriptionSourceInfo => Boolean(s));
    linkedInscriptionSources.push(...insSources);
    const cards = entry.attestations
      .map((att) => {
        const place = formatCompactAttestationPlace(att.signum, att.find_place);
        const meta = [att.object_type_en, place, formatDatingEn(att.dating)]
          .filter(Boolean)
          .join(" · ");
        const formText =
          att.kind === "compound"
            ? `in ${normalizeLemmaForDisplay(att.matched_form)}`
            : normalizeLemmaForDisplay(att.token_raw);
        const runeBlock =
          att.runes || att.transliteration
            ? `<div class="rune-panel attestation-runestone">${att.runes ? `<div class="attestation-runes">${escapeHtml(att.runes)}</div>` : ""}${att.transliteration ? `<div class="attestation-translit">${escapeHtml(att.transliteration)}</div>` : ""}</div>`
            : "";
        return `<article class="attestation-card"><div class="attestation-card-title">${renderInscriptionLinkOrText(att.inscription_id, att.signum, "attestation-signum", ctx.validInscriptionIds)}${meta ? ` <span class="attestation-meta">${escapeHtml(meta)}</span>` : ""} <span class="attestation-form-pill">${escapeHtml(formText)}</span></div>${runeBlock}${att.translation ? `<p class="attestation-translation">${escapeHtml(att.translation)}</p>` : ""}</article>`;
      })
      .join("");
    parts.push(
      `<section class="card attested-in-card"><h2 class="section-heading">Attested in</h2><div class="attestation-list">${cards}</div>${renderInscriptionAttributionHtml(insSources)}</section>`,
    );
  }

  // Main grid
  const mainParts: string[] = [];

  // Meanings
  const wiktionarySenses = entry.senses.filter((s) => printedDictionaryOf(s) === null);
  const printedSections = PRINTED_DICTIONARIES.map((dictionary) => ({
    dictionary,
    senses: entry.senses.filter((s) => isSenseFromWork(s, dictionary.work)),
  })).filter((s) => s.senses.length > 0);
  const meaningParts: string[] = [];
  if (entry.senses.length === 0) {
    meaningParts.push('<p class="entry-muted">No senses recorded.</p>');
  } else {
    if (wiktionarySenses.length > 0) {
      const items = wiktionarySenses
        .map((sense) => {
          const tags =
            sense.tags.length > 0
              ? `<div class="sense-tags">${sense.tags.map((t) => `<span class="sense-tag">${escapeHtml(t)}</span>`).join("")}</div>`
              : "";
          const glosses = sense.glosses
            .map((g) =>
              g.lang === "sv"
                ? `<div class="gloss-row">Swedish: <span lang="sv">${escapeHtml(g.text)}</span></div>`
                : `<div class="gloss-row">${escapeHtml(g.text)}</div>`,
            )
            .join("");
          return `<li>${tags}${glosses}</li>`;
        })
        .join("");
      meaningParts.push(`<ol class="sense-list">${items}</ol>`);
    }
    if (entry.text_evidence) {
      meaningParts.push(
        '<p class="text-sources-note">The English is Wurda&rsquo;s translation of the edition&rsquo;s Swedish.</p>',
      );
    }
    for (const { dictionary, senses } of printedSections) {
      const items = senses
        .map((sense) => {
          const filteredTags = sense.tags.filter((t) => t !== dictionary.work);
          const tags =
            filteredTags.length > 0
              ? `<div class="sense-tags">${filteredTags.map((t) => `<span class="sense-tag">${escapeHtml(t)}</span>`).join("")}</div>`
              : "";
          const glosses = sense.glosses
            .map((g) => `<div class="gloss-row">${escapeHtml(g.text)}</div>`)
            .join("");
          return `<li>${tags}${glosses}</li>`;
        })
        .join("");
      meaningParts.push(
        `<div class="printed-dictionary"><h3 class="printed-dictionary-heading">${escapeHtml(dictionary.label)}</h3><ol class="sense-list">${items}</ol></div>`,
      );
    }
  }
  mainParts.push(
    `<section class="card"><h2 class="section-heading">Meaning</h2>${meaningParts.join("")}</section>`,
  );

  // Regional evidence (e.g. Old Gutnish on Old Norse)
  if (entry.regional) {
    for (const r of entry.regional) {
      mainParts.push(renderRegionalHtml(r, ctx.validEntryIds, ctx.validInscriptionIds));
    }
  }

  // Related entries
  if (entry.cross_links && entry.cross_links.length > 0) {
    const items = entry.cross_links
      .map((link) => {
        const display =
          link.language === "gem-pro"
            ? normalizeLemmaForDisplay(link.lemma.startsWith("*") ? link.lemma : `*${link.lemma}`)
            : normalizeLemmaForDisplay(link.lemma);
        const meta = [formatPosLabel(link.pos, link.lemma), link.gloss_preview]
          .filter(Boolean)
          .join(" · ");
        return `<li class="cross-link-item">${renderLanguageBadgeHtml(link.language)} ${renderEntryLinkOrText(link.entry_id, display, "lemma", ctx.validEntryIds)}${link.relation ? ` ${escapeHtml(link.relation)}` : ""}${meta ? ` ${escapeHtml(meta)}` : ""}</li>`;
      })
      .join("");
    mainParts.push(
      `<section class="card"><h2 class="section-heading">Related entries</h2><ul class="cross-links-list">${items}</ul></section>`,
    );
  }

  // Etymology (omit completely when empty)
  if (entry.etymology.text || entry.etymology.links.length > 0) {
    const etymParts: string[] = [];
    if (entry.etymology.text) {
      etymParts.push(`<p class="etym-text">${escapeHtmlWithBreaks(entry.etymology.text)}</p>`);
    }
    if (entry.etymology.links.length > 0) {
      const items = entry.etymology.links
        .map((link) => {
          const term = normalizeLemmaForDisplay(link.term ?? link.target_id ?? "-");
          const termHtml = renderEntryLinkOrText(link.target_id, term, "lemma", ctx.validEntryIds);
          const glossHtml = link.gloss ? ` &ldquo;${escapeHtml(link.gloss)}&rdquo;` : "";
          return `<li>${escapeHtml(link.relation)} · ${escapeHtml(link.lang)} ${termHtml}${glossHtml}</li>`;
        })
        .join("");
      etymParts.push(`<ul class="etym-links">${items}</ul>`);
    }
    mainParts.push(
      `<section class="card"><h2 class="section-heading">Etymology</h2>${etymParts.join("")}</section>`,
    );
  }

  // Aside: descendants + deduplicated sources
  const asideParts: string[] = [];
  if (entry.etymology.descendants.length > 0) {
    const linkMap = buildCrossLinkMap(entry.cross_links);
    const { items } = flattenDescendants(entry.etymology.descendants, {
      maxDepth: 2,
      maxNodes: MAX_STATIC_DESCENDANTS,
    });
    const listHtml = items
      .map(({ node }) => {
        const fontCls = scriptFontClass(node.lang);
        const targetId = resolveDescendantTargetId(node, linkMap);
        const label = fontCls === "lemma" ? normalizeLemmaForDisplay(node.term) : node.term;
        const termHtml = renderEntryLinkOrText(targetId, label, fontCls, ctx.validEntryIds);
        const romanHtml =
          fontCls === "gothic" && node.roman
            ? ` <span class="lemma">${escapeHtml(normalizeLemmaForDisplay(node.roman))}</span>`
            : "";
        return `<li>${escapeHtml(node.lang)} ${termHtml}${romanHtml}${node.uncertain ? " (?)" : ""}</li>`;
      })
      .join("");
    asideParts.push(
      `<section class="card"><h2 class="section-heading">Descendants</h2><ul class="desc-list">${listHtml}</ul></section>`,
    );
  }

  const dedupedSources: SourceInfo[] = [];
  const seenSourceKeys = new Set<string>();
  for (const src of entry.sources) {
    const key = `${sourceRefLabel(src)}\0${src.url ?? ""}`;
    if (seenSourceKeys.has(key)) continue;
    seenSourceKeys.add(key);
    dedupedSources.push(src);
  }
  if (dedupedSources.length > 0) {
    asideParts.push(
      `<section class="card"><h2 class="section-heading">Source</h2><ul class="source-list">${dedupedSources
        .map((src) => `<li>${renderSourceRefHtml(src)}</li>`)
        .join("")}</ul></section>`,
    );
  }

  parts.push(
    asideParts.length > 0
      ? `<div class="entry-grid"><div class="entry-main">${mainParts.join("")}</div><aside class="entry-aside">${asideParts.join("")}</aside></div>`
      : mainParts.join(""),
  );

  const footerCreditHtml = buildEntryFooterCredits(
    entry,
    ctx.packByLang.get(entry.language),
    linkedInscriptionSources,
  );
  return renderShell("dictionary", "entry", entry.id, parts.join(""), footerCreditHtml);
}

export function renderInscriptionPageBody(
  detail: InscriptionResult,
  ctx: InscriptionRenderContext,
): string {
  const continental = isContinentalRecord(detail);
  const isStaveless = Boolean(detail.rune_variant?.includes("staveless"));
  const objectEn = formatObjectTypeEn(detail.object);
  const materialEn = formatMaterialEn(detail.object);
  const objectDisplay = [objectEn, detail.object.lost ? "lost" : null].filter(Boolean).join(", ");
  const findPlaceParts = formatDetailFindPlace(detail.signum, detail.object.find_place);
  const coords = detail.object.find_place.coordinates ?? null;
  const unknownProvenance = Boolean(detail.object.find_place.unknown_provenance);
  const detailLanguage = (detail as InscriptionResult & { language?: string | null }).language;

  const navRow =
    '<div class="inscription-nav-row"><a href="/inscriptions/" class="inscription-back">&larr; Back to all inscriptions</a></div>';

  const heroSub = `${detail.title_en || detail.rundata_signum}${detail.title_de && detail.title_de !== detail.title_en ? ` (${detail.title_de})` : ""}`;
  const sourceUrl = safeExternalUrl(detail.source_url);
  const heroHtml = `<header class="inscription-hero"><h1 class="inscription-signum">${escapeHtml(detail.signum)}</h1><div class="inscription-sub">${escapeHtml(heroSub)}</div>${detail.region_label ? `<div class="inscription-region-label">${escapeHtml(detail.region_label)}</div>` : ""}${detail.other_signa.length > 0 ? `<div class="inscription-other-signa">Other signa: ${escapeHtml(detail.other_signa.join(", "))}</div>` : ""}${sourceUrl ? `<div class="inscription-source-link-row"><a href="${escapeAttr(sourceUrl)}" rel="noreferrer">${continental ? `Open ${escapeHtml(detail.signum)} in RuneS` : `Open ${escapeHtml(detail.signum)} at source`}</a></div>` : ""}</header>`;

  const dlRows: string[] = [];
  if (detail.region_label) {
    dlRows.push(`<dt>Region</dt><dd>${escapeHtml(detail.region_label)}</dd>`);
  }
  if (objectDisplay) {
    dlRows.push(`<dt>Object</dt><dd>${escapeHtml(objectDisplay)}</dd>`);
  }
  if (materialEn) {
    dlRows.push(`<dt>Material</dt><dd>${escapeHtml(materialEn)}</dd>`);
  }
  if (unknownProvenance) {
    dlRows.push("<dt>Find place</dt><dd>Unknown (no confirmed find spot)</dd>");
  } else if (findPlaceParts.length > 0) {
    dlRows.push(`<dt>Find place</dt><dd>${escapeHtml(findPlaceParts.join(", "))}</dd>`);
  }
  if (coords && !unknownProvenance) {
    dlRows.push(
      `<dt>Coordinates</dt><dd>${escapeHtml(formatCoordinates(coords.lat, coords.lon))}</dd>`,
    );
  }
  if (detail.object.current_location) {
    dlRows.push(
      `<dt>Location</dt><dd>${escapeHtml(detail.object.current_location)}</dd>`,
    );
  }
  dlRows.push(`<dt>Dating</dt><dd>${escapeHtml(formatDatingWithYears(detail.dating))}</dd>`);
  if (detailLanguage) {
    dlRows.push(`<dt>Language</dt><dd>${escapeHtml(detailLanguage)}</dd>`);
  }
  if (detail.rune_variant && detail.rune_variant.length > 0) {
    const rawVar = detail.rune_types_raw ? ` (${detail.rune_types_raw})` : "";
    dlRows.push(
      `<dt>Rune variant</dt><dd>${escapeHtml(detail.rune_variant.join(", ") + rawVar)}</dd>`,
    );
  }
  const objectCardHtml = `<section class="card inscription-object"><h2 class="section-heading">Object</h2><dl class="inscription-dl">${dlRows.join("")}</dl></section>`;

  const runePanelParts: string[] = [];
  if (detail.runes) {
    runePanelParts.push(
      `<div class="inscription-runes-large${isStaveless ? " runes-staveless" : ""}">${escapeHtml(detail.runes)}</div>`,
    );
  } else {
    runePanelParts.push(
      `<p class="inscription-certainty-note">${escapeHtml(formatNoRunesReason(detail.runes_reason))}</p>`,
    );
  }
  runePanelParts.push(`<div class="inscription-translit">${escapeHtml(detail.transliteration)}</div>`);
  if (detail.runes_note) {
    runePanelParts.push(`<p class="inscription-certainty-note">${escapeHtml(detail.runes_note)}</p>`);
  }
  if (detail.certainty_note) {
    runePanelParts.push(
      `<p class="inscription-certainty-note">${escapeHtml(detail.certainty_note)}</p>`,
    );
  }
  const runePanelHtml = `<div class="rune-panel inscription-rune-panel">${runePanelParts.join("")}</div>`;

  const readingsBody =
    detail.readings.length === 0
      ? '<p class="inscription-muted">No readings or translations recorded.</p>'
      : `<div class="inscription-readings-list">${detail.readings
          .map(
            (r) =>
              `<div class="inscription-reading-item"><span class="inscription-reading-label">${escapeHtml(formatReadingLabel(r.kind, r.text))}</span><p class="inscription-reading-text">${escapeHtmlWithBreaks(normalizeLemmaForDisplay(r.text))}</p></div>`,
          )
          .join("")}</div>`;
  const readingsCardHtml = `<section class="card inscription-readings"><h2 class="section-heading">Readings</h2>${readingsBody}</section>`;

  const linkedRows = detail.tokens.flatMap((tok) =>
    tok.links.map((link) => ({
      raw: tok.raw,
      runes: tok.runes,
      entry: link.entry,
      lemmaLabel: ctx.entryLabels[link.entry] ?? link.entry,
      kind: link.kind,
      matchedForm: link.matched_form,
      basis: link.basis,
    })),
  );
  const showLinkedRunes = linkedRows.some((r) => Boolean(r.runes));
  const linkedCardHtml =
    linkedRows.length === 0
      ? ""
      : `<section class="card"><h2 class="section-heading">Linked words</h2><div class="paradigm-scroll scroll-table-wrap"><table class="inscription-tokens-table"><thead><tr><th>Token</th>${showLinkedRunes ? "<th>Runes</th>" : ""}<th>Entry</th><th>Match</th><th>Basis</th></tr></thead><tbody>${linkedRows
          .map((row) => {
            const runesTd = showLinkedRunes
              ? `<td${!row.runes ? "" : isStaveless ? ' class="runes runes-staveless"' : ' class="runes"'}>${escapeHtml(row.runes ?? "No runes")}</td>`
              : "";
            const matchText =
              row.kind === "direct" ? "direct" : `compound · in ${row.matchedForm}`;
            return `<tr><td class="lemma">${escapeHtml(normalizeLemmaForDisplay(row.raw))}</td>${runesTd}<td>${renderEntryLinkOrText(row.entry, normalizeLemmaForDisplay(row.lemmaLabel), "lemma", ctx.validEntryIds)}</td><td>${escapeHtml(matchText)}</td><td>${escapeHtml(formatLinkBasis(row.basis))}</td></tr>`;
          })
          .join("")}</tbody></table></div>${renderInscriptionAttributionHtml([detail.source])}</section>`;

  const innerHtml = `${navRow}<div class="inscription-layout inscription-layout-text"><div class="inscription-column">${heroHtml}${objectCardHtml}</div><div class="inscription-column">${runePanelHtml}${readingsCardHtml}</div></div>${linkedCardHtml}`;
  const footerCreditHtml = escapeHtml(compactInscriptionSourceText(detail.source));

  return renderShell("inscriptions", "inscription", detail.id, innerHtml, footerCreditHtml);
}
