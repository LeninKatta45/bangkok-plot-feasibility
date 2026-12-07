import { ensureCCW, lonLatToLocal, pointToSegmentDistM } from './geometry';
import type {
  LonLat,
  NamedRoadOption,
  Point2D,
  Ring2D,
  RoadEdgeAlignment,
  RoadSetupAssessment,
} from './types';

const MAX_PLAUSIBLE_ROAD_DIST_M = 28.0;
const MIN_PARALLEL_ABS_DOT = 0.7;

function closestPointOnSegment(p: Point2D, a: Point2D, b: Point2D): { pt: Point2D; dist: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-12) {
    return { pt: a, dist: Math.hypot(p[0] - a[0], p[1] - a[1]) };
  }
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  const pt: Point2D = [a[0] + t * dx, a[1] + t * dy];
  return { pt, dist: Math.hypot(p[0] - pt[0], p[1] - pt[1]) };
}

/**
 * Checks whether the selected named mapped road plausibly runs along the outward
 * side of each selected facing plot edge (distance <= 28 m, roughly parallel, outward side).
 */
export function evaluateRoadEdgeAlignment(
  ccwLocalRing: Ring2D,
  facingEdgeIndices: number[],
  selectedRoad: NamedRoadOption | null,
  originLonLat: LonLat,
  displayEdgeNumbers?: number[]
): RoadEdgeAlignment {
  if (!selectedRoad || selectedRoad.source === 'UNRESOLVED') {
    return {
      aligned: false,
      minDistanceM: null,
      reason:
        'Road not listed / unknown — no facing road is assumed. Road-dependent setbacks, 2:1 height plane, and the 3D envelope require site verification.',
    };
  }
  if (facingEdgeIndices.length === 0 || ccwLocalRing.length < 3) {
    return {
      aligned: false,
      minDistanceM: null,
      reason: 'No plot frontage edge selected.',
    };
  }

  const open = ensureCCW(ccwLocalRing);
  const segments = (selectedRoad.segments.length > 0 ? selectedRoad.segments : [selectedRoad.coordinates])
    .filter((s) => s.length >= 2)
    .map((s) => s.map((pt) => lonLatToLocal(pt, originLonLat)));

  if (segments.length === 0) {
    return {
      aligned: false,
      minDistanceM: null,
      reason: `Mapped road "${selectedRoad.name}" has no polyline geometry.`,
    };
  }

  let worstEdgeDist = 0;
  for (let i = 0; i < facingEdgeIndices.length; i++) {
    const rawIdx = facingEdgeIndices[i];
    const idx = ((rawIdx % open.length) + open.length) % open.length;
    const edgeNum = displayEdgeNumbers?.[i] ?? idx + 1;
    const a = open[idx];
    const b = open[(idx + 1) % open.length];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const elen = Math.hypot(ex, ey) || 1;
    const edgeDir: Point2D = [ex / elen, ey / elen];
    // For CCW ring, outward normal is [edgeDir[1], -edgeDir[0]]
    const outNormal: Point2D = [edgeDir[1], -edgeDir[0]];
    const mid: Point2D = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

    let bestAlignedDist = Infinity;
    let bestAnyDist = Infinity;
    let bestSideDot = -Infinity;
    let bestParallelDot = 0;

    for (const segPts of segments) {
      for (let k = 0; k < segPts.length - 1; k++) {
        const r0 = segPts[k];
        const r1 = segPts[k + 1];
        const rx = r1[0] - r0[0];
        const ry = r1[1] - r0[1];
        const rlen = Math.hypot(rx, ry);
        if (rlen < 1e-6) continue;
        const roadDir: Point2D = [rx / rlen, ry / rlen];

        const { pt, dist } = closestPointOnSegment(mid, r0, r1);
        const edgeDist = Math.min(dist, pointToSegmentDistM(pt, a, b));
        const sideDot = (pt[0] - mid[0]) * outNormal[0] + (pt[1] - mid[1]) * outNormal[1];
        const parallelDot = Math.abs(edgeDir[0] * roadDir[0] + edgeDir[1] * roadDir[1]);

        if (edgeDist < bestAnyDist) {
          bestAnyDist = edgeDist;
          bestSideDot = sideDot;
          bestParallelDot = parallelDot;
        }
        if (
          edgeDist <= MAX_PLAUSIBLE_ROAD_DIST_M &&
          sideDot > 0.5 &&
          parallelDot >= MIN_PARALLEL_ABS_DOT &&
          edgeDist < bestAlignedDist
        ) {
          bestAlignedDist = edgeDist;
        }
      }
    }

    if (!Number.isFinite(bestAlignedDist)) {
      let reason: string;
      if (bestAnyDist > MAX_PLAUSIBLE_ROAD_DIST_M) {
        const distLabel = Number.isFinite(bestAnyDist)
          ? `${bestAnyDist < 28.5 ? bestAnyDist.toFixed(1) : Math.round(bestAnyDist)} m`
          : 'an unknown distance';
        reason = `${selectedRoad.name} is too far from Edge #${edgeNum} to model this frontage (${distLabel} to the mapped centerline). Select the road directly alongside the plot. If it isn't listed, choose 'Road not listed / unknown'.`;
      } else if (bestSideDot <= 0.5) {
        reason = `${selectedRoad.name} lies behind or inside Edge #${edgeNum} rather than on its outward side. Check the highlighted plot edge or choose 'Road not listed / unknown'.`;
      } else {
        reason = `${selectedRoad.name} meets Edge #${edgeNum} at an angle (|cos θ|=${bestParallelDot.toFixed(2)}) rather than running alongside it. Select the edge parallel to the road or choose 'Road not listed / unknown'.`;
      }
      return {
        aligned: false,
        minDistanceM: Number.isFinite(bestAnyDist) ? bestAnyDist : null,
        reason,
      };
    }

    if (bestAlignedDist > worstEdgeDist) worstEdgeDist = bestAlignedDist;
  }

  return {
    aligned: true,
    minDistanceM: worstEdgeDist,
    reason: `Selected road "${selectedRoad.name}" aligns on the outward side of facing edge(s) (~${worstEdgeDist.toFixed(1)} m to OSM centerline; legal ROW still unverified).`,
  };
}

