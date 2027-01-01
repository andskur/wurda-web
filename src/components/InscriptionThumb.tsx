import { useState } from "react";

import type { DefaultThumbKind } from "../lib/inscriptionsFacets";
import { thumbSrc } from "../lib/photos";
import "../styles/inscription-thumb.css";

export interface InscriptionThumbProps {
  inscriptionId: string;
  hasThumb: boolean;
  defaultKind?: DefaultThumbKind;
  ready?: boolean;
  version?: string;
  size: 48 | 56;
  className?: string;
}

/**
 * Quiet square thumbnail for inscription rows. Shows the empty surface tile
 * while data or a photo is loading so nothing flashes, and shows the matching
 * default vector drawing when no local thumbnail exists or if loading fails.
 * Decorative for screen readers; the row label states when a photo is available.
 */
export function InscriptionThumb({
  inscriptionId,
  hasThumb,
  defaultKind = "other",
  ready = true,
  version,
  size,
  className,
}: InscriptionThumbProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = hasThumb ? thumbSrc(inscriptionId, version) : null;
  const showImg = Boolean(src) && failedSrc !== src;
  const showDefault = !showImg && ready;
  const classes = [
    "inscription-thumb",
    showDefault ? "inscription-thumb-default" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span
      className={classes}
      data-default-kind={showDefault ? defaultKind : undefined}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {showImg && (
        <img
          src={src!}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          className="inscription-thumb-img"
          onError={() => setFailedSrc(src)}
        />
      )}
    </span>
  );
}
