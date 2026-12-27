import { useEffect, useState } from "react";

import { photoLoader, type PhotoIndexMeta } from "../lib/photos";

const SOURCES = [
  { name: "Swedish National Heritage Board (Riksantikvarieämbetet)", url: "https://www.raa.se/" },
  { name: "National Museum of Denmark (Nationalmuseet)", url: "https://samlinger.natmus.dk/" },
  { name: "Swedish History Museum (Historiska museet)", url: "https://samlingar.shm.se/" },
  { name: "Wikimedia Commons", url: "https://commons.wikimedia.org/" },
];

/** Shown only in builds that carry the photo collection. */
export function PhotoSources() {
  const [meta, setMeta] = useState<PhotoIndexMeta | null>(null);

  useEffect(() => {
    let active = true;
    void photoLoader.loadMeta().then((loaded) => {
      if (active) setMeta(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!meta || meta.counts.photos === 0) return null;
  return (
    <section className="card" aria-label="Inscription photos">
      <h2 className="section-heading">Inscription photos</h2>
      <p className="licences-note">
        {meta.counts.photos.toLocaleString("en")} photos of{" "}
        {meta.counts.inscriptions_with_photos.toLocaleString("en")} inscriptions. Each one is in the
        public domain or has an open Creative Commons licence, and its page names the photographer,
        the licence and the source. The photos were resized, and some were cropped. A few small ones from
        Wikimedia Commons are loaded from Wikimedia&apos;s servers when you open a page that shows them,
        so Wikimedia then receives your IP address.{" "}
        <a href="/photos/CREDITS.md" target="_blank" rel="noreferrer">
          All photo credits
        </a>
      </p>
      <ul className="licences-list">
        {SOURCES.map((source) => (
          <li key={source.url} className="licences-item">
            <a href={source.url} target="_blank" rel="noreferrer" className="licences-name">
              {source.name}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