/**
 * Single shared road-setup assessment used consistently across the checklist,
 * floor table, and 3D envelope.
 */
export function buildRoadSetupAssessment(
  alignment: RoadEdgeAlignment,
  roadWidthM: number | null,
  facingEdgeIndices: number[],
  cornerConditionUnresolved: boolean
): RoadSetupAssessment {
  const cornerUnresolved = cornerConditionUnresolved || facingEdgeIndices.length > 1;
  if (roadWidthM === null) {
    return {
      roadSetupResolved: false,
      roadWidthM: null,
      aligned: alignment.aligned,
      cornerUnresolved,
      minDistanceM: alignment.minDistanceM,
      reason: 'Road width is unknown/unverified — road-dependent setbacks, 2:1 height plane, and envelope cannot be resolved.',
    };
  }
  if (!alignment.aligned) {
    return {
      roadSetupResolved: false,
      roadWidthM,
      aligned: false,
      cornerUnresolved,
      minDistanceM: alignment.minDistanceM,
      reason: alignment.reason,
    };
  }
  if (cornerUnresolved) {
    return {
      roadSetupResolved: false,
      roadWidthM,
      aligned: true,
      cornerUnresolved: true,
      minDistanceM: alignment.minDistanceM,
      reason:
        facingEdgeIndices.length > 1
          ? 'Multiple facing plot edges selected (corner / multi-frontage) — simplified single-road 2:1 plane and setbacks require verification.'
          : 'Corner / opposite road boundary marked unresolved — simplified single-road 2:1 plane and setbacks require verification.',
    };
  }
  return {
    roadSetupResolved: true,
    roadWidthM,
    aligned: true,
    cornerUnresolved: false,
    minDistanceM: alignment.minDistanceM,
    reason: alignment.reason,
  };
}
