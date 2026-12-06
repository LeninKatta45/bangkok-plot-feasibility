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
import type { BuildingType, EnvelopeSummary, Point2D, Polygon2D, Ring2D, RoadSetupAssessment } from './types';

export function buildEnvelopeSummary(
  localPlotRing: Ring2D,
  facingEdgeIndices: number[],
  roadAssessment: RoadSetupAssessment,
  targetConceptHeightM: number = V1_BELOW_HIGH_RISE_CAP_M,
  buildingType: BuildingType = 'condo'
): EnvelopeSummary {
  const open = ensureCCW(localPlotRing);
  const { origin, vDir, frontEdgeLine } = getLocalFrameFromFrontEdge(open, facingEdgeIndices);
  const facingSet = new Set(facingEdgeIndices);

  const effectiveRoadWidthM = roadAssessment.roadSetupResolved ? roadAssessment.roadWidthM : null;
  const modeledForHeightOver15M = targetConceptHeightM > 15.0;
  const clause50Front = computeClause50FrontSetbackM(effectiveRoadWidthM);
  const clause55 = computeClause55ClearSpaceM(targetConceptHeightM);
  const clause54 = computeClause54OpeningSetbackM(targetConceptHeightM);

  // Uniform ground-up clearance matching the concept's total height (no wider lower tier for >15 m concepts)
  const governingFrontSetbackM = Math.max(clause50Front ?? 0, clause55);
  const sideRearSetbackM = Math.max(clause54, clause55);

  const edgeSetbacks = open.map((_, idx) =>
    facingSet.has(idx) ? governingFrontSetbackM : sideRearSetbackM
  );
  const setbackPolygons = roadAssessment.roadSetupResolved
    ? insetPolygonByEdgeSetbacks(open, edgeSetbacks)
    : [];
  const ceilingCapM = modeledForHeightOver15M ? V1_BELOW_HIGH_RISE_CAP_M : 15.0;

  let maxEnvelopeVolumeM3 = 0;
  let maxEnvelopeSliceAreaSqm = 0;

  if (effectiveRoadWidthM !== null && setbackPolygons.length > 0) {
    const dh = 0.5;
    for (let z = dh; z <= ceilingCapM + 1e-6; z += dh) {
      const zMid = Math.min(z, ceilingCapM);
      const dReq = Math.max(0, zMid / 2.0 - effectiveRoadWidthM);
      const clipped = clipMultiPolygonToDistanceBand(setbackPolygons, origin, vDir, dReq, 5000);
      maxEnvelopeVolumeM3 += multiPolygonAreaSqm(clipped) * dh;
    }

    const sliceTops =
      buildingType === 'office'
        ? modeledForHeightOver15M
          ? [4.0, 7.5, 11.0, 14.5, 18.0, 21.5]
          : [4.0, 7.5, 11.0, 14.5]
        : modeledForHeightOver15M
          ? [3.6, 6.6, 9.6, 12.6, 15.6, 18.6, 21.6]
          : [3.6, 6.6, 9.6, 12.6];
    for (const zTop of sliceTops) {
      const dReq = Math.max(0, zTop / 2.0 - effectiveRoadWidthM);
      const clipped = clipMultiPolygonToDistanceBand(setbackPolygons, origin, vDir, dReq, 5000);
      maxEnvelopeSliceAreaSqm += multiPolygonAreaSqm(clipped);
    }
  }

  return {
    roadSetupResolved: roadAssessment.roadSetupResolved,
    scenarioRoadWidthM: effectiveRoadWidthM,
    v1HeightCapM: ceilingCapM,
    modeledForHeightOver15M,
    clause50FrontSetbackM: clause50Front,
    governingFrontSetbackM,
    sideRearSetbackM,
    setbackPolygons,
    maxEnvelopeVolumeM3,
    maxEnvelopeSliceAreaSqm,
    frontEdgeLine,
    inwardUnitNormal: vDir,
    simplifiedPlaneAssumptions: [
      '2:1 street height plane h(d) ≤ 2 × (roadWidth + d) assumes a straight facing public road, aligned opposite boundary, and flat datum.',
      '22.99 m ceiling represents the V1 below-high-rise design cap (< 23 m MR 33 threshold), not a site-wide statutory height limit.',
      modeledForHeightOver15M
        ? 'For concepts > 15 m, Clause 55 (2.0 m clear space) is modeled conservatively from ground level all the way up (no wider lower tier).'
        : 'For concepts ≤ 15 m, Clause 55 requires 1.0 m clear space around the building.',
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
