import { useEffect, useState } from "react";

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

function PhotoFigure({ signum, photo }: { signum: string; photo: InscriptionPhoto }) {
  const src = photoSrc(photo);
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

export function InscriptionPhotoSection({
  signum,
  entry,
}: {
  signum: string;
  entry: InscriptionPhotoEntry | null;
}) {
  const linkUrl = entry?.link ? safeHttpsUrl(entry.link.url) : null;
  if (!entry || (entry.photos.length === 0 && !linkUrl)) return null;
  return (
    <section className="card inscription-photo-card" aria-label="Photos">
      <h2 className="section-heading">Photos</h2>
      {entry.photos.length > 0 ? (
        <div className="inscription-photos">
          {entry.photos.map((photo) => (
            <PhotoFigure key={photo.file ?? photo.remote_url} signum={signum} photo={photo} />
          ))}
        </div>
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
} {
  const [loaded, setLoaded] = useState<{ id: string; entry: InscriptionPhotoEntry | null } | null>(
    null,
  );

  useEffect(() => {
    if (!id) return;
    let active = true;
    const timer = window.setTimeout(() => setLoaded({ id, entry: null }), PHOTO_WAIT_MS);
    void photoLoader.loadEntry(id).then((entry) => {
      window.clearTimeout(timer);
      if (active) setLoaded({ id, entry });
    });
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [id]);

  const current = loaded?.id === id ? loaded : null;
  return { ready: current !== null, entry: current?.entry ?? null };
}
