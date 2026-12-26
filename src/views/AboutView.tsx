import { Link } from "react-router-dom";

import config from "../../wurda.config.json";
import { useWurda } from "../context/WurdaContext";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/about.css";

const REPO_URL = "https://github.com/andskur/wurda-web";
const ENGINE_URL = `https://github.com/andskur/wurda/tree/${config.wurdaSha}`;
const DOCS_URL = "https://wurda.net/docs/";
const ISSUES_URL = "https://github.com/andskur/wurda-web/issues";
const LEXICON_RELEASE_URL = `https://github.com/${config.dataRelease.repo}/releases/tag/${config.dataRelease.tag}`;
const INSCRIPTIONS_RELEASE_URL = `https://github.com/${config.inscriptionsRelease.repo}/releases/tag/${config.inscriptionsRelease.tag}`;
const OLD_ENGLISH_FINDS = config.oldEnglishInscriptionsRelease as {
  repo: string;
  tag: string;
} | null;
const CONTINENTAL_RELEASE_URL = config.continentalInscriptionsRelease
  ? `https://github.com/${config.continentalInscriptionsRelease.repo}/releases/tag/${config.continentalInscriptionsRelease.tag}`
  : null;

export function AboutView() {
  usePageTitle(formatPageTitle("About"));
  const { status, meta } = useWurda();

  const info = meta?.info ?? null;
  const packMeta = meta?.packMeta ?? null;
  const insPacks =
    info?.inscriptions_packs && info.inscriptions_packs.length > 0
      ? info.inscriptions_packs
      : info?.inscriptions_pack
        ? [info.inscriptions_pack]
        : [];
  const insMetas =
    packMeta?.inscriptionsPacks && packMeta.inscriptionsPacks.length > 0
      ? packMeta.inscriptionsPacks
      : packMeta?.inscriptions
        ? [packMeta.inscriptions]
        : [];
  const insVerifications =
    meta?.inscriptionsVerifications && meta.inscriptionsVerifications.length > 0
      ? meta.inscriptionsVerifications
      : meta?.inscriptionsVerification
        ? [
            {
              corpus: insPacks[0]?.corpus_id ?? "scandinavia",
              label: insPacks[0]?.corpus_label ?? "Scandinavia",
              file: insMetas[0]?.file ?? "inscriptions",
              verification: meta.inscriptionsVerification,
            },
          ]
        : [];

  return (
    <div className="about-page">
      <h1 className="section-heading">About</h1>

      <section className="card" aria-label="Privacy">
        <h2 className="section-heading">Privacy</h2>
        <p className="about-copy">
          Searches and all dictionary tools run directly in your browser for Proto-Germanic, Old
          Norse, Gothic and Old English. The packs of the last four download only when you first
          choose the language or open one of its links. Your saved words and draft inscriptions
          stay in this browser and are never uploaded. There are no analytics and no cookies.
          GitHub hosts this site and receives visitors&apos; IP addresses as for any website.
        </p>
      </section>

      <section className="card" aria-label="Source and links">
        <h2 className="section-heading">Source and links</h2>
        <ul className="about-list">
          <li>
            Web app source:{" "}
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              github.com/andskur/wurda-web
            </a>
          </li>
          <li>
            Wurda engine source (pinned):{" "}
            <a href={ENGINE_URL} target="_blank" rel="noreferrer">
              github.com/andskur/wurda
            </a>
          </li>
          <li>
            Documentation:{" "}
            <a href={DOCS_URL} target="_blank" rel="noreferrer">
              wurda.net/docs
            </a>
          </li>
          <li>
            Lexicon data release ({config.dataRelease.tag}):{" "}
            <a href={LEXICON_RELEASE_URL} target="_blank" rel="noreferrer">
              {config.dataRelease.repo}
            </a>
          </li>
          <li>
            Inscriptions data release, Scandinavia ({config.inscriptionsRelease.tag}):{" "}
            <a href={INSCRIPTIONS_RELEASE_URL} target="_blank" rel="noreferrer">
              {config.inscriptionsRelease.repo}
            </a>
          </li>
          {CONTINENTAL_RELEASE_URL && config.continentalInscriptionsRelease && (
            <li>
              Inscriptions data release, Germany and neighbours (
              {config.continentalInscriptionsRelease.tag}):{" "}
              <a href={CONTINENTAL_RELEASE_URL} target="_blank" rel="noreferrer">
                {config.continentalInscriptionsRelease.repo}
              </a>
            </li>
          )}
          {OLD_ENGLISH_FINDS && (
            <li>
              Inscriptions data release, Old English finds ({OLD_ENGLISH_FINDS.tag}):{" "}
              <a
                href={`https://github.com/${OLD_ENGLISH_FINDS.repo}/releases/tag/${OLD_ENGLISH_FINDS.tag}`}
                target="_blank"
                rel="noreferrer"
              >
                {OLD_ENGLISH_FINDS.repo}
              </a>
            </li>
          )}
          <li>
            Report a mistake or issue:{" "}
            <a href={ISSUES_URL} target="_blank" rel="noreferrer">
              GitHub issues
            </a>
          </li>
          <li>
            Open-source licences and data credits:{" "}
            <Link to="/licences">Licences and third-party notices</Link>
          </li>
        </ul>
      </section>

      {status === "loading" || !meta || !info || !packMeta ? (
        <section className="card">
          <p className="about-muted">
            Engine versions, pack verification details, and entry counts will appear once the
            dictionary finishes loading.
          </p>
        </section>
      ) : (
        <>
          <div className="about-grid">
            <section className="card" aria-label="Engine versions">
              <h2 className="section-heading">Engine versions</h2>
              <dl className="about-dl">
                <dt>Wurda SDK</dt>
                <dd>{info.sdk_version}</dd>
                <dt>Alphabet engine</dt>
                <dd>
                  {info.alphabet_version} (rules {info.alphabet_rule_pack_version})
                </dd>
                <dt>Morphology engine</dt>
                <dd>
                  {info.morphology_version} (tables {info.morphology_table_pack_version})
                </dd>
                <dt>Prosody engine</dt>
                <dd>
                  {info.prosody_version} (rules {info.prosody_rule_pack_version})
                </dd>
                <dt>Lexicon engine</dt>
                <dd>{info.lexicon_version}</dd>
                {meta.verifyMs !== null && (
                  <>
                    <dt>Verification time (browser)</dt>
                    <dd data-testid="verify-ms" data-verify-ms={meta.verifyMs}>
                      {meta.verifyMs} ms
                    </dd>
                  </>
                )}
                <dt>Open time (browser)</dt>
                <dd data-testid="open-ms" data-open-ms={meta.openMs}>
                  {meta.openMs} ms
                </dd>
              </dl>
            </section>

            <section className="card" aria-label="Signature verification">
              <h2 className="section-heading">Pack verification</h2>
              {meta.lexiconVerification ? (
                <dl className="about-dl">
                  <dt>Lexicon status</dt>
                  <dd>Verified in this browser (Ed25519)</dd>
                  <dt>Data version</dt>
                  <dd>{meta.lexiconVerification.data_version}</dd>
                  <dt>Pack name</dt>
                  <dd>{meta.lexiconVerification.pack_name}</dd>
                  <dt>Size</dt>
                  <dd>{meta.lexiconVerification.size.toLocaleString()} bytes</dd>
                  <dt>SHA-256</dt>
                  <dd>{meta.lexiconVerification.sha256}</dd>
                  <dt>Min SDK</dt>
                  <dd>{meta.lexiconVerification.min_sdk}</dd>
                </dl>
              ) : (
                <p className="about-muted">
                  {meta.fixtureBuild
                    ? import.meta.env.DEV
                      ? "Unsigned test fixture lexicon pack. Build without WURDA_FIXTURE_BUILD=1 after running npm run fetch-pack to verify signed releases."
                      : "Unsigned test fixture lexicon pack."
                    : "The lexicon pack signature was not verified."}
                </p>
              )}

              {insVerifications.length > 0 ? (
                insVerifications.map((item) => (
                  <dl key={`${item.corpus}-${item.file}`} className="about-dl about-dl-divided">
                    <dt>Inscriptions status ({item.label})</dt>
                    <dd>Verified in this browser (Ed25519)</dd>
                    <dt>Data version</dt>
                    <dd>{item.verification.data_version}</dd>
                    <dt>Pack name</dt>
                    <dd>{item.verification.pack_name}</dd>
                    <dt>Size</dt>
                    <dd>{item.verification.size.toLocaleString()} bytes</dd>
                    <dt>SHA-256</dt>
                    <dd>{item.verification.sha256}</dd>
                    <dt>Min SDK</dt>
                    <dd>{item.verification.min_sdk}</dd>
                  </dl>
                ))
              ) : insPacks.length > 0 ? (
                <p className="about-muted">
                  {meta.fixtureBuild
                    ? "Unsigned test fixture inscriptions pack."
                    : "The inscriptions pack signatures were not verified."}
                </p>
              ) : (
                <p className="about-muted">
                  {meta.inscriptionsWarning ??
                    "No inscriptions pack is loaded. Attestations and inscription pages are unavailable."}
                </p>
              )}
              {insPacks.length > 0 && meta.inscriptionsWarning && (
                <p className="about-muted">{meta.inscriptionsWarning}</p>
              )}
            </section>
          </div>

          {info.packs.map((pack, idx) => (
            <section key={`${pack.data_version}-${idx}`} className="card" aria-label="Loaded pack">
              <h2 className="section-heading">
                Loaded lexicon pack: {packMeta.file} ({pack.data_version})
              </h2>
              <dl className="about-dl">
                <dt>Format</dt>
                <dd>
                  {pack.format_major}.{pack.format_minor}
                </dd>
                <dt>Languages</dt>
                <dd>{pack.languages.join(", ")}</dd>
                <dt>Builder version</dt>
                <dd>{pack.builder_version}</dd>
                <dt>Licence</dt>
                <dd>{pack.licence}</dd>
              </dl>

              <table className="counts-table">
                <tbody>
                  <tr>
                    <th scope="row">Entries</th>
                    <td>{pack.counts.entries.toLocaleString()}</td>
                  </tr>
                  <tr>
                    <th scope="row">Senses</th>
                    <td>{pack.counts.senses.toLocaleString()}</td>
                  </tr>
                  <tr>
                    <th scope="row">Forms</th>
                    <td>{pack.counts.forms.toLocaleString()}</td>
                  </tr>
                  <tr>
                    <th scope="row">Names</th>
                    <td>{pack.counts.names.toLocaleString()}</td>
                  </tr>
                  <tr>
                    <th scope="row">Redirects</th>
                    <td>{pack.counts.redirects.toLocaleString()}</td>
                  </tr>
                  <tr>
                    <th scope="row">Etymology links</th>
                    <td>{pack.counts.etymology_links.toLocaleString()}</td>
                  </tr>
                  <tr>
                    <th scope="row">Descendants</th>
                    <td>{pack.counts.descendants.toLocaleString()}</td>
                  </tr>
                </tbody>
              </table>

              {pack.sources.length > 0 && (
                <>
                  <h3 className="section-heading about-subsection">Sources</h3>
                  <ul className="about-list">
                    {pack.sources.map((src) => (
                      <li key={src.id}>
                        <a href={src.url} target="_blank" rel="noreferrer">
                          {src.name}
                        </a>{" "}
                        ({src.licence}): {src.attribution}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          ))}

          {insPacks.map((insPack, idx) => {
            const label = insPack.corpus_label || insPack.corpus_id || `inscriptions ${idx + 1}`;
            return (
              <section
                key={`${insPack.corpus_id ?? idx}-${insPack.data_version}`}
                className="card"
                aria-label={`Loaded inscriptions pack (${label})`}
              >
                <h2 className="section-heading">
                  Loaded inscriptions pack: {label} ({insPack.data_version})
                </h2>
                <dl className="about-dl">
                  <dt>Format</dt>
                  <dd>
                    {insPack.format_major}.{insPack.format_minor}
                  </dd>
                  <dt>Lexicon version</dt>
                  <dd>{insPack.lexicon_version}</dd>
                  <dt>Builder version</dt>
                  <dd>{insPack.builder_version}</dd>
                  <dt>Licence</dt>
                  <dd>{insPack.source.licence}</dd>
                </dl>

                <table className="counts-table">
                  <tbody>
                    <tr>
                      <th scope="row">Inscriptions</th>
                      <td>{insPack.counts.inscriptions.toLocaleString()}</td>
                    </tr>
                    <tr>
                      <th scope="row">Tokens</th>
                      <td>{insPack.counts.tokens.toLocaleString()}</td>
                    </tr>
                    <tr>
                      <th scope="row">Direct links</th>
                      <td>{insPack.counts.accepted_direct.toLocaleString()}</td>
                    </tr>
                    <tr>
                      <th scope="row">Compound links</th>
                      <td>{insPack.counts.accepted_compound.toLocaleString()}</td>
                    </tr>
                    <tr>
                      <th scope="row">Attested entries</th>
                      <td>{insPack.counts.attested_entries.toLocaleString()}</td>
                    </tr>
                  </tbody>
                </table>

                <h3 className="section-heading about-subsection">Source</h3>
                <p className="about-source-copy">
                  {insPack.source.attribution || insPack.source.database} ({insPack.source.version},{" "}
                  {insPack.source.licence}):{" "}
                  <a href={insPack.source.url} target="_blank" rel="noreferrer">
                    {insPack.source.url}
                  </a>
                </p>
              </section>
            );
          })}

          <section className="card" aria-label="Licence and attribution">
            <h2 className="section-heading">Licence and attribution</h2>
            <p className="about-copy-spaced">
              Data licences: {info.licences.join(" · ") || "None listed"}
            </p>
            {info.attribution.map((line, idx) => (
              <p key={idx} className="about-source-copy">
                {line}
              </p>
            ))}
            <p className="about-muted">
              Proto-Germanic, Old Norse, Gothic, Old English and Old Frisian dictionary entries come from English Wiktionary (CC
              BY-SA 4.0). Supplementary Old Norse glosses come from Geir T. Zoëga,{" "}
              <em>A Concise Dictionary of Old Icelandic</em> (1910 book, public domain), via
              Sean Crist and the Germanic Lexicon Project, Northvegr, Tim Stridmann, and{" "}
              <a
                href="https://github.com/stscoundrel/old-icelandic-zoega"
                target="_blank"
                rel="noreferrer"
              >
                old-icelandic-zoega
              </a>{" "}
              1.2.5 (no licence stated for the digital text). Words from Gotland (Old Gutnish) come from Hugo Pipping,{" "}
              <em>Guta lag och Guta saga jämte ordbok</em> (1905&ndash;1907, public domain), with
              English meanings translated by Wurda from its Swedish. More Old English words and
              glosses come from J. R. Clark Hall, <em>A Concise Anglo-Saxon Dictionary</em> (second
              edition, 1916, public domain; text from Project Gutenberg no. 31543). More Old Frisian words
              and their German meanings come from Karl von Richthofen,{" "}
              <em>Altfriesisches Wörterbuch</em> (1840, public domain). Gothic Bible verses come from
              W. Streitberg, <em>Die gotische Bibel</em> (2nd ed., 1919), in the digital text of{" "}
              <a href="https://www.wulfila.be/gothic/" target="_blank" rel="noreferrer">
                Project Wulfila
              </a>
              . Staveless runes
              are displayed using BabelStone Runic Staveless v3.002 (SIL Open Font License 1.1).
              Signatures for released data packs are checked inside this browser with WebAssembly
              before the dictionary opens. See{" "}
              <Link to="/licences">Licences and third-party notices</Link> for full code, engine,
              font, and data licences.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
