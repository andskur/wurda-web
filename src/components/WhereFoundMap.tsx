import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useWurda } from "../context/WurdaContext";
import { buildInscriptionsUrl } from "../lib/inscriptionsFilter";
import { formatSummaryFindPlace, inscriptionHref } from "../lib/inscriptionsFormat";
import { groupIntoSpots, spotKeyForCoords, type MapSpot } from "../lib/mapCluster";
import {
  formatPlaceLabel,
  loadMapOutline,
  loadMapPoints,
  resolveInscriptionPoint,
  type MapOutlineFile,
  type MapPointsFile,
  type ResolvedInscriptionPoint,
} from "../lib/mapData";
import { defaultThumbKindFor } from "../lib/inscriptionsFacets";
import { findNearbyInscriptions } from "../lib/mapNearby";
import type { PhotoListSets } from "../lib/photos";
import { useInscriptionsFacets } from "../lib/useInscriptionsFacets";
import type { InscriptionResult, InscriptionSummary } from "../wasm/pkg/web/types";
import { InscriptionsMap } from "./InscriptionsMap";
import { InscriptionThumb } from "./InscriptionThumb";

export interface WhereFoundMapProps {
  inscription: InscriptionResult;
  allInscriptions: readonly InscriptionSummary[] | null;
  photoList: PhotoListSets | null;
  photoListReady?: boolean;
}

export default function WhereFoundMap({
  inscription,
  allInscriptions,
  photoList,
  photoListReady = true,
}: WhereFoundMapProps) {
  const navigate = useNavigate();
  const { status, client, inscriptionsRevision } = useWurda();

  const [outline, setOutline] = useState<MapOutlineFile | null>(null);
  const [pointsData, setPointsData] = useState<MapPointsFile | null>(null);
  const [localList, setLocalList] = useState<readonly InscriptionSummary[] | null>(null);
  const [loaded, setLoaded] = useState(false);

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
    if (allInscriptions && allInscriptions.length > 0) return;
    if (status !== "ready" || !client) return;
    let active = true;
    client
      .inscriptions()
      .then((env) => {
        if (active && env.ok) setLocalList(env.result.inscriptions);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [allInscriptions, client, inscriptionsRevision, status]);

  const pool = allInscriptions && allInscriptions.length > 0 ? allInscriptions : localList;

  const { selfPoint, spots, nearby, fitBounds } = useMemo(() => {
    if (!pointsData) {
      return { selfPoint: null, spots: [] as MapSpot[], nearby: [], fitBounds: null };
    }
    const selfPt = resolveInscriptionPoint(
      { id: inscription.id, find_place: inscription.object.find_place },
      pointsData,
    );
    if (!selfPt) {
      return { selfPoint: null, spots: [] as MapSpot[], nearby: [], fitBounds: null };
    }

    const pointsById = new Map<string, ResolvedInscriptionPoint>();
    const candidates = pool ?? [];
    const others: InscriptionSummary[] = [];

    for (const ins of candidates) {
      if (ins.id === inscription.id) continue;
      const pt = resolveInscriptionPoint(ins, pointsData);
      if (!pt) continue;
      pointsById.set(ins.id, pt);
      others.push(ins);
    }

    const otherSpots = groupIntoSpots([], others, pointsById);

    const selfKey = spotKeyForCoords(selfPt.lat, selfPt.lon);
    const selfSpot: MapSpot = {
      key: selfKey,
      lat: selfPt.lat,
      lon: selfPt.lon,
      x: selfPt.x,
      y: selfPt.y,
      placeLabel: formatPlaceLabel({ find_place: inscription.object.find_place }),
      activeIds: [inscription.id],
      earlierIds: [],
      hasPlacedByHand: selfPt.origin === 2,
      allPlacedByHand: selfPt.origin === 2,
      hasPlacedBySite: selfPt.origin === 3,
      allPlacedBySite: selfPt.origin === 3,
    };

    const allSpots = [...otherSpots, selfSpot];
    const nearbyItems = findNearbyInscriptions(inscription.id, selfPt, candidates, pointsById, 4);
    const bounds = {
      minX: selfPt.x - 160,
      maxX: selfPt.x + 160,
      minY: selfPt.y - 120,
      maxY: selfPt.y + 120,
    };

    return { selfPoint: selfPt, spots: allSpots, nearby: nearbyItems, fitBounds: bounds };
  }, [inscription, pointsData, pool]);

  const hasNearby = nearby.length > 0;
  const { facets, ready: facetsReady } = useInscriptionsFacets(hasNearby);
  const thumbReady = photoListReady && facetsReady;

  if (!loaded || !outline || !pointsData || !selfPoint || !fitBounds) {
    return null;
  }

  const fullMapHref = buildInscriptionsUrl("all", "all", { view: "map" });

  return (
    <section className="card where-found-card" aria-label="Where it was found">
      <div className="where-found-head">
        <h2 className="section-heading">Where it was found</h2>
        <Link to={fullMapHref} className="btn-secondary word-map-open-btn">
          Open the map
        </Link>
      </div>
      <div className="where-found-grid">
        <div>
          <div className="where-found-frame">
            <InscriptionsMap
              mode="mini"
              outline={outline}
              spots={spots}
              fitBounds={fitBounds}
              fitTrigger={1}
              selectedSpotKey={spotKeyForCoords(selfPoint.lat, selfPoint.lon)}
              minSpan={260}
              paddingPx={20}
              ariaLabel={`Map showing where ${inscription.signum} was found. Activate to open the full map.`}
              onOpenFullMap={() => navigate(fullMapHref)}
            />
          </div>
          {selfPoint.origin === 2 && (
            <p className="map-find-approx where-found-approx">placed by village or parish</p>
          )}
          {selfPoint.origin === 3 && (
            <p className="map-find-approx where-found-approx">placed by town or site</p>
          )}
        </div>

        {nearby.length > 0 && (
          <div className="nearby-finds-wrap">
            <h3 className="nearby-finds-heading">Finds nearby</h3>
            <ul className="nearby-finds-list">
              {nearby.map(({ inscription: near, point: nearPt }) => {
                const place = formatSummaryFindPlace(near.signum, near.find_place);
                const hasThumb = Boolean(photoList?.withThumb.has(near.id));
                const hasPhoto = Boolean(photoList?.withPhoto.has(near.id));
                return (
                  <li key={near.id}>
                    <Link to={inscriptionHref(near.id)} className="nearby-find-row">
                      <InscriptionThumb
                        inscriptionId={near.id}
                        hasThumb={hasThumb}
                        defaultKind={defaultThumbKindFor(facets, near.id)}
                        ready={thumbReady}
                        version={photoList?.version}
                        size={48}
                      />
                      <div className="map-find-main">
                        <div className="map-find-signum">
                          {near.signum}
                          {hasPhoto && <span className="sr-only">, has a photo</span>}
                        </div>
                        {place && <div className="map-find-meta">{place}</div>}
                        {nearPt.origin === 2 && (
                          <div className="map-find-approx">placed by village or parish</div>
                        )}
                        {nearPt.origin === 3 && (
                          <div className="map-find-approx">placed by town or site</div>
                        )}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
