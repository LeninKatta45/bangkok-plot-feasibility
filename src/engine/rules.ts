import {
  pointToSegmentDistM,
  ringPerimeterM,
} from './geometry';
import type {
  BuildingType,
  CheckStatus,
  FloorSpec,
  NamedRoadOption,
  OpenSpaceBreakdown,
  Point2D,
  Polygon2D,
  RoadEdgeAlignment,
  RoadWidthMode,
  RuleCheckItem,
  ZoneCheckResult,
} from './types';

export const V1_BELOW_HIGH_RISE_CAP_M = 22.99;
export const MR33_HEIGHT_THRESHOLD_M = 23.0;
export const MR33_GFA_THRESHOLD_SQM = 10000;
export const Y10_MAX_FAR = 8.0;

export function resolveScenarioRoadWidthM(
  mode: RoadWidthMode,
  userSuppliedRowM?: number
): number | null {
  switch (mode) {
    case 'DEMO_10M':
      return 10.0;
    case 'DEMO_8M':
      return 8.0;
    case 'USER_SUPPLIED':
      return typeof userSuppliedRowM === 'number' && Number.isFinite(userSuppliedRowM) && userSuppliedRowM > 0
        ? userSuppliedRowM
        : null;
    case 'UNKNOWN':
      return null;
  }
}

export function computeClause50FrontSetbackM(roadWidthM: number | null): number | null {
  if (roadWidthM === null) return null;
  if (roadWidthM < 10.0) {
    return Math.max(0, 6.0 - roadWidthM / 2.0);
  }
  if (roadWidthM <= 20.0) {
    return roadWidthM * 0.1;
  }
  return 2.0;
}

/**
 * BMA Clause 55: Clear space around the building based on TOTAL building height.
 * Modeled as a conservative v1 assumption from ground level around the whole building.
 */
export function computeClause55ClearSpaceM(totalBuildingHeightM: number): number {
  return totalBuildingHeightM > 15.0 ? 2.0 : 1.0;
}

/**
 * BMA Clause 54: Opening/balcony setback to private land boundary.
 * Modeled conservatively assuming side/rear facades contain openings/balconies.
 */
export function computeClause54OpeningSetbackM(totalBuildingHeightM: number): number {
  return totalBuildingHeightM > 9.0 ? 3.0 : 2.0;
}

/**
 * BMA Clause 49: 2:1 street height plane measured from opposite road boundary.
 * Valid only for straight-road setup with assumed boundary alignment and flat datum.
 */
export function compute2to1HeightCeilingM(roadWidthM: number, distFromNearRoadBoundaryM: number): number {
  return 2.0 * (roadWidthM + distFromNearRoadBoundaryM);
}

export function minDistanceFromFrontLine(
  polys: Polygon2D[],
  frontEdgeLine: [Point2D, Point2D] | null
): number {
  if (!frontEdgeLine || polys.length === 0) return 0;
  let minD = Infinity;
  for (const poly of polys) {
    for (const pt of poly[0] ?? []) {
      const d = pointToSegmentDistM(pt, frontEdgeLine[0], frontEdgeLine[1]);
      if (d < minD) minD = d;
    }
  }
  return Number.isFinite(minD) ? minD : 0;
}

export function maxDistanceFromFrontLine(
  polys: Polygon2D[],
  frontEdgeLine: [Point2D, Point2D] | null
): number {
  if (!frontEdgeLine || polys.length === 0) return 0;
  let maxD = 0;
  for (const poly of polys) {
    for (const pt of poly[0] ?? []) {
      const d = pointToSegmentDistM(pt, frontEdgeLine[0], frontEdgeLine[1]);
      if (d > maxD) maxD = d;
    }
  }
  return maxD;
}

export interface ConceptRuleEvalInput {
  plotAreaSqm: number;
  zoneCheck: ZoneCheckResult;
  roadAlignment: RoadEdgeAlignment;
  roadWidthMode: RoadWidthMode;
  roadWidthM: number | null;
  selectedRoad: NamedRoadOption | null;
  facingEdgeIndices: number[];
  cornerConditionUnresolved: boolean;
  buildingType: BuildingType;
  totalHeightM: number;
  totalGfaSqm: number;
  floors: FloorSpec[];
  openSpace: OpenSpaceBreakdown;
  frontEdgeLine: [Point2D, Point2D] | null;
  groundMinFrontDistM: number;
  groundMinSideRearDistM: number;
  frontFacadeLengthM: number;
  rearWalkwayWidthM: number;
}

