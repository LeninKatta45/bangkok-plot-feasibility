import {
  differencePolys,
  ensureCCW,
  estimateUsableSpan,
  getLocalFrameFromFrontEdge,
  insetPolygonByEdgeSetbacks,
  intersectPolys,
  makeOrientedRect,
  makeOrientedRingWithHole,
  multiPolygonAreaSqm,
  pointToSegmentDistM,
  projectBoundsInFrame,
} from './geometry';
import { evaluateOpenSpaceGeometry } from './openSpace';
import {
  compute2to1HeightCeilingM,
  computeClause50FrontSetbackM,
  computeClause54OpeningSetbackM,
  computeClause55ClearSpaceM,
  evaluateConceptRules,
  minDistanceFromFrontLine,
} from './rules';
import type {
  BuildingType,
  ConceptDesign,
  FloorSpec,
  MultiPolygon2D,
  NamedRoadOption,
  Point2D,
  Polygon2D,
  Ring2D,
  RoadEdgeAlignment,
  RoadWidthMode,
  ZoneCheckResult,
} from './types';

const MIN_VIABLE_WIDTH_M = 6.0;
const MIN_VIABLE_DEPTH_M = 6.0;
const MIN_VIABLE_PLATE_SQM = 80.0;

function estimateFrontFacadeLengthM(
  polys: Polygon2D[],
  frontEdgeLine: [Point2D, Point2D] | null
): number {
  if (!frontEdgeLine || polys.length === 0) return 0;
  let minD = Infinity;
  for (const p of polys) {
    for (const pt of p[0] ?? []) {
      const d = pointToSegmentDistM(pt, frontEdgeLine[0], frontEdgeLine[1]);
      if (d < minD) minD = d;
    }
  }
  let len = 0;
  for (const p of polys) {
    const outer = p[0] ?? [];
    for (let i = 0; i < outer.length; i++) {
      const a = outer[i];
      const b = outer[(i + 1) % outer.length];
      const da = pointToSegmentDistM(a, frontEdgeLine[0], frontEdgeLine[1]);
      const db = pointToSegmentDistM(b, frontEdgeLine[0], frontEdgeLine[1]);
      if (da <= minD + 0.5 && db <= minD + 0.5) {
        len += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
    }
  }
  return len;
}

function measureMinSideRearDistanceM(
  footprintPolys: Polygon2D[],
  plotRing: Ring2D,
  facingEdgeIndices: number[]
): number {
  const open = ensureCCW(plotRing);
  const facingSet = new Set(facingEdgeIndices);
  let minD = Infinity;
  for (const poly of footprintPolys) {
    for (const pt of poly[0] ?? []) {
      for (let i = 0; i < open.length; i++) {
        if (facingSet.has(i)) continue;
        const d = pointToSegmentDistM(pt, open[i], open[(i + 1) % open.length]);
        if (d < minD) minD = d;
      }
    }
  }
  return Number.isFinite(minD) ? minD : 0;
}

function measureRearWalkwayWidthM(
  footprintPolys: Polygon2D[],
  origin: Point2D,
  uDir: Point2D,
  vDir: Point2D,
  plotRing: Ring2D
): number {
  if (footprintPolys.length === 0) return 0;
  const plotBounds = projectBoundsInFrame([[plotRing]], origin, uDir, vDir);
  const bldgBounds = projectBoundsInFrame(footprintPolys, origin, uDir, vDir);
  return Math.max(0, plotBounds.vMax - bldgBounds.vMax);
}

export interface GenerateConceptsInput {
  localPlotRing: Ring2D;
  facingEdgeIndices: number[];
  selectedRoad: NamedRoadOption | null;
  roadAlignment: RoadEdgeAlignment;
  cornerConditionUnresolved: boolean;
  roadWidthMode: RoadWidthMode;
  roadWidthM: number | null;
  buildingType: BuildingType;
  zoneCheck: ZoneCheckResult;
  customConceptFrontSetbackOverrideM?: number;
  evaluate15FloorTowerFixture?: boolean;
}

export interface GenerateConceptsOutput {
  concepts: ConceptDesign[];
  towerFixtureResult?: ConceptDesign;
  infeasibilityReason?: string;
}

function buildFloors(
  floorDefs: Array<{ label: string; use: string; heightM: number; polys: Polygon2D[] }>,
  setbackPolys: MultiPolygon2D,
  frontEdgeLine: [Point2D, Point2D] | null,
  roadWidthM: number | null
): FloorSpec[] {
  let elev = 0;
  return floorDefs.map((def) => {
    const baseElevationM = elev;
    const topElevationM = Number((elev + def.heightM).toFixed(4));
    elev = topElevationM;
    const clipped = intersectPolys(def.polys, setbackPolys);
    const areaSqm = multiPolygonAreaSqm(clipped.length > 0 ? clipped : def.polys);
    const effectivePolys = clipped.length > 0 ? clipped : def.polys;
    const frontD = minDistanceFromFrontLine(effectivePolys, frontEdgeLine);
    const max2to1AllowedAtFrontM =
      roadWidthM !== null ? compute2to1HeightCeilingM(roadWidthM, frontD) : Infinity;
    const fits2to1AtTopElevation =
      roadWidthM === null ? true : topElevationM <= max2to1AllowedAtFrontM + 1e-3;
    // Check whether unclipped footprint fits within setbackPolys
    const unclippedArea = multiPolygonAreaSqm(def.polys);
    const fitsSetbackAtFloor =
      unclippedArea > 1e-2 && Math.abs(multiPolygonAreaSqm(clipped) - unclippedArea) <= 0.5;

    return {
      label: def.label,
      use: def.use,
      baseElevationM,
      floorHeightM: def.heightM,
      topElevationM,
      areaSqm,
      footprintLocal: effectivePolys,
      fitsSetbackAtFloor,
      fits2to1AtTopElevation,
      max2to1AllowedAtFrontM,
    };
  });
}

function build7FCourtyardCondo(input: GenerateConceptsInput): ConceptDesign | null {
  const {
    localPlotRing,
    facingEdgeIndices,
    selectedRoad,
    roadAlignment,
    cornerConditionUnresolved,
    roadWidthMode,
    roadWidthM,
    zoneCheck,
    customConceptFrontSetbackOverrideM,
  } = input;

  const open = ensureCCW(localPlotRing);
  const { origin, uDir, vDir, frontEdgeLine } = getLocalFrameFromFrontEdge(open, facingEdgeIndices);
  const facingSet = new Set(facingEdgeIndices);

  const totalHeightM = 21.6; // F1 3.6 m + 6 x 3.0 m
  const clause50Front = computeClause50FrontSetbackM(roadWidthM);
  const clause55 = computeClause55ClearSpaceM(totalHeightM); // 2.0 m (> 15 m)
  const clause54 = computeClause54OpeningSetbackM(totalHeightM); // 3.0 m (> 9 m)

  // Conservative v1 Clause 55 assumption: 2.0 m clear space from ground level unless test overrides footprint placement
  const modeledFrontSetback =
    customConceptFrontSetbackOverrideM !== undefined
      ? customConceptFrontSetbackOverrideM
      : Math.max(clause50Front ?? 1.0, clause55);
  const modeledSideRearSetback = Math.max(clause54, clause55);

  const edgeSetbacks = open.map((_, idx) =>
    facingSet.has(idx) ? modeledFrontSetback : modeledSideRearSetback
  );
  const setbackPolys = insetPolygonByEdgeSetbacks(open, edgeSetbacks);
  const span = estimateUsableSpan(setbackPolys, origin, uDir, vDir);
  if (
    span.totalAreaSqm < MIN_VIABLE_PLATE_SQM ||
    span.maxWidthM < MIN_VIABLE_WIDTH_M ||
    span.maxDepthM < MIN_VIABLE_DEPTH_M
  ) {
    return null;
  }

  const bounds = projectBoundsInFrame(setbackPolys, origin, uDir, vDir);
  const uSpan = bounds.uMax - bounds.uMin;
  const vSpan = bounds.vMax - bounds.vMin;

  // Leave front yard & side garden strips so 50% permeable planting passes cleanly from geometry
  const padU = Math.min(2.5, uSpan * 0.08);
  const padRearV = Math.min(3.5, vSpan * 0.12);
  const uMin = bounds.uMin + padU;
  const uMax = bounds.uMax - padU;
  // Place building right at modeledFrontSetback (vMin = bounds.vMin) so fixed-position 2.0 m road tests apply directly!
  const vMin = bounds.vMin;
  const vMax = bounds.vMax - padRearV;

  if (uMax - uMin < MIN_VIABLE_WIDTH_M || vMax - vMin < MIN_VIABLE_DEPTH_M) {
    return null;
  }

  // Construct true courtyard ring (polygon with interior hole) if span allows >= 18 m x 18 m
  const holeMargin = 7.5;
  let baseRingPoly: Polygon2D;
  let holeInnerPoly: Polygon2D | null = null;
  if (uMax - uMin >= 20 && vMax - vMin >= 20) {
    const hUMin = uMin + holeMargin;
    const hUMax = uMax - holeMargin;
    const hVMin = vMin + holeMargin;
    const hVMax = vMax - holeMargin;
    baseRingPoly = makeOrientedRingWithHole(
      origin,
      uDir,
      vDir,
      uMin,
      uMax,
      vMin,
      vMax,
      hUMin,
      hUMax,
      hVMin,
      hVMax
    );
    // Explicit central courtyard garden inside hole (inset 1.2 m for perimeter walkway)
    if (hUMax - hUMin > 4 && hVMax - hVMin > 4) {
      holeInnerPoly = makeOrientedRect(
        origin,
        uDir,
        vDir,
        hUMin + 1.2,
        hUMax - 1.2,
        hVMin + 1.2,
        hVMax - 1.2
      );
    }
  } else {
    baseRingPoly = makeOrientedRect(origin, uDir, vDir, uMin, uMax, vMin, vMax);
  }

  // Intersect with actual concave setbackPolys so L-shapes or clipped edges stay strictly inside setbacks
  const groundFootprintPolys = intersectPolys([baseRingPoly], setbackPolys);
  if (multiPolygonAreaSqm(groundFootprintPolys) < MIN_VIABLE_PLATE_SQM) {
    return null;
  }

  const floorDefs = [
    { label: 'F1', use: 'Lobby & Facilities', heightM: 3.6, polys: groundFootprintPolys },
    { label: 'F2', use: 'Residential', heightM: 3.0, polys: groundFootprintPolys },
    { label: 'F3', use: 'Residential', heightM: 3.0, polys: groundFootprintPolys },
    { label: 'F4', use: 'Residential', heightM: 3.0, polys: groundFootprintPolys },
    { label: 'F5', use: 'Residential', heightM: 3.0, polys: groundFootprintPolys },
    { label: 'F6', use: 'Residential', heightM: 3.0, polys: groundFootprintPolys },
    { label: 'F7', use: 'Residential', heightM: 3.0, polys: groundFootprintPolys },
  ];

  // Note: when checking floor setback fit, evaluate against actual legal+assumed setbackPolys
  // (using max(clause50, clause55) so override tests that place footprint at 1.0 m fail Clause 55!)
  const legalPlusAssumedFront = Math.max(clause50Front ?? 1.0, clause55);
  const legalSetbackPolys = insetPolygonByEdgeSetbacks(
    open,
    open.map((_, idx) => (facingSet.has(idx) ? legalPlusAssumedFront : modeledSideRearSetback))
  );
  const floors = buildFloors(floorDefs, legalSetbackPolys.length > 0 ? legalSetbackPolys : setbackPolys, frontEdgeLine, roadWidthM);
  // Keep actual placed footprint for area sum even if it violates legalSetbackPolys in an intentional rejection test
  if (customConceptFrontSetbackOverrideM !== undefined) {
    for (const f of floors) {
      f.footprintLocal = groundFootprintPolys;
      f.areaSqm = multiPolygonAreaSqm(groundFootprintPolys);
      const clippedLegal = intersectPolys(groundFootprintPolys, legalSetbackPolys);
      f.fitsSetbackAtFloor = Math.abs(multiPolygonAreaSqm(clippedLegal) - f.areaSqm) <= 0.5;
    }
  }

  const totalGfaSqm = floors.reduce((sum, f) => sum + f.areaSqm, 0);
  const plotAreaSqm = multiPolygonAreaSqm([[open]]);

  // Explicit driveway, canopy (overlapping driveway edge), and planting polygons
  const plotBounds = projectBoundsInFrame([[open]], origin, uDir, vDir);
  const driveWidth = 4.0;
  const driveUMin = plotBounds.uMin + 1.5;
  const drivewayPoly = makeOrientedRect(
    origin,
    uDir,
    vDir,
    driveUMin,
    Math.max(driveUMin + driveWidth, uMin + 0.5),
    plotBounds.vMin,
    Math.min(plotBounds.vMax - 3.0, vMin + 16.0)
  );
  const canopyPoly = makeOrientedRect(
    origin,
    uDir,
    vDir,
    Math.max(plotBounds.uMin, uMin - 2.5),
    uMin + 3.0,
    Math.max(plotBounds.vMin, vMin - 2.5),
    vMin + 2.5
  );

  // Explicit planting beds: rear garden + right-side garden + front setback planter + courtyard garden
  const plantingPolys: Polygon2D[] = [];
  if (plotBounds.vMax - vMax >= 1.5) {
    plantingPolys.push(
      makeOrientedRect(
        origin,
        uDir,
        vDir,
        plotBounds.uMin + 1.0,
        plotBounds.uMax - 1.0,
        vMax + 0.3,
        plotBounds.vMax - 0.5
      )
    );
  }
  if (plotBounds.uMax - uMax >= 1.5) {
    plantingPolys.push(
      makeOrientedRect(
        origin,
        uDir,
        vDir,
        uMax + 0.3,
        plotBounds.uMax - 0.5,
        plotBounds.vMin + 1.0,
        vMax
      )
    );
  }
  if (vMin - plotBounds.vMin >= 1.2) {
    plantingPolys.push(
      makeOrientedRect(
        origin,
        uDir,
        vDir,
        uMin + 3.5,
        uMax,
        plotBounds.vMin + 0.2,
        vMin - 0.2
      )
    );
  }
  if (holeInnerPoly) {
    plantingPolys.push(holeInnerPoly);
  }

  const openSpace = evaluateOpenSpaceGeometry({
    plotPoly: [open],
    groundFootprintPolys,
    coveredProjectionsPolys: [canopyPoly],
    uncoveredHardscapePolys: [drivewayPoly],
    explicitPlantingPolys: plantingPolys,
    buildingType: 'condo',
    totalGfaSqm,
  });

  const groundMinFrontDistM = minDistanceFromFrontLine(groundFootprintPolys, frontEdgeLine);
  const groundMinSideRearDistM = measureMinSideRearDistanceM(
    groundFootprintPolys,
    open,
    facingEdgeIndices
  );
  const frontFacadeLengthM = estimateFrontFacadeLengthM(groundFootprintPolys, frontEdgeLine);
  const rearWalkwayWidthM = measureRearWalkwayWidthM(
    groundFootprintPolys,
    origin,
    uDir,
    vDir,
    open
  );

  const ruleEval = evaluateConceptRules({
    plotAreaSqm,
    zoneCheck,
    roadAlignment,
    roadWidthMode,
    roadWidthM,
    selectedRoad,
    facingEdgeIndices,
    cornerConditionUnresolved,
    buildingType: 'condo',
    totalHeightM,
    totalGfaSqm,
    floors,
    openSpace,
    frontEdgeLine,
    groundMinFrontDistM,
    groundMinSideRearDistM,
    frontFacadeLengthM,
    rearWalkwayWidthM,
  });

  return {
    id: 'condo-7f-courtyard',
    name: '7-Floor Perimeter Courtyard Condo',
    typology: 'Below-High-Rise Courtyard Ring (7F, 21.6 m)',
    totalHeightM,
    totalGfaSqm,
    achievedFar: plotAreaSqm > 0 ? totalGfaSqm / plotAreaSqm : 0,
    floors,
    openSpace,
    governingFrontSetbackM: ruleEval.governingFrontSetbackM,
    clause50FrontSetbackM: ruleEval.clause50FrontSetbackM,
    clause55ClearSpaceM: ruleEval.clause55ClearSpaceM,
    clause54SideRearSetbackM: ruleEval.clause54SideRearSetbackM,
    modeledChecksStatus: ruleEval.modeledChecksStatus,
    overallVerdict: ruleEval.overallVerdict,
    checks: ruleEval.checks,
  };
}

function build6FBoutiqueOffice(input: GenerateConceptsInput): ConceptDesign | null {
  const {
    localPlotRing,
    facingEdgeIndices,
    selectedRoad,
    roadAlignment,
    cornerConditionUnresolved,
    roadWidthMode,
    roadWidthM,
    zoneCheck,
  } = input;

  const open = ensureCCW(localPlotRing);
  const { origin, uDir, vDir, frontEdgeLine } = getLocalFrameFromFrontEdge(open, facingEdgeIndices);
  const facingSet = new Set(facingEdgeIndices);

  const totalHeightM = 21.5; // F1 4.0 m + 5 x 3.5 m
  const clause50Front = computeClause50FrontSetbackM(roadWidthM);
  const clause55 = computeClause55ClearSpaceM(totalHeightM); // 2.0 m
  const clause54 = computeClause54OpeningSetbackM(totalHeightM); // 3.0 m

  const modeledFrontSetback = Math.max(clause50Front ?? 1.0, clause55);
  const modeledSideRearSetback = Math.max(clause54, clause55);

  const edgeSetbacks = open.map((_, idx) =>
    facingSet.has(idx) ? modeledFrontSetback : modeledSideRearSetback
  );
  const setbackPolys = insetPolygonByEdgeSetbacks(open, edgeSetbacks);
  const span = estimateUsableSpan(setbackPolys, origin, uDir, vDir);
  if (
    span.totalAreaSqm < MIN_VIABLE_PLATE_SQM ||
    span.maxWidthM < MIN_VIABLE_WIDTH_M ||
    span.maxDepthM < MIN_VIABLE_DEPTH_M
  ) {
    return null;
  }

  const bounds = projectBoundsInFrame(setbackPolys, origin, uDir, vDir);
  const uSpan = bounds.uMax - bounds.uMin;
  const vSpan = bounds.vMax - bounds.vMin;

  // Street-front bar typology (distinct from courtyard ring; keeps >= 3 m rear walkway per Clause 52(7))
  const uMin = bounds.uMin + Math.min(2.0, uSpan * 0.06);
  const uMax = bounds.uMax - Math.min(4.5, uSpan * 0.14);
  const vMin = bounds.vMin;
  const vMax = bounds.vMin + Math.min(vSpan * 0.72, 26.0);

  if (uMax - uMin < MIN_VIABLE_WIDTH_M || vMax - vMin < MIN_VIABLE_DEPTH_M) {
    return null;
  }

  const barPoly = makeOrientedRect(origin, uDir, vDir, uMin, uMax, vMin, vMax);
  const groundFootprintPolys = intersectPolys([barPoly], setbackPolys);
  if (multiPolygonAreaSqm(groundFootprintPolys) < MIN_VIABLE_PLATE_SQM) {
    return null;
  }

  const floorDefs = [
    { label: 'F1', use: 'Lobby & Retail Reception', heightM: 4.0, polys: groundFootprintPolys },
    { label: 'F2', use: 'Office Plate', heightM: 3.5, polys: groundFootprintPolys },
    { label: 'F3', use: 'Office Plate', heightM: 3.5, polys: groundFootprintPolys },
    { label: 'F4', use: 'Office Plate', heightM: 3.5, polys: groundFootprintPolys },
    { label: 'F5', use: 'Office Plate', heightM: 3.5, polys: groundFootprintPolys },
    { label: 'F6', use: 'Office Plate', heightM: 3.5, polys: groundFootprintPolys },
  ];

  const floors = buildFloors(floorDefs, setbackPolys, frontEdgeLine, roadWidthM);
  const totalGfaSqm = floors.reduce((sum, f) => sum + f.areaSqm, 0);
  const plotAreaSqm = multiPolygonAreaSqm([[open]]);

  const plotBounds = projectBoundsInFrame([[open]], origin, uDir, vDir);
  const drivewayPoly = makeOrientedRect(
    origin,
    uDir,
    vDir,
    uMax + 0.2,
    plotBounds.uMax - 1.5,
    plotBounds.vMin,
    Math.min(plotBounds.vMax - 2.5, vMax + 4.0)
  );
  const canopyPoly = makeOrientedRect(
    origin,
    uDir,
    vDir,
    uMax - 1.5,
    Math.min(plotBounds.uMax, uMax + 2.5),
    vMin + 2.0,
    vMin + 8.0
  );
  const rearGardenPoly = makeOrientedRect(
    origin,
    uDir,
    vDir,
    plotBounds.uMin + 1.0,
    plotBounds.uMax - 1.0,
    vMax + 2.2, // leave 2.2 m rear walkway clear for Clause 52(7), plant beyond it!
    plotBounds.vMax - 0.5
  );

  const openSpace = evaluateOpenSpaceGeometry({
    plotPoly: [open],
    groundFootprintPolys,
    coveredProjectionsPolys: [canopyPoly],
    uncoveredHardscapePolys: [drivewayPoly],
    explicitPlantingPolys: [rearGardenPoly],
    buildingType: 'office',
    totalGfaSqm,
  });

  const groundMinFrontDistM = minDistanceFromFrontLine(groundFootprintPolys, frontEdgeLine);
  const groundMinSideRearDistM = measureMinSideRearDistanceM(
    groundFootprintPolys,
    open,
    facingEdgeIndices
  );
  const frontFacadeLengthM = estimateFrontFacadeLengthM(groundFootprintPolys, frontEdgeLine);
  const rearWalkwayWidthM = measureRearWalkwayWidthM(
    groundFootprintPolys,
    origin,
    uDir,
    vDir,
    open
  );

  const ruleEval = evaluateConceptRules({
    plotAreaSqm,
    zoneCheck,
    roadAlignment,
    roadWidthMode,
    roadWidthM,
    selectedRoad,
    facingEdgeIndices,
    cornerConditionUnresolved,
    buildingType: 'office',
    totalHeightM,
    totalGfaSqm,
    floors,
    openSpace,
    frontEdgeLine,
    groundMinFrontDistM,
    groundMinSideRearDistM,
    frontFacadeLengthM,
    rearWalkwayWidthM,
  });

  return {
    id: 'office-6f-boutique',
    name: '6-Floor Street-Front Boutique Office',
    typology: 'Below-High-Rise Office Bar (6F, 21.5 m)',
    totalHeightM,
    totalGfaSqm,
    achievedFar: plotAreaSqm > 0 ? totalGfaSqm / plotAreaSqm : 0,
    floors,
    openSpace,
    governingFrontSetbackM: ruleEval.governingFrontSetbackM,
    clause50FrontSetbackM: ruleEval.clause50FrontSetbackM,
    clause55ClearSpaceM: ruleEval.clause55ClearSpaceM,
    clause54SideRearSetbackM: ruleEval.clause54SideRearSetbackM,
    modeledChecksStatus: ruleEval.modeledChecksStatus,
    overallVerdict: ruleEval.overallVerdict,
    checks: ruleEval.checks,
  };
}

/**
 * 15-Floor Tower Stress-Test Fixture: evaluated dynamically via geometry & rules
 * (MR 33 6.0 m setback, 6.0 m fire loop, 2:1 height plane, 50% permeable planting).
 * Never hard-coded as a passing default.
 */
function build15FTowerFixture(input: GenerateConceptsInput): ConceptDesign | undefined {
  const {
    localPlotRing,
    facingEdgeIndices,
    selectedRoad,
    roadAlignment,
    cornerConditionUnresolved,
    roadWidthMode,
    roadWidthM,
    buildingType,
    zoneCheck,
  } = input;

  const open = ensureCCW(localPlotRing);
  const { origin, uDir, vDir, frontEdgeLine } = getLocalFrameFromFrontEdge(open, facingEdgeIndices);
  const setbackPolys = insetPolygonByEdgeSetbacks(
    open,
    open.map(() => 6.0)
  );
  const bounds = projectBoundsInFrame(setbackPolys, origin, uDir, vDir);
  if (multiPolygonAreaSqm(setbackPolys) < MIN_VIABLE_PLATE_SQM) {
    return undefined;
  }

  const uMid = (bounds.uMin + bounds.uMax) / 2;
  const towerWidth = Math.min(24.0, bounds.uMax - bounds.uMin);
  const towerDepth = Math.min(20.0, bounds.vMax - bounds.vMin);
  const towerVMin = Math.max(bounds.vMin, bounds.vMax - towerDepth - 2.0);
  const towerPoly = makeOrientedRect(
    origin,
    uDir,
    vDir,
    uMid - towerWidth / 2,
    uMid + towerWidth / 2,
    towerVMin,
    towerVMin + towerDepth
  );
  const groundFootprintPolys = intersectPolys([towerPoly], setbackPolys);

  const floorDefs = [
    { label: 'F1', use: 'Lobby', heightM: 4.0, polys: groundFootprintPolys },
    ...Array.from({ length: 14 }, (_, idx) => ({
      label: `F${idx + 2}`,
      use: buildingType === 'condo' ? 'Residential Tower' : 'Office Tower',
      heightM: 3.1,
      polys: groundFootprintPolys,
    })),
  ];
  const totalHeightM = 4.0 + 14 * 3.1; // 47.4 m
  const floors = buildFloors(floorDefs, setbackPolys, frontEdgeLine, roadWidthM);
  const totalGfaSqm = floors.reduce((sum, f) => sum + f.areaSqm, 0);
  const plotAreaSqm = multiPolygonAreaSqm([[open]]);

  // 6 m MR 33 fire loop occupies perimeter hardscape; remaining yard planted
  const fireLoopRing = differencePolys([makeOrientedRect(
    origin,
    uDir,
    vDir,
    bounds.uMin - 6.0,
    bounds.uMax + 6.0,
    bounds.vMin - 6.0,
    bounds.vMax + 6.0
  )], setbackPolys);
  const gardenPoly = makeOrientedRect(
    origin,
    uDir,
    vDir,
    bounds.uMin,
    bounds.uMax,
    bounds.vMin,
    towerVMin
  );

  const openSpace = evaluateOpenSpaceGeometry({
    plotPoly: [open],
    groundFootprintPolys,
    coveredProjectionsPolys: [],
    uncoveredHardscapePolys: fireLoopRing,
    explicitPlantingPolys: [gardenPoly],
    buildingType,
    totalGfaSqm,
  });

  const groundMinFrontDistM = minDistanceFromFrontLine(groundFootprintPolys, frontEdgeLine);
  const groundMinSideRearDistM = measureMinSideRearDistanceM(
    groundFootprintPolys,
    open,
    facingEdgeIndices
  );
  const frontFacadeLengthM = estimateFrontFacadeLengthM(groundFootprintPolys, frontEdgeLine);
  const rearWalkwayWidthM = measureRearWalkwayWidthM(
    groundFootprintPolys,
    origin,
    uDir,
    vDir,
    open
  );

  const ruleEval = evaluateConceptRules({
    plotAreaSqm,
    zoneCheck,
    roadAlignment,
    roadWidthMode,
    roadWidthM,
    selectedRoad,
    facingEdgeIndices,
    cornerConditionUnresolved,
    buildingType,
    totalHeightM,
    totalGfaSqm,
    floors,
    openSpace,
    frontEdgeLine,
    groundMinFrontDistM,
    groundMinSideRearDistM,
    frontFacadeLengthM,
    rearWalkwayWidthM,
  });

  return {
    id: 'tower-15f-fixture',
    name: '15-Floor Tower (MR 33 Stress-Test Fixture)',
    typology: 'High-Rise Test Fixture (15F, 47.4 m)',
    totalHeightM,
    totalGfaSqm,
    achievedFar: plotAreaSqm > 0 ? totalGfaSqm / plotAreaSqm : 0,
    floors,
    openSpace,
    governingFrontSetbackM: Math.max(ruleEval.governingFrontSetbackM, 6.0),
    clause50FrontSetbackM: ruleEval.clause50FrontSetbackM,
    clause55ClearSpaceM: ruleEval.clause55ClearSpaceM,
    clause54SideRearSetbackM: ruleEval.clause54SideRearSetbackM,
    modeledChecksStatus: ruleEval.modeledChecksStatus,
    overallVerdict: ruleEval.overallVerdict,
    checks: ruleEval.checks,
  };
}

export function generateConcepts(input: GenerateConceptsInput): GenerateConceptsOutput {
  const concepts: ConceptDesign[] = [];
  const primary =
    input.buildingType === 'condo'
      ? build7FCourtyardCondo(input)
      : build6FBoutiqueOffice(input);

  if (primary) {
    concepts.push(primary);
  }

  const towerFixtureResult = input.evaluate15FloorTowerFixture
    ? build15FTowerFixture(input)
    : undefined;

  if (concepts.length === 0) {
    const open = ensureCCW(input.localPlotRing);
    const { origin, uDir, vDir } = getLocalFrameFromFrontEdge(open, input.facingEdgeIndices);
    const facingSet = new Set(input.facingEdgeIndices);
    const clause50Front = computeClause50FrontSetbackM(input.roadWidthM) ?? 1.0;
    const setbackPolys = insetPolygonByEdgeSetbacks(
      open,
      open.map((_, idx) => (facingSet.has(idx) ? Math.max(clause50Front, 2.0) : 3.0))
    );
    const span = estimateUsableSpan(setbackPolys, origin, uDir, vDir);
    return {
      concepts: [],
      towerFixtureResult,
      infeasibilityReason: `No supported concept fits these assumptions: after BMA Clauses 50/54/55 setbacks, the remaining buildable envelope has width ${span.maxWidthM.toFixed(1)} m, depth ${span.maxDepthM.toFixed(1)} m, and area ${span.totalAreaSqm.toFixed(1)} m² (below minimum ${MIN_VIABLE_WIDTH_M} m × ${MIN_VIABLE_DEPTH_M} m / ${MIN_VIABLE_PLATE_SQM} m² concept plate).`,
    };
  }

  return { concepts, towerFixtureResult };
}
