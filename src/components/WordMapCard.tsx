import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useWurda } from "../context/WurdaContext";
import { buildInscriptionsUrl } from "../lib/inscriptionsFilter";
import { groupIntoSpots } from "../lib/mapCluster";
import {
  loadMapOutline,
  loadMapPoints,
  resolveInscriptionPoint,
  type MapOutlineFile,
  type MapPointsFile,
  type ResolvedInscriptionPoint,
} from "../lib/mapData";
import { computeBounds, DEFAULT_NORDIC_BOUNDS } from "../lib/mapProjection";
import type { InscriptionSummary } from "../wasm/pkg/web/types";
import { InscriptionsMap } from "./InscriptionsMap";

export interface WordMapCardProps {
  entryId: string;
  /** Unique inscription IDs linked to this word (after any active section filters). */
  inscriptionIds: readonly string[];
  /** Total linked inscriptions displayed on the page. */
  totalInscriptions: number;
  /** True while deferred inscription packs are still downloading. */
  loadingMore?: boolean;
}

export default function WordMapCard({
  entryId,
  inscriptionIds,
  totalInscriptions,
  loadingMore = false,
}: WordMapCardProps) {
  const navigate = useNavigate();
  const { status, client, inscriptionsRevision } = useWurda();

  const [outline, setOutline] = useState<MapOutlineFile | null>(null);
  const [pointsData, setPointsData] = useState<MapPointsFile | null>(null);
  const [summaries, setSummaries] = useState<readonly InscriptionSummary[] | null>(null);
  const [loaded, setLoaded] = useState(false);

  // Lazy-load outline, points, and inscription summaries only when a carved/attested word mounts this card.
  useEffect(() => {
    let active = true;
    Promise.all([loadMapOutline(), loadMapPoints()])
      .then(([ol, pts]) => {
        if (!active) return;
        setOutline(ol);
        setPointsData(pts);
        setLoaded(true);
      })
      .catch(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (status !== "ready" || !client) return;
    let active = true;
    client
      .inscriptions()
      .then((env) => {
        if (active && env.ok) {
          setSummaries(env.result.inscriptions);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [client, inscriptionsRevision, status]);

  const { spots, mappedCount, missingCount, fitBounds } = useMemo(() => {
    if (!pointsData || !summaries) {
      return {
        spots: [],
        mappedCount: 0,
        missingCount: 0,
        fitBounds: DEFAULT_NORDIC_BOUNDS,
      };
    }
    const summaryById = new Map<string, InscriptionSummary>();
    for (const ins of summaries) {
      summaryById.set(ins.id, ins);
    }

    const uniqueIds = Array.from(new Set(inscriptionIds));
    const matched: InscriptionSummary[] = [];
    const pointsById = new Map<string, ResolvedInscriptionPoint>();
    const xyPts: { x: number; y: number }[] = [];

    for (const id of uniqueIds) {
      const ins = summaryById.get(id);
      if (!ins) continue;
      matched.push(ins);
      const pt = resolveInscriptionPoint(ins, pointsData);
      if (pt) {
        pointsById.set(id, pt);
        xyPts.push({ x: pt.x, y: pt.y });
      }
    }

    const grouped = groupIntoSpots(matched, [], pointsById);
    const mapped = pointsById.size;
    const baseTotal = Math.max(totalInscriptions, uniqueIds.length);
    const missing = loadingMore ? 0 : Math.max(0, baseTotal - mapped);
    const bounds = computeBounds(xyPts) ?? DEFAULT_NORDIC_BOUNDS;
    return { spots: grouped, mappedCount: mapped, missingCount: missing, fitBounds: bounds };
  }, [inscriptionIds, loadingMore, pointsData, summaries, totalInscriptions]);

  const fullMapHref = buildInscriptionsUrl("all", "all", { view: "map", word: entryId });

  if (!loaded || !outline || !pointsData || !summaries) return null;
  // A word without any mapped point gets no map.
  if (mappedCount === 0) return null;

  const caption =
    loadingMore || missingCount === 0
      ? `${mappedCount.toLocaleString("en-US")} ${mappedCount === 1 ? "find" : "finds"} on the map`
      : `${mappedCount.toLocaleString("en-US")} of ${Math.max(totalInscriptions, mappedCount + missingCount).toLocaleString("en-US")} finds on the map · ${missingCount.toLocaleString("en-US")} without a point`;

  return (
    <div className="word-map-card">
      <div className="word-map-frame">
        <InscriptionsMap
          mode="mini"
          outline={outline}
          spots={spots}
          fitBounds={fitBounds}
          fitTrigger={mappedCount}
          minSpan={380}
          paddingPx={24}
          ariaLabel={`Map showing ${mappedCount} ${mappedCount === 1 ? "find" : "finds"}. Activate to open the full map.`}
          onOpenFullMap={() => navigate(fullMapHref)}
        />
      </div>
      <div className="word-map-footer">
        <span className="word-map-caption">{caption}</span>
        <Link to={fullMapHref} className="btn-secondary word-map-open-btn">
          Open the map
        </Link>
      </div>
    </div>
  );
}
