import {
  clipMultiPolygonToDistanceBand,
  ensureCCW,
  getLocalFrameFromFrontEdge,
  insetPolygonByEdgeSetbacks,
  multiPolygonAreaSqm,
} from './geometry';
import {
  compute2to1HeightCeilingM,
  computeClause50FrontSetbackM,
  computeClause54OpeningSetbackM,
  computeClause55ClearSpaceM,
  V1_BELOW_HIGH_RISE_CAP_M,
} from './rules';
import type { EnvelopeSummary, Point2D, Polygon2D, Ring2D } from './types';

export function buildEnvelopeSummary(
  localPlotRing: Ring2D,
  facingEdgeIndices: number[],
  roadWidthM: number | null
): EnvelopeSummary {
  const open = ensureCCW(localPlotRing);
  const { origin, vDir, frontEdgeLine } = getLocalFrameFromFrontEdge(open, facingEdgeIndices);
  const facingSet = new Set(facingEdgeIndices);

  const clause50Front = computeClause50FrontSetbackM(roadWidthM);
  // Lower tier (<= 15 m): Clause 55 = 1.0 m; Upper tier (> 15 m to 22.99 m): Clause 55 = 2.0 m
  const lowerTierFrontSetbackM = Math.max(clause50Front ?? 0, computeClause55ClearSpaceM(15.0));
  const upperTierFrontSetbackM = Math.max(clause50Front ?? 0, computeClause55ClearSpaceM(V1_BELOW_HIGH_RISE_CAP_M));
  const sideRearSetbackLowerM = Math.max(computeClause54OpeningSetbackM(15.0), computeClause55ClearSpaceM(15.0));
  const sideRearSetbackUpperM = Math.max(
    computeClause54OpeningSetbackM(V1_BELOW_HIGH_RISE_CAP_M),
    computeClause55ClearSpaceM(V1_BELOW_HIGH_RISE_CAP_M)
  );

  const edgeSetbacksLower = open.map((_, idx) =>
    facingSet.has(idx) ? lowerTierFrontSetbackM : sideRearSetbackLowerM
  );
  const edgeSetbacksUpper = open.map((_, idx) =>
    facingSet.has(idx) ? upperTierFrontSetbackM : sideRearSetbackUpperM
  );

  const setbackPolygonsLower = insetPolygonByEdgeSetbacks(open, edgeSetbacksLower);
  const setbackPolygonsUpper = insetPolygonByEdgeSetbacks(open, edgeSetbacksUpper);

  // Estimate sliceable capacity & volume inside 2:1 street plane + 22.99 m V1 design cap
  let maxEnvelopeVolumeM3 = 0;
  let maxEnvelopeSliceAreaSqm = 0;

  if (roadWidthM !== null && setbackPolygonsLower.length > 0) {
    // Integrate volume via thin horizontal strips (0.5 m height steps) for exactness on any concave shape
    const dh = 0.5;
    for (let z = dh; z <= V1_BELOW_HIGH_RISE_CAP_M + 1e-6; z += dh) {
      const zMid = Math.min(z, V1_BELOW_HIGH_RISE_CAP_M);
      const activePolys = zMid <= 15.0 ? setbackPolygonsLower : setbackPolygonsUpper;
      // 2:1 plane: z <= 2*(W + d) => d >= z/2 - W
      const dReq = Math.max(0, zMid / 2.0 - roadWidthM);
      const clipped = clipMultiPolygonToDistanceBand(activePolys, origin, vDir, dReq, 5000);
      maxEnvelopeVolumeM3 += multiPolygonAreaSqm(clipped) * dh;
    }

    // Slice hypothetical 3.2 m typical floor levels at top elevations (3.6, 6.6, 9.6, 12.6, 15.6, 18.6, 21.6)
    const sliceTops = [3.6, 6.6, 9.6, 12.6, 15.6, 18.6, 21.6];
    for (const zTop of sliceTops) {
      const activePolys = zTop <= 15.0 ? setbackPolygonsLower : setbackPolygonsUpper;
      const dReq = Math.max(0, zTop / 2.0 - roadWidthM);
      const clipped = clipMultiPolygonToDistanceBand(activePolys, origin, vDir, dReq, 5000);
      maxEnvelopeSliceAreaSqm += multiPolygonAreaSqm(clipped);
    }
  } else if (roadWidthM === null) {
    // Unknown road width: cannot verify 2:1 street plane; leave volumetric/slice numbers at 0
    maxEnvelopeVolumeM3 = 0;
    maxEnvelopeSliceAreaSqm = 0;
  }

  return {
    scenarioRoadWidthM: roadWidthM,
    v1HeightCapM: V1_BELOW_HIGH_RISE_CAP_M,
    clause50FrontSetbackM: clause50Front,
    lowerTierFrontSetbackM,
    upperTierFrontSetbackM,
    sideRearSetbackLowerM,
    sideRearSetbackUpperM,
    setbackPolygonsLower,
    setbackPolygonsUpper,
    maxEnvelopeVolumeM3,
    maxEnvelopeSliceAreaSqm,
    frontEdgeLine,
    inwardUnitNormal: vDir,
    simplifiedPlaneAssumptions: [
      '2:1 street height plane h(d) ≤ 2 × (roadWidth + d) assumes a straight facing public road, aligned opposite boundary, and flat datum.',
      '22.99 m ceiling represents the V1 below-high-rise design cap (< 23 m MR 33 threshold), not a site-wide statutory height limit.',
      'Clause 55 (2.0 m clear space for buildings > 15 m) is modeled conservatively from ground level for concepts exceeding 15 m.',
    ],
  };
}

/**
 * Splits a 2D polygon along the 2:1 plane break line (where 2*(W+d) == capHeightM)
 * so the Three.js mesh builder can render exact sloped vs plateau roof triangles.
 */
export function partitionSetbackForSlopedRoof(
  polys: Polygon2D[],
  origin: Point2D,
  vDir: Point2D,
  roadWidthM: number,
  capHeightM: number
): { slopedPolys: Polygon2D[]; flatPolys: Polygon2D[] } {
  const dBreak = Math.max(0, capHeightM / 2.0 - roadWidthM);
  const slopedPolys = clipMultiPolygonToDistanceBand(polys, origin, vDir, -100, dBreak);
  const flatPolys = clipMultiPolygonToDistanceBand(polys, origin, vDir, dBreak, 5000);
  return { slopedPolys, flatPolys };
}

export { compute2to1HeightCeilingM };