export interface ConceptRuleEvalOutput {
  clause50FrontSetbackM: number | null;
  clause55ClearSpaceM: number;
  clause54SideRearSetbackM: number;
  governingFrontSetbackM: number;
  modeledChecksStatus: 'PASS' | 'FAIL';
  overallVerdict: CheckStatus;
  checks: RuleCheckItem[];
}

export function evaluateConceptRules(input: ConceptRuleEvalInput): ConceptRuleEvalOutput {
  const {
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
  } = input;

  const checks: RuleCheckItem[] = [];
  const isMr33 = totalHeightM >= MR33_HEIGHT_THRESHOLD_M || totalGfaSqm >= MR33_GFA_THRESHOLD_SQM;
  const roadUnresolved =
    roadWidthM === null ||
    !selectedRoad ||
    selectedRoad.source === 'UNRESOLVED' ||
    facingEdgeIndices.length === 0 ||
    !roadAlignment.aligned;
  const cornerUnresolved = cornerConditionUnresolved || facingEdgeIndices.length > 1;

  // 1. Zone Check (ย.10-8 approximate boundary only)
  checks.push({
    id: 'zone-y10-8',
    title: 'Zoning Boundary (Approximate ย.10-8)',
    clause: 'Bangkok Comp. Plan B.E. 2556 p. 173 (Approx.)',
    status:
      zoneCheck.status === 'INSIDE'
        ? 'PASS'
        : zoneCheck.status === 'CROSS_BOUNDARY' || zoneCheck.status === 'BORDERLINE'
          ? 'NEEDS_VERIFICATION'
          : 'FAIL',
    category: 'MODELED',
    isAssumption: true,
    detail: zoneCheck.detail,
    limitText: 'Inside approximate ย.10-8 (> 15 m clear of street centerline)',
    actualText: `${zoneCheck.insideAreaSqm.toFixed(1)} m² inside / ${zoneCheck.outsideAreaSqm.toFixed(1)} m² outside (edge dist ${zoneCheck.minDistToBoundaryM.toFixed(1)} m)`,
  });

  // 2. Theoretical FAR Ceiling (Clause 17(1))
  const maxFarGfaSqm = plotAreaSqm * Y10_MAX_FAR;
  const achievedFar = plotAreaSqm > 0 ? totalGfaSqm / plotAreaSqm : 0;
  checks.push({
    id: 'far-cap',
    title: 'Maximum FAR Ceiling (8:1)',
    clause: '2013 Plan Clause 17(1)',
    status: totalGfaSqm <= maxFarGfaSqm + 1e-6 ? 'PASS' : 'FAIL',
    category: 'MODELED',
    isAssumption: false,
    detail: 'Theoretical FAR ceiling in m²; actual achievable floor area is constrained below this by setbacks, 2:1 height plane, open space, and v1 height cap.',
    limitText: `≤ ${maxFarGfaSqm.toFixed(1)} m² (8.00:1)`,
    actualText: `${totalGfaSqm.toFixed(1)} m² (${achievedFar.toFixed(2)}:1)`,
  });

  // 3. V1 Modeled Scope / MR 33 High-Rise Gate
  if (isMr33) {
    const roadMeetsMr33 = roadWidthM !== null && roadWidthM >= 10.0;
    const setbackMeetsMr33 = groundMinFrontDistM >= 6.0 - 1e-3 && groundMinSideRearDistM >= 6.0 - 1e-3;
    const mr33Status: CheckStatus =
      roadWidthM === null
        ? 'NEEDS_VERIFICATION'
        : !roadMeetsMr33 || !setbackMeetsMr33
          ? 'FAIL'
          : 'NEEDS_VERIFICATION';
    checks.push({
      id: 'mr33-gate',
      title: 'High-Rise / Extra-Large Threshold (MR 33)',
      clause: 'MR No. 33 Clauses 2–4',
      status: mr33Status,
      category: 'MODELED',
      isAssumption: false,
      detail:
        !roadMeetsMr33 && roadWidthM !== null
          ? `Triggers MR 33 (≥ 23 m or ≥ 10,000 m²), which requires ≥ 10.0 m continuous public road (current scenario: ${roadWidthM.toFixed(1)} m).`
          : !setbackMeetsMr33
            ? `Triggers MR 33 6.0 m setback on all sides (front=${groundMinFrontDistM.toFixed(2)} m, side/rear=${groundMinSideRearDistM.toFixed(2)} m).`
            : 'Meets modeled MR 33 geometry under scenario assumptions, but continuous ≥ 10 m ROW, 6 m fire-truck loop, and EIA are unverified / out of v1 scope.',
      limitText: '< 23.0 m & < 10,000 m² (below-high-rise v1 scope)',
      actualText: `${totalHeightM.toFixed(2)} m, ${totalGfaSqm.toFixed(0)} m²`,
    });
  } else {
    checks.push({
      id: 'v1-scope-cap',
      title: 'Below-High-Rise Modeled Scope (< 23 m & < 10,000 m²)',
      clause: 'MR No. 33 Scope Boundary',
      status: 'PASS',
      category: 'MODELED',
      isAssumption: false,
      detail: 'Defines the V1 modeled design cap (< 23 m / < 10,000 m²); does not exempt the project from other building-control, structural, fire, or municipal rules.',
      limitText: '< 23.00 m and < 10,000 m²',
      actualText: `${totalHeightM.toFixed(2)} m, ${totalGfaSqm.toFixed(1)} m²`,
    });
  }

  // 4. Clause 50 Front Setback (separate check)
  const clause50FrontSetbackM = computeClause50FrontSetbackM(roadWidthM);
  checks.push({
    id: 'clause-50-front',
    title: 'Road Front Setback (Clause 50)',
    clause: 'BMA Ord. 2544 Clause 50',
    status:
      clause50FrontSetbackM === null || !roadAlignment.aligned
        ? 'NEEDS_VERIFICATION'
        : groundMinFrontDistM + 1e-3 >= clause50FrontSetbackM
          ? 'PASS'
          : 'FAIL',
    category: 'MODELED',
    isAssumption: roadWidthM !== null && roadWidthM < 10.0,
    detail:
      roadWidthM === null
        ? 'Road width unknown — Clause 50 front setback cannot be verified.'
        : !roadAlignment.aligned
          ? roadAlignment.reason
          : roadWidthM < 10.0
            ? `Road < 10 m requires 6.0 m from centerline (${clause50FrontSetbackM?.toFixed(2)} m inside plot assuming symmetric road alignment and boundary meeting plot).`
            : `10–20 m road requires 1/10 × road width (${clause50FrontSetbackM?.toFixed(2)} m) from near road boundary (distinct from optional 6 m design setbacks).`,
    limitText: clause50FrontSetbackM !== null ? `≥ ${clause50FrontSetbackM.toFixed(2)} m` : 'Unknown ROW',
    actualText: `${groundMinFrontDistM.toFixed(2)} m`,
  });

  // 5. Clause 55 Clear Space Around Whole Building (based on TOTAL concept height from ground!)
  const clause55ClearSpaceM = computeClause55ClearSpaceM(totalHeightM);
  const clause55MinObserved = Math.min(groundMinFrontDistM, groundMinSideRearDistM);
  checks.push({
    id: 'clause-55-clear-space',
    title: 'Clear Space Around Building (Clause 55)',
    clause: 'BMA Ord. 2544 Clause 55',
    status: clause55MinObserved + 1e-3 >= clause55ClearSpaceM ? 'PASS' : 'FAIL',
    category: 'MODELED',
    isAssumption: true,
    detail:
      totalHeightM > 15.0
        ? 'Concept height > 15.0 m: modeled conservatively with ≥ 2.0 m clear space around the entire building from ground level (v1 assumption, not an upper-floor-only stepback or verified site setback).'
        : 'Concept height ≤ 15.0 m: requires ≥ 1.0 m clear space around the building.',
    limitText: `≥ ${clause55ClearSpaceM.toFixed(2)} m all around (ground level)`,
    actualText: `Front ${groundMinFrontDistM.toFixed(2)} m, Side/Rear ${groundMinSideRearDistM.toFixed(2)} m`,
  });

  // 6. Clause 54 Private-Lot Opening / Balcony Setback (separate from Clause 55!)
  const clause54SideRearSetbackM = computeClause54OpeningSetbackM(totalHeightM);
  checks.push({
    id: 'clause-54-openings',
    title: 'Opening & Balcony Setback to Private Lots (Clause 54)',
    clause: 'BMA Ord. 2544 Clause 54',
    status: groundMinSideRearDistM + 1e-3 >= clause54SideRearSetbackM ? 'PASS' : 'FAIL',
    category: 'MODELED',
    isAssumption: true,
    detail: 'Assumes side and rear elevations include windows, doors, or balconies (2.0 m for ≤ 9 m / ≤ 2F; 3.0 m for > 9 m / ≥ 3F).',
    limitText: `≥ ${clause54SideRearSetbackM.toFixed(2)} m`,
    actualText: `${groundMinSideRearDistM.toFixed(2)} m`,
  });

  // 7. Clause 49 2:1 Street Height Plane (separate check, floor top elevations!)
  const allFloorsFit2to1 = floors.every((f) => f.fits2to1AtTopElevation);
  const worstFloor = floors.reduce<FloorSpec | null>(
    (worst, f) => (!f.fits2to1AtTopElevation && (!worst || f.topElevationM > worst.topElevationM) ? f : worst),
    null
  );
  const firstFloorFrontD = floors[0] ? minDistanceFromFrontLine(floors[0].footprintLocal, frontEdgeLine) : groundMinFrontDistM;
  const frontPlaneCeilingM = roadWidthM !== null ? compute2to1HeightCeilingM(roadWidthM, firstFloorFrontD) : null;
  checks.push({
    id: 'clause-49-height-plane',
    title: '2:1 Street Height Plane (Clause 49)',
    clause: 'BMA Ord. 2544 Clause 49',
    status:
      roadWidthM === null || !roadAlignment.aligned
        ? 'NEEDS_VERIFICATION'
        : allFloorsFit2to1
          ? 'PASS'
          : 'FAIL',
    category: 'MODELED',
    isAssumption: true,
    detail:
      roadWidthM === null
        ? 'Road width unknown — 2:1 street plane from opposite road boundary cannot be evaluated.'
        : !roadAlignment.aligned
          ? roadAlignment.reason
          : allFloorsFit2to1
            ? `Every floor top elevation clears 2 × (roadWidth + d) measured from opposite road boundary (simplified straight-road, assumed boundary alignment & flat datum).`
            : `Floor ${worstFloor?.label} (top ${worstFloor?.topElevationM.toFixed(2)} m) exceeds 2:1 ceiling (${worstFloor?.max2to1AllowedAtFrontM.toFixed(2)} m at its front face).`,
    limitText:
      frontPlaneCeilingM !== null && roadWidthM !== null
        ? `h(d) ≤ 2×(${roadWidthM.toFixed(1)} + d) (${frontPlaneCeilingM.toFixed(1)} m at d=${firstFloorFrontD.toFixed(1)} m)`
        : 'Unknown ROW',
    actualText: `Top ${totalHeightM.toFixed(2)} m`,
  });

  // 8. BMA Clause 52(1)/(2) Plot-Area Open Space
  checks.push({
    id: 'bma-clause-52-open-space',
    title: `Plot-Area Open Space (${buildingType === 'condo' ? '30% Residential' : '10% Non-Residential'})`,
    clause: 'BMA Ord. 2544 Clause 52(1)/(2)',
    status: openSpace.qualifyingOpenSpaceSqm + 1e-3 >= openSpace.bmaRequiredOpenSpaceSqm ? 'PASS' : 'FAIL',
    category: 'MODELED',
    isAssumption: false,
    detail: 'Calculated from geometry: plot minus building footprint minus covered canopies (uncovered driveway/parking counts; canopies count toward neither).',
    limitText: `≥ ${openSpace.bmaRequiredOpenSpaceSqm.toFixed(1)} m²`,
    actualText: `${openSpace.qualifyingOpenSpaceSqm.toFixed(1)} m²`,
  });

  // 9. 2013 Plan Clause 17(2) OSR 4% & 50% Permeable Planting
  const osrPass = openSpace.qualifyingOpenSpaceSqm + 1e-3 >= openSpace.osrRequiredOpenSpaceSqm;
  const permPass = openSpace.explicitPlantingSqm + 1e-3 >= openSpace.requiredPermeablePlantingSqm;
  checks.push({
    id: 'clause-17-osr',
    title: 'OSR ≥ 4% of Total Floor Area',
    clause: '2013 Plan Clause 17(2)',
    status: osrPass ? 'PASS' : 'FAIL',
    category: 'MODELED',
    isAssumption: false,
    detail: `Separate from BMA Clause 52. ${openSpace.osrRequiredOpenSpaceSqm > openSpace.bmaRequiredOpenSpaceSqm ? '4% OSR binds over BMA open space.' : 'BMA plot-area minimum binds over 4% OSR.'}`,
    limitText: `≥ ${openSpace.osrRequiredOpenSpaceSqm.toFixed(1)} m²`,
    actualText: `${openSpace.qualifyingOpenSpaceSqm.toFixed(1)} m²`,
  });

  checks.push({
    id: 'clause-17-permeable',
    title: 'Permeable Planting ≥ 50% of Qualifying Open Space Provided',
    clause: '2013 Plan Clause 17(2)',
    status: permPass ? 'PASS' : 'FAIL',
    category: 'MODELED',
    isAssumption: true,
    detail: `Measured from explicit planting polygons only (uncovered hardscape excluded; strips < 1.0 m wide excluded under a modeling assumption, not a legal rule).`,
    limitText: `≥ ${openSpace.requiredPermeablePlantingSqm.toFixed(1)} m² (50% of ${openSpace.qualifyingOpenSpaceSqm.toFixed(1)} m²)`,
    actualText: `${openSpace.explicitPlantingSqm.toFixed(1)} m²`,
  });

  // 10. BMA Clauses 53, 52(6), 52(7) — Frontage/Access & Rear Walkway
  const groundPerim = floors[0]
    ? floors[0].footprintLocal.reduce((acc, p) => acc + ringPerimeterM(p[0]), 0)
    : 0;
  const clause53RatioOk = groundPerim > 0 && frontFacadeLengthM > groundPerim / 8.0;
  const clause53DistOk = groundMinFrontDistM <= 20.0;
  const qualifiesClause53 = !roadUnresolved && clause53RatioOk && clause53DistOk;

  checks.push({
    id: 'clause-53-abutment',
    title: 'Public-Road Abutment Exemption (Clause 53)',
    clause: 'BMA Ord. 2544 Clause 53',
    status: roadUnresolved ? 'NEEDS_VERIFICATION' : qualifiesClause53 ? 'PASS' : 'FAIL',
    category: 'MODELED',
    isAssumption: false,
    detail:
      'Exemption from Clause 52(6) requires street-facing facade > 1/8 of exterior building perimeter and within 20 m of the public road.',
    limitText: `Facade > ${(groundPerim / 8).toFixed(1)} m (1/8 perim.) & dist ≤ 20 m`,
    actualText: `Facade ${frontFacadeLengthM.toFixed(1)} m, dist ${groundMinFrontDistM.toFixed(2)} m`,
  });

  checks.push({
    id: 'clause-52-6-front-open-space',
    title: 'Front Open-Space Continuity (Clause 52(6))',
    clause: 'BMA Ord. 2544 Clause 52(6)',
    status: roadUnresolved ? 'NEEDS_VERIFICATION' : qualifiesClause53 ? 'PASS' : 'NEEDS_VERIFICATION',
    category: 'MODELED',
    isAssumption: false,
    detail: qualifiesClause53
      ? 'Satisfied via Clause 53 public-road abutment criteria (subject to verified legal road abutment).'
      : 'Requires ≥ 1/6-perimeter continuous front open space connecting to ≥ 6 m internal road.',
  });

  if (buildingType === 'office') {
    checks.push({
      id: 'clause-52-7-rear-walkway',
      title: 'Uncovered Rear Walkway ≥ 2.0 m (Clause 52(7))',
      clause: 'BMA Ord. 2544 Clause 52(7)',
      status: rearWalkwayWidthM + 1e-3 >= 2.0 ? 'PASS' : 'FAIL',
      category: 'MODELED',
      isAssumption: false,
      detail: 'Commercial/office/public buildings require an unobstructed uncovered rear walkway ≥ 2.0 m wide.',
      limitText: '≥ 2.00 m',
      actualText: `${rearWalkwayWidthM.toFixed(2)} m`,
    });
  }

  // 11. Site Verification Rows (separate from modeled geometry!)
  const legalRowVerified = false; // V1 never verifies legal BMA road registry or cadastral survey
  checks.push({
    id: 'site-frontage-row',
    title: 'Frontage, Legal Road ROW & Opposite Boundary',
    clause: 'Site & BMA Registry Verification',
    status: legalRowVerified ? 'PASS' : 'NEEDS_VERIFICATION',
    category: 'SITE_VERIFICATION',
    isAssumption: false,
    detail:
      !roadAlignment.aligned
        ? roadAlignment.reason
        : roadWidthMode === 'USER_SUPPLIED'
          ? 'User-supplied ROW value is not independently verified against BMA Public Works road registry or surveyed โฉนด frontage.'
          : roadUnresolved
            ? 'Nearest public road or facing edge is unresolved — legal abutment and opposite road boundary must be verified.'
            : cornerUnresolved
              ? 'Corner / multi-frontage condition unresolved — simplified single-road 2:1 plane requires manual architectural check.'
              : 'Demo road scenario (not a measured site fact). Verify legal ROW, continuous width to main road, and opposite boundary on site.',
  });

  // Compute Modeled Status vs Overall Verdict separately!
  const modeledChecks = checks.filter((c) => c.category === 'MODELED');
  const hasModeledFail = modeledChecks.some((c) => c.status === 'FAIL');
  const hasModeledNeedsVerif = modeledChecks.some((c) => c.status === 'NEEDS_VERIFICATION');

  const modeledChecksStatus: 'PASS' | 'FAIL' = hasModeledFail ? 'FAIL' : 'PASS';

  let overallVerdict: CheckStatus;
  if (zoneCheck.status === 'OUTSIDE') {
    overallVerdict = 'OUT_OF_V1_SCOPE';
  } else if (hasModeledFail) {
    overallVerdict = 'FAIL';
  } else if (
    hasModeledNeedsVerif ||
    zoneCheck.status === 'CROSS_BOUNDARY' ||
    zoneCheck.status === 'BORDERLINE' ||
    roadUnresolved ||
    cornerUnresolved ||
    checks.some((c) => c.category === 'SITE_VERIFICATION' && c.status === 'NEEDS_VERIFICATION')
  ) {
    overallVerdict = 'NEEDS_VERIFICATION';
  } else {
    overallVerdict = 'PASS';
  }

  return {
    clause50FrontSetbackM,
    clause55ClearSpaceM,
    clause54SideRearSetbackM,
    governingFrontSetbackM: Math.max(clause50FrontSetbackM ?? 0, clause55ClearSpaceM),
    modeledChecksStatus,
    overallVerdict,
    checks,
  };
}

export const V1_EXCLUSIONS_LIST: string[] = [
  'Feasibility study only — not a BMA permit determination or surveyed cadastral (โฉนด) check.',
  'Zone ย.10-8 only; plots outside or crossing the boundary are flagged and blocked from passing.',
  'FAR bonuses (2013 Plan Clause 57), large-commercial rules (> 5,000 m² Clause 17(9) & BMA Ord. 2548 retail/wholesale), and full parking/EIA/fire-turning checks are excluded from V1.',
  'Simplified 2:1 street height plane assumes a straight facing public road, aligned opposite boundary, and flat ground datum.',
];
