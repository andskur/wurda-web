import "../styles/inscription-skeleton.css";

function Bars({ widths }: { widths: readonly number[] }) {
  return widths.map((width, idx) => (
    <span key={idx} className="inscription-skeleton-bar" style={{ width: `${width}%` }} />
  ));
}

/** The outline of an inscription page, shown while the dictionary and the record load. */
export function InscriptionSkeleton() {
  return (
    <div className="inscription-skeleton" aria-busy="true">
      <p className="sr-only" role="status">
        Loading inscription…
      </p>
      <div className="inscription-layout" aria-hidden="true">
        <div className="inscription-column">
          <div className="inscription-skeleton-title">
            <span className="inscription-skeleton-bar inscription-skeleton-name" />
            <Bars widths={[35]} />
          </div>
          <div className="card inscription-skeleton-lines">
            <span className="inscription-skeleton-bar inscription-skeleton-photo" />
            <Bars widths={[70]} />
          </div>
        </div>
        <div className="inscription-column">
          <div className="rune-panel inscription-skeleton-lines inscription-skeleton-runes">
            <Bars widths={[88, 94, 76, 58]} />
          </div>
          <div className="card inscription-skeleton-lines">
            <Bars widths={[42, 96, 90, 64, 38, 94, 72]} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Rows for the inscriptions list while it loads. */
export function InscriptionListSkeleton() {
  return (
    <div className="inscription-skeleton" aria-busy="true">
      <p className="sr-only" role="status">
        Loading inscriptions…
      </p>
      <div aria-hidden="true">
        {Array.from({ length: 10 }).map((_, idx) => (
          <div key={idx} className="inscription-skeleton-row">
            <Bars widths={[60 + ((idx * 17) % 30), 70 + ((idx * 11) % 25), 55, 80 - ((idx * 13) % 35)]} />
          </div>
        ))}
      </div>
    </div>
  );
}
