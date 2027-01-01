import { useEffect, useState } from "react";

import { useWurda } from "../context/WurdaContext";

export type DefaultThumbKind = "stone" | "wood" | "metal" | "other";

const DEFAULT_THUMB_KINDS = new Set<string>(["stone", "wood", "metal", "other"]);

export interface InscriptionsThumbsFile {
  format: 1;
  kinds: string[];
  entries: Record<string, number>;
}

export function defaultThumbKindFor(
  thumbs: InscriptionsThumbsFile | null,
  inscriptionId: string,
): DefaultThumbKind {
  if (!thumbs?.kinds || !Object.hasOwn(thumbs.entries, inscriptionId)) return "other";
  const idx = thumbs.entries[inscriptionId];
  const kind = typeof idx === "number" ? thumbs.kinds[idx] : undefined;
  return kind && DEFAULT_THUMB_KINDS.has(kind) ? (kind as DefaultThumbKind) : "other";
}

const thumbsCache = new Map<string, Promise<InscriptionsThumbsFile | null>>();
const thumbsValueCache = new Map<string, InscriptionsThumbsFile>();

export function peekInscriptionsThumbs(
  fileName: string,
): { loaded: true; data: InscriptionsThumbsFile } | null {
  const data = thumbsValueCache.get(fileName);
  return data ? { loaded: true, data } : null;
}

export function loadInscriptionsThumbs(
  fileName: string,
  fetchImpl: typeof fetch = fetch,
): Promise<InscriptionsThumbsFile | null> {
  const existing = thumbsCache.get(fileName);
  if (existing) return existing;
  const url = `/packs/${encodeURIComponent(fileName)}`;
  const promise = fetchImpl(url)
    .then(async (res) => {
      if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) {
        thumbsCache.delete(fileName);
        return null;
      }
      const data = (await res.json()) as Partial<InscriptionsThumbsFile>;
      if (
        !data ||
        data.format !== 1 ||
        !Array.isArray(data.kinds) ||
        !data.entries ||
        typeof data.entries !== "object"
      ) {
        thumbsCache.delete(fileName);
        return null;
      }
      const resolved = data as InscriptionsThumbsFile;
      thumbsValueCache.set(fileName, resolved);
      return resolved;
    })
    .catch(() => {
      thumbsCache.delete(fileName);
      return null;
    });
  thumbsCache.set(fileName, promise);
  return promise;
}

export function useDefaultThumbs(enabled = true): {
  thumbs: InscriptionsThumbsFile | null;
  ready: boolean;
} {
  const { status, meta } = useWurda();
  const thumbsFile = meta?.packMeta.inscriptionsThumbs ?? null;
  const [state, setState] = useState<{
    file: string;
    data: InscriptionsThumbsFile | null;
  } | null>(() => {
    if (!thumbsFile) return null;
    const peeked = peekInscriptionsThumbs(thumbsFile);
    return peeked ? { file: thumbsFile, data: peeked.data } : null;
  });

  useEffect(() => {
    if (!enabled || !thumbsFile) return;
    let active = true;
    void loadInscriptionsThumbs(thumbsFile).then((loaded) => {
      if (!active) return;
      setState({ file: thumbsFile, data: loaded });
    });
    return () => {
      active = false;
    };
  }, [enabled, thumbsFile]);

  if (!enabled) return { thumbs: null, ready: false };
  if (!thumbsFile) return { thumbs: null, ready: status === "ready" };
  if (state?.file === thumbsFile) return { thumbs: state.data, ready: true };
  const peeked = peekInscriptionsThumbs(thumbsFile);
  if (peeked) return { thumbs: peeked.data, ready: true };
  return { thumbs: null, ready: false };
}

export function resetInscriptionsThumbsCacheForTests(): void {
  thumbsCache.clear();
  thumbsValueCache.clear();
}
