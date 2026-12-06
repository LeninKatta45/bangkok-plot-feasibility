import y108Boundary from '../data/y10_8_boundary_odbl.json';
import {
  ensureCCW,
  intersectPolys,
  lonLatToLocal,
  multiPolygonAreaSqm,
  pointInRing,
  pointToRingBoundaryDistM,
  ringAreaSqm,
} from './geometry';
import type { LonLat, Point2D, Ring2D, ZoneCheckResult } from './types';

/**
 * Strict geometry tolerance for zone containment (replaces blanket percentage ratios
 * so real boundary crossings on large plots cannot silently pass).
 */
export const ZONE_OUTSIDE_AREA_TOLERANCE_SQM = 0.5;
export const ZONE_PROTRUSION_TOLERANCE_M = 0.1;

function sampleEdgeMidpointsAndVertices(ring: Ring2D): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    pts.push(a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  }
  return pts;
}

export function checkZoneContainment(
  plotRingLonLat: LonLat[],
  originLonLat: LonLat
): ZoneCheckResult {
  const plotLocal = ensureCCW(plotRingLonLat.map((p) => lonLatToLocal(p, originLonLat)));
  const zoneLocal = ensureCCW(
    (y108Boundary.ringLonLat as LonLat[]).map((p) => lonLatToLocal(p, originLonLat))
  );

  const plotAreaSqm = ringAreaSqm(plotLocal);
  const overlap = intersectPolys([[plotLocal]], [[zoneLocal]]);
  const insideAreaSqm = multiPolygonAreaSqm(overlap);
  const outsideAreaSqm = Math.max(0, plotAreaSqm - insideAreaSqm);

  let maxProtrusionM = 0;
  for (const pt of sampleEdgeMidpointsAndVertices(plotLocal)) {
    if (!pointInRing(pt, zoneLocal)) {
      const dist = pointToRingBoundaryDistM(pt, zoneLocal);
      if (dist > maxProtrusionM) maxProtrusionM = dist;
    }
  }

  const sourceLabel =
    'Royal Gazette B.E. 2556 p. 173 boundary schedule traced via OSM ODbL-1.0 street centerlines';

  if (insideAreaSqm <= 0.1) {
    return {
      status: 'OUTSIDE',
      insideAreaSqm: 0,
      outsideAreaSqm: plotAreaSqm,
      maxProtrusionM,
      detail: `Plot lies outside supported zone ย.10-8 (${plotAreaSqm.toFixed(1)} m² outside). V1 supports ย.10-8 only.`,
      sourceLabel,
    };
  }

  if (
    outsideAreaSqm <= ZONE_OUTSIDE_AREA_TOLERANCE_SQM &&
    maxProtrusionM <= ZONE_PROTRUSION_TOLERANCE_M
  ) {
    return {
      status: 'INSIDE',
      insideAreaSqm: plotAreaSqm,
      outsideAreaSqm,
      maxProtrusionM,
      detail: `Plot lies inside ย.10-8 (outside sliver ${outsideAreaSqm.toFixed(2)} m² ≤ ${ZONE_OUTSIDE_AREA_TOLERANCE_SQM} m², protrusion ${maxProtrusionM.toFixed(2)} m ≤ ${ZONE_PROTRUSION_TOLERANCE_M} m).`,
      sourceLabel,
    };
  }

  return {
    status: 'CROSS_BOUNDARY',
    insideAreaSqm,
    outsideAreaSqm,
    maxProtrusionM,
    detail: `Plot crosses the ย.10-8 boundary (${insideAreaSqm.toFixed(1)} m² inside, ${outsideAreaSqm.toFixed(1)} m² outside, max protrusion ${maxProtrusionM.toFixed(2)} m). Split-zone sites cannot pass without BMA zoning verification.`,
    sourceLabel,
  };
}
