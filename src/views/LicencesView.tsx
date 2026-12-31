import { PhotoSources } from "../components/PhotoSources";
import notices from "../generated/notices.json";
import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";
import "../styles/licences.css";

interface TextRef {
  file: string;
  textId: string;
}

interface TextEntry {
  id: string;
  text: string;
}

function findTexts(refs: TextRef[], texts: TextEntry[]): Array<{ file: string; text: string }> {
  const byId = new Map(texts.map((t) => [t.id, t.text]));
  return refs
    .map((ref) => ({ file: ref.file, text: byId.get(ref.textId) ?? "" }))
    .filter((item) => item.text.length > 0);
}

export function LicencesView() {
  usePageTitle(formatPageTitle("Licences"));
  return (
    <div className="licences-page">
      <header className="licences-header">
        <h1 className="page-title licences-title">Licences and third-party notices</h1>
        <p className="licences-sub">
          Full licence texts for the Wurda web app, its WebAssembly engines, compiled Rust crates,
          bundled npm packages, data sources, and fonts.
        </p>
      </header>

      <section className="card" aria-label="Data sources">
        <h2 className="section-heading">Data sources</h2>
        <ul className="licences-list">
          {notices.dataSources.map((ds) => (
            <li key={ds.name} className="licences-item">
              <div className="licences-item-head">
                <a href={ds.url} target="_blank" rel="noreferrer" className="licences-name">
                  {ds.name}
                </a>
                <a href={ds.licenseUrl} target="_blank" rel="noreferrer" className="licences-tag">
                  {ds.license}
                </a>
              </div>
              <p className="licences-note">{ds.notice}</p>
            </li>
          ))}
        </ul>
      </section>

      <PhotoSources />

      <section className="card" aria-label="Bundled fonts">
        <h2 className="section-heading">Bundled fonts</h2>
        <ul className="licences-list">
          {notices.fonts.entries.map((font) => (
            <li key={font.name} className="licences-item">
              <div className="licences-item-head">
                <a href={font.url} target="_blank" rel="noreferrer" className="licences-name">
                  {font.name} ({font.version})
                </a>
                <span className="licences-tag">{font.license}</span>
              </div>
              <p className="licences-note">{font.copyright}</p>
            </li>
          ))}
        </ul>
        <details className="licences-details">
          <summary>Read MIT License text (Wurda Runes)</summary>
          <pre className="licences-pre">{notices.fonts.mitText}</pre>
        </details>
        <details className="licences-details">
          <summary>Read {notices.fonts.license} text</summary>
          <pre className="licences-pre">{notices.fonts.text}</pre>
        </details>
      </section>

      <section className="card" aria-label="Wurda web application">
        <h2 className="section-heading">
          {notices.app.name} ({notices.app.license})
        </h2>
        <p className="licences-note">
          Source:{" "}
          <a href={notices.app.url} target="_blank" rel="noreferrer">
            {notices.app.url}
          </a>
        </p>
        <details className="licences-details">
          <summary>Read {notices.app.license} Licence text</summary>
          <pre className="licences-pre">{notices.app.text}</pre>
        </details>
      </section>

      <section className="card" aria-label="Wurda engines">
        <h2 className="section-heading">Wurda engines ({notices.engines.license})</h2>
        <p className="licences-note">
          Compiled to WebAssembly from the pinned Wurda commit{" "}
          <code>{notices.engines.sourcePin.slice(0, 12)}</code>.
        </p>
        <ul className="licences-list">
          {notices.engines.entries.map((engine) => (
            <li key={`${engine.name}-${engine.version}`} className="licences-item">
              <div className="licences-item-head">
                <a href={engine.url} target="_blank" rel="noreferrer" className="licences-name">
                  {engine.name} <code>{engine.version}</code>
                </a>
                <span className="licences-tag">{engine.license}</span>
              </div>
            </li>
          ))}
        </ul>
        <details className="licences-details">
          <summary>Read {notices.engines.license} Licence text</summary>
          <pre className="licences-pre">{notices.engines.text}</pre>
        </details>
      </section>

      <section className="card" aria-label="Rust crates compiled into WebAssembly">
        <h2 className="section-heading">
          Rust crates compiled into WebAssembly ({notices.rustCrates.entries.length})
        </h2>
        <p className="licences-note">
          Third-party crates included as normal dependencies of <code>wurda-wasm</code> on{" "}
          <code>wasm32-unknown-unknown</code>, generated from the pinned Cargo lockfile.
        </p>
        <ul className="licences-compact-list">
          {notices.rustCrates.entries.map((crate) => {
            const texts = findTexts(crate.texts, notices.rustCrates.texts);
            return (
              <li key={`${crate.name}-${crate.version}`} className="licences-compact-item">
                <div className="licences-item-head">
                  <a href={crate.url} target="_blank" rel="noreferrer" className="licences-name">
                    {crate.name} <code>{crate.version}</code>
                  </a>
                  <span className="licences-tag">{crate.license}</span>
                </div>
                {texts.length > 0 && (
                  <details className="licences-details">
                    <summary>
                      Licence text ({texts.map((t) => t.file).join(", ")})
                    </summary>
                    {texts.map((t) => (
                      <div key={t.file} className="licences-text-block">
                        <div className="licences-file-label">{t.file}</div>
                        <pre className="licences-pre">{t.text}</pre>
                      </div>
                    ))}
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card" aria-label="Bundled npm packages">
        <h2 className="section-heading">
          Bundled npm packages ({notices.npmPackages.entries.length})
        </h2>
        <p className="licences-note">
          Runtime JavaScript packages generated from <code>package-lock.json</code>.
        </p>
        <ul className="licences-compact-list">
          {notices.npmPackages.entries.map((pkg) => {
            const texts = findTexts(pkg.texts, notices.npmPackages.texts);
            return (
              <li key={`${pkg.name}-${pkg.version}`} className="licences-compact-item">
                <div className="licences-item-head">
                  <a href={pkg.url} target="_blank" rel="noreferrer" className="licences-name">
                    {pkg.name} <code>{pkg.version}</code>
                  </a>
                  <span className="licences-tag">{pkg.license}</span>
                </div>
                {texts.length > 0 && (
                  <details className="licences-details">
                    <summary>
                      Licence text ({texts.map((t) => t.file).join(", ")})
                    </summary>
                    {texts.map((t) => (
                      <div key={t.file} className="licences-text-block">
                        <div className="licences-file-label">{t.file}</div>
                        <pre className="licences-pre">{t.text}</pre>
                      </div>
                    ))}
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
