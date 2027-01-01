import { useEffect, useState } from "react";

import { useWurda } from "../context/WurdaContext";
import {
  loadInscriptionsFacets,
  peekInscriptionsFacets,
  type InscriptionsFacetsFile,
} from "./inscriptionsFacets";

export function useInscriptionsFacets(enabled = true): {
  facets: InscriptionsFacetsFile | null;
  ready: boolean;
} {
  const { status, meta } = useWurda();
  const facetsFile = meta?.packMeta.inscriptionsFacets ?? null;
  const [state, setState] = useState<{
    file: string;
    data: InscriptionsFacetsFile | null;
  } | null>(() => {
    if (!facetsFile) return null;
    const peeked = peekInscriptionsFacets(facetsFile);
    return peeked ? { file: facetsFile, data: peeked.data } : null;
  });

  useEffect(() => {
    if (!enabled || !facetsFile) return;
    let active = true;
    void loadInscriptionsFacets(facetsFile).then((loaded) => {
      if (!active) return;
      setState({ file: facetsFile, data: loaded });
    });
    return () => {
      active = false;
    };
  }, [enabled, facetsFile]);

  if (!enabled) return { facets: null, ready: false };
  if (!facetsFile) return { facets: null, ready: status === "ready" };
  if (state?.file === facetsFile) return { facets: state.data, ready: true };
  const peeked = peekInscriptionsFacets(facetsFile);
  if (peeked) return { facets: peeked.data, ready: true };
  return { facets: null, ready: false };
}
