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
/** Plots within 15 m of the approximate traced street-centerline boundary are flagged borderline. */
export const ZONE_BORDERLINE_BUFFER_M = 15.0;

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
  let minDistToBoundaryM = Infinity;
  for (const pt of sampleEdgeMidpointsAndVertices(plotLocal)) {
    const dist = pointToRingBoundaryDistM(pt, zoneLocal);
    if (dist < minDistToBoundaryM) minDistToBoundaryM = dist;
    if (!pointInRing(pt, zoneLocal)) {
      if (dist > maxProtrusionM) maxProtrusionM = dist;
    }
  }
  if (!Number.isFinite(minDistToBoundaryM)) minDistToBoundaryM = 0;

  const sourceLabel =
    'Approximate ย.10-8 boundary (Royal Gazette B.E. 2556 p. 173 schedule traced via OSM ODbL-1.0 street centerlines)';

  if (insideAreaSqm <= 0.1) {
    return {
      status: 'OUTSIDE',
      insideAreaSqm: 0,
      outsideAreaSqm: plotAreaSqm,
      maxProtrusionM,
      minDistToBoundaryM,
      isApproximate: true,
      detail: `Plot lies outside the approximate ย.10-8 boundary (${plotAreaSqm.toFixed(1)} m² outside). V1 supports ย.10-8 only.`,
      sourceLabel,
    };
  }

  if (
    outsideAreaSqm <= ZONE_OUTSIDE_AREA_TOLERANCE_SQM &&
    maxProtrusionM <= ZONE_PROTRUSION_TOLERANCE_M
  ) {
    if (minDistToBoundaryM <= ZONE_BORDERLINE_BUFFER_M) {
      return {
        status: 'BORDERLINE',
        insideAreaSqm: plotAreaSqm,
        outsideAreaSqm,
        maxProtrusionM,
        minDistToBoundaryM,
        isApproximate: true,
        detail: `Plot is within ${minDistToBoundaryM.toFixed(1)} m of the approximate ย.10-8 street-centerline boundary (≤ ${ZONE_BORDERLINE_BUFFER_M} m buffer) — verify against official BMA zoning map before relying on ย.10-8 rules.`,
        sourceLabel,
      };
    }

    return {
      status: 'INSIDE',
      insideAreaSqm: plotAreaSqm,
      outsideAreaSqm,
      maxProtrusionM,
      minDistToBoundaryM,
      isApproximate: true,
      detail: `Plot lies inside the approximate ย.10-8 boundary (${minDistToBoundaryM.toFixed(1)} m clear of boundary; outside sliver ${outsideAreaSqm.toFixed(2)} m² ≤ ${ZONE_OUTSIDE_AREA_TOLERANCE_SQM} m²).`,
      sourceLabel,
    };
  }

  return {
    status: 'CROSS_BOUNDARY',
    insideAreaSqm,
    outsideAreaSqm,
    maxProtrusionM,
    minDistToBoundaryM,
    isApproximate: true,
    detail: `Plot crosses the approximate ย.10-8 boundary (${insideAreaSqm.toFixed(1)} m² inside, ${outsideAreaSqm.toFixed(1)} m² outside, max protrusion ${maxProtrusionM.toFixed(2)} m). Split-zone sites cannot pass without BMA zoning verification.`,
    sourceLabel,
  };
}
