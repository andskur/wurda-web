import type { InscriptionSummary } from "../wasm/pkg/web/types";
import type { ResolvedInscriptionPoint } from "./mapData";

export interface NearbyFind {
  inscription: InscriptionSummary;
  point: ResolvedInscriptionPoint;
}

/**
 * Return up to `limit` mapped inscriptions closest to `selfPoint` in projected space,
 * excluding `selfId` and any record without a resolved point. Distances are intentionally
 * omitted from the UI because many points stand for a parish rather than an exact spot.
 */
export function findNearbyInscriptions(
  selfId: string,
  selfPoint: ResolvedInscriptionPoint | null,
  candidates: readonly InscriptionSummary[],
  pointsById: ReadonlyMap<string, ResolvedInscriptionPoint>,
  limit = 4,
): NearbyFind[] {
  if (!selfPoint || limit <= 0) return [];
  const ranked: Array<{ distSq: number; find: NearbyFind }> = [];
  for (const ins of candidates) {
    if (ins.id === selfId) continue;
    if (ins.find_place.unknown_provenance) continue;
    const pt = pointsById.get(ins.id);
    if (!pt) continue;
    const dx = pt.x - selfPoint.x;
    const dy = pt.y - selfPoint.y;
    ranked.push({ distSq: dx * dx + dy * dy, find: { inscription: ins, point: pt } });
  }
  ranked.sort((a, b) => {
    if (a.distSq !== b.distSq) return a.distSq - b.distSq;
    return a.find.inscription.signum.localeCompare(b.find.inscription.signum);
  });
  return ranked.slice(0, limit).map((item) => item.find);
}
