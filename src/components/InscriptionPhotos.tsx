import { useEffect, useRef, useState, type CSSProperties } from "react";

import {
  photoAlt,
  photoCredit,
  photoLoader,
  photoSrc,
  safeHttpsUrl,
  type InscriptionPhoto,
  type InscriptionPhotoEntry,
} from "../lib/photos";
import "../styles/inscription-photos.css";

function PhotoFigure({
  signum,
  photo,
  version,
}: {
  signum: string;
  photo: InscriptionPhoto;
  version?: string;
}) {
  const src = photoSrc(photo, version);
  const sourceUrl = safeHttpsUrl(photo.source_url);
  const licenceUrl = safeHttpsUrl(photo.licence_url);
  const [failed, setFailed] = useState(false);
  if (!src || !sourceUrl || !licenceUrl) return null;
  return (
    <figure className="inscription-photo">
      {failed ? (
        <p className="inscription-photo-missing">This picture could not be loaded.</p>
      ) : (
        <a
          href={photo.file === null ? sourceUrl : src}
          target="_blank"
          rel="noreferrer"
          className="inscription-photo-frame"
        >
          <img
            src={src}
            alt={photoAlt(signum, photo)}
            width={photo.width}
            height={photo.height}
            loading="lazy"
            decoding="async"
            onError={() => setFailed(true)}
          />
        </a>
      )}
      <figcaption>
        {photo.kind === "copy" && <span className="inscription-photo-note">Modern copy. </span>}
        {photo.also_shows.length > 0 && (
          <span className="inscription-photo-note">
            The picture also shows {photo.also_shows.join(", ")}.{" "}
          </span>
        )}
        {photoCredit(photo)}.{" "}
        <a href={licenceUrl} target="_blank" rel="noreferrer">
          {photo.licence}
        </a>
        , {photo.changes}.{" "}
        <a href={sourceUrl} target="_blank" rel="noreferrer">
          Open at source
        </a>
      </figcaption>
    </figure>
  );
}

/** Several photos, one at a time: swipe, scroll or use the arrows. */
function PhotoCarousel({
  signum,
  photos,
  version,
}: {
  signum: string;
  photos: InscriptionPhoto[];
  version?: string;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [index, setIndex] = useState(0);
  const count = photos.length;
  // One frame for all, with the shape of the tallest photo, so the page does not move.
  const ratio = Math.min(...photos.map((photo) => photo.width / photo.height));

  const show = (next: number) => {
    const track = trackRef.current;
    const slide = track?.children[(next + count) % count] as HTMLElement | undefined;
    if (track && slide) track.scrollTo({ left: slide.offsetLeft - track.offsetLeft });
  };

  const onScroll = () => {
    const track = trackRef.current;
    if (track && track.clientWidth > 0) {
      setIndex(Math.min(count - 1, Math.round(track.scrollLeft / track.clientWidth)));
    }
  };

  return (
    <div
      className="inscription-carousel"
      style={{ "--carousel-ratio": Math.max(ratio, 0.6) } as CSSProperties}
    >
      <div className="inscription-carousel-track" ref={trackRef} onScroll={onScroll}>
        {photos.map((photo) => (
          <PhotoFigure
            key={photo.file ?? photo.remote_url}
            signum={signum}
            photo={photo}
            version={version}
          />
        ))}
      </div>
      <div className="inscription-carousel-controls">
        <button type="button" aria-label="Previous photo" onClick={() => show(index - 1)}>
          ‹
        </button>
        <span className="inscription-carousel-count" aria-live="polite">
          {index + 1} of {count}
        </span>
        <button type="button" aria-label="Next photo" onClick={() => show(index + 1)}>
          ›
        </button>
      </div>
    </div>
  );
}

export function InscriptionPhotoSection({
  signum,
  entry,
  version,
}: {
  signum: string;
  entry: InscriptionPhotoEntry | null;
  version?: string;
}) {
  const linkUrl = entry?.link ? safeHttpsUrl(entry.link.url) : null;
  if (!entry || (entry.photos.length === 0 && !linkUrl)) return null;
  return (
    <section className="card inscription-photo-card" aria-label="Photos">
      <h2 className="section-heading">Photos</h2>
      {entry.photos.length > 1 ? (
        <PhotoCarousel
          key={entry.signum}
          signum={signum}
          photos={entry.photos}
          version={version}
        />
      ) : entry.photos.length === 1 ? (
        <PhotoFigure signum={signum} photo={entry.photos[0]} version={version} />
      ) : (
        <p className="inscription-photo-link">
          We have no openly licensed photo of this find.{" "}
          <a href={linkUrl!} target="_blank" rel="noreferrer">
            See its pictures at {entry.link!.label}
          </a>
        </p>
      )}
    </section>
  );
}

/** How long a page may wait for the photo list before it is drawn without photos. */
const PHOTO_WAIT_MS = 800;

export function useInscriptionPhotos(id: string | null): {
  ready: boolean;
  entry: InscriptionPhotoEntry | null;
  version?: string;
} {
  const peeked = id ? photoLoader.peekEntry(id) : null;
  const [loaded, setLoaded] = useState<{
    id: string;
    entry: InscriptionPhotoEntry | null;
    version?: string;
  } | null>(() =>
    id && peeked?.hit ? { id, entry: peeked.entry, version: peeked.version } : null,
  );

  useEffect(() => {
    if (!id) return;
    const cached = photoLoader.peekEntry(id);
    if (cached.hit) return;
    let active = true;
    const timer = window.setTimeout(() => setLoaded({ id, entry: null }), PHOTO_WAIT_MS);
    void Promise.all([photoLoader.loadMeta(), photoLoader.loadEntry(id)]).then(([meta, entry]) => {
      window.clearTimeout(timer);
      if (active) setLoaded({ id, entry, version: meta?.version });
    });
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [id]);

  if (id && peeked?.hit) {
    return { ready: true, entry: peeked.entry, version: peeked.version };
  }
  const current = loaded?.id === id ? loaded : null;
  return { ready: current !== null, entry: current?.entry ?? null, version: current?.version };
}
