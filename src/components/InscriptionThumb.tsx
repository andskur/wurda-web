import { useState } from "react";

import { thumbSrc } from "../lib/photos";

export interface InscriptionThumbProps {
  inscriptionId: string;
  hasThumb: boolean;
  version?: string;
  size: 48 | 56;
  className?: string;
}

/**
 * Quiet square thumbnail for inscription rows. Renders an empty surface tile
 * when no local thumbnail exists or if loading fails. Decorative for screen
 * readers; the row label states when a photo is available.
 */
export function InscriptionThumb({
  inscriptionId,
  hasThumb,
  version,
  size,
  className,
}: InscriptionThumbProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = hasThumb ? thumbSrc(inscriptionId, version) : null;
  const showImg = Boolean(src) && failedSrc !== src;
  const classes = className ? `inscription-thumb ${className}` : "inscription-thumb";

  return (
    <span
      className={classes}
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
