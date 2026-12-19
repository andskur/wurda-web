import { useWurda } from "../context/WurdaContext";
import "../styles/about.css";

export function AboutView() {
  const { status, meta } = useWurda();

  if (status === "loading" || !meta) {
    return (
      <div className="about-page">
        <h1 className="section-heading">About</h1>
        <section className="card">
          <p className="about-muted">Engine details will appear once the lexicon pack finishes loading.</p>
        </section>
      </div>
    );
  }

  const { info, packMeta, openMs } = meta;

  return (
    <div className="about-page">
      <h1 className="section-heading">About</h1>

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
            <dt>Open time (browser)</dt>
            <dd data-testid="open-ms" data-open-ms={openMs}>
              {openMs} ms
            </dd>
          </dl>
        </section>

        <section className="card" aria-label="Signature verification">
          <h2 className="section-heading">Pack verification</h2>
          {packMeta.verification ? (
            <dl className="about-dl">
              <dt>Status</dt>
              <dd>Verified at fetch time (Ed25519)</dd>
              <dt>Data version</dt>
              <dd>{packMeta.verification.data_version}</dd>
              <dt>Pack name</dt>
              <dd>{packMeta.verification.pack_name}</dd>
              <dt>Size</dt>
              <dd>{packMeta.verification.size.toLocaleString()} bytes</dd>
              <dt>SHA-256</dt>
              <dd>{packMeta.verification.sha256}</dd>
              <dt>Min SDK</dt>
              <dd>{packMeta.verification.min_sdk}</dd>
            </dl>
          ) : (
            <p className="about-muted">
              {packMeta.fixture
                ? "Unsigned test fixture pack (fixture.wpk). Run npm run fetch-pack to download and verify the signed release."
                : "No fetch-time signature verification record found for this pack."}
            </p>
          )}
        </section>
      </div>

      {info.packs.map((pack, idx) => (
        <section key={`${pack.data_version}-${idx}`} className="card" aria-label="Loaded pack">
          <h2 className="section-heading">
            Loaded pack: {packMeta.file} ({pack.data_version})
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
              <h3 className="section-heading" style={{ marginTop: "16px" }}>
                Sources
              </h3>
              <ul className="about-list">
                {pack.sources.map((src) => (
                  <li key={src.id}>
                    <a href={src.url} target="_blank" rel="noreferrer">
                      {src.name}
                    </a>{" "}
                    ({src.licence}) — {src.attribution}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      ))}

      <section className="card" aria-label="Licence and attribution">
        <h2 className="section-heading">Licence &amp; attribution</h2>
        <p style={{ margin: "0 0 8px", fontSize: "14px" }}>
          Data licences: {info.licences.join(" · ") || "None listed"}
        </p>
        {info.attribution.map((line, idx) => (
          <p key={idx} style={{ margin: "0 0 6px", fontSize: "14px", color: "var(--text-secondary)" }}>
            {line}
          </p>
        ))}
        <p className="about-muted">
          This web app runs entirely in your browser using WebAssembly inside a Web Worker. No
          dictionary queries leave your machine. Release signature verification runs at fetch time
          in scripts/fetch-pack.mjs; the browser trusts same-origin files in /packs/.
        </p>
      </section>
    </div>
  );
}
