import { NAMED_MAPPED_ROADS } from '../data/presets';
import { generateConcepts } from './concepts';
import { buildEnvelopeSummary } from './envelope3d';
import {
  ensureCCWWithEdgeIndices,
  isSimplePolygon,
  lonLatToLocal,
  ringAreaSqm,
  ringPerimeterM,
  stripClosingPoint,
} from './geometry';
import { buildRoadSetupAssessment, evaluateRoadEdgeAlignment } from './roadMatch';
import {
  computeClause54OpeningSetbackM,
  computeClause55ClearSpaceM,
  resolveScenarioRoadWidthM,
  V1_BELOW_HIGH_RISE_CAP_M,
  V1_EXCLUSIONS_LIST,
  Y10_MAX_FAR,
} from './rules';
import type { FeasibilityResult, PlotInput } from './types';
import { checkZoneContainment } from './zoneCheck';

export function evaluatePlotFeasibility(input: PlotInput): FeasibilityResult {
  const cleanLonLat = stripClosingPoint(input.ringLonLat);
  const originLonLat =
    cleanLonLat.length > 0
      ? ([
          cleanLonLat.reduce((s, p) => s + p[0], 0) / cleanLonLat.length,
          cleanLonLat.reduce((s, p) => s + p[1], 0) / cleanLonLat.length,
        ] as [number, number])
      : ([100.5835, 13.7285] as [number, number]);

  const rawLocal = cleanLonLat.map((p) => lonLatToLocal(p, originLonLat));
  const simple = cleanLonLat.length >= 3 && isSimplePolygon(rawLocal);
  const normalized = simple
    ? ensureCCWWithEdgeIndices(rawLocal, input.facingEdgeIndices)
    : { ring: rawLocal, edgeIndices: [], wasReversed: false };
  const localPlotRing = normalized.ring;
  const mappedFacingEdges = normalized.edgeIndices;

  const plotAreaSqm = simple ? ringAreaSqm(localPlotRing) : 0;
  const perimeterM = cleanLonLat.length >= 2 ? ringPerimeterM(localPlotRing) : 0;

  const roadWidthM = resolveScenarioRoadWidthM(input.roadWidthMode, input.userSuppliedRowM);
  const targetConceptHeightM = input.buildingType === 'condo' ? 21.6 : 21.5;

  // Validate polygon BEFORE running zone containment, road alignment, or envelope builder
  if (!simple || plotAreaSqm < 50) {
    const invalidAlignment = {
      aligned: false,
      minDistanceM: null,
      reason: 'Plot polygon is invalid or incomplete (< 3 non-intersecting vertices or < 50 m²).',
    };
    const invalidRoadAssessment = buildRoadSetupAssessment(
      invalidAlignment,
      roadWidthM,
      mappedFacingEdges,
      Boolean(input.cornerConditionUnresolved)
    );
    const clause55 = computeClause55ClearSpaceM(targetConceptHeightM);
    const clause54 = computeClause54OpeningSetbackM(targetConceptHeightM);

    return {
      isValidPolygon: false,
      validationError:
        cleanLonLat.length < 3
          ? 'Plot requires at least 3 vertices to form a closed polygon.'
          : !simple
            ? 'Polygon edges self-intersect or contain duplicate vertices. Please redraw without crossing edges.'
            : `Plot area (${plotAreaSqm.toFixed(1)} m²) is below the 50 m² minimum modeled plot size.`,
      plotAreaSqm,
      perimeterM,
      centroidLonLat: originLonLat,
      originLonLat,
      localPlotRing,
      zoneCheck: {
        status: 'OUTSIDE',
        insideAreaSqm: 0,
        outsideAreaSqm: plotAreaSqm,
        maxProtrusionM: 0,
        minDistToBoundaryM: 0,
        isApproximate: true,
        detail: 'Zone containment could not be evaluated on an invalid/incomplete polygon.',
        sourceLabel:
          'Approximate ย.10-8 boundary (Royal Gazette B.E. 2556 p. 173 schedule traced via OSM ODbL-1.0 street centerlines)',
      },
      roadAlignment: invalidAlignment,
      roadAssessment: invalidRoadAssessment,
      theoreticalFarCapSqm: null,
      envelope: {
        roadSetupResolved: false,
        scenarioRoadWidthM: null,
        v1HeightCapM: V1_BELOW_HIGH_RISE_CAP_M,
        modeledForHeightOver15M: targetConceptHeightM > 15.0,
        clause50FrontSetbackM: null,
        governingFrontSetbackM: clause55,
        sideRearSetbackM: Math.max(clause54, clause55),
        setbackPolygons: [],
        maxEnvelopeVolumeM3: 0,
        maxEnvelopeSliceAreaSqm: 0,
        frontEdgeLine: null,
        inwardUnitNormal: null,
        simplifiedPlaneAssumptions: [],
      },
      shortEnvelope: {
        roadSetupResolved: false,
        scenarioRoadWidthM: null,
        v1HeightCapM: 15.0,
        modeledForHeightOver15M: false,
        clause50FrontSetbackM: null,
        governingFrontSetbackM: 1.0,
        sideRearSetbackM: clause54,
        setbackPolygons: [],
        maxEnvelopeVolumeM3: 0,
        maxEnvelopeSliceAreaSqm: 0,
        frontEdgeLine: null,
        inwardUnitNormal: null,
        simplifiedPlaneAssumptions: [],
      },
      concepts: [],
      infeasibilityReason: 'No supported concept fits these assumptions due to invalid plot geometry.',
      modeledChecksStatus: 'FAIL',
      overallVerdict: 'FAIL',
      ruleSummary: [],
      v1Exclusions: V1_EXCLUSIONS_LIST,
    };
  }

  const selectedRoad =
    NAMED_MAPPED_ROADS.find((r) => r.id === input.selectedRoadId) ?? null;

  const zoneCheck = checkZoneContainment(cleanLonLat, originLonLat);
  const edgeCount = cleanLonLat.length;
  const displayEdgeNumbers = input.facingEdgeIndices.map(
    (idx) => (((idx % edgeCount) + edgeCount) % edgeCount) + 1
  );
  const roadAlignment = evaluateRoadEdgeAlignment(
    localPlotRing,
    mappedFacingEdges,
    selectedRoad,
    originLonLat,
    displayEdgeNumbers
  );
  const roadAssessment = buildRoadSetupAssessment(
    roadAlignment,
    roadWidthM,
    mappedFacingEdges,
    Boolean(input.cornerConditionUnresolved)
  );

  // Fully outside supported zone ย.10-8: keep plot visible, suppress ย.10-8 FAR, envelope & concepts
  if (zoneCheck.status === 'OUTSIDE') {
    const clause55 = computeClause55ClearSpaceM(targetConceptHeightM);
    const clause54 = computeClause54OpeningSetbackM(targetConceptHeightM);
    return {
      isValidPolygon: true,
      plotAreaSqm,
      perimeterM,
      centroidLonLat: originLonLat,
      originLonLat,
      localPlotRing,
      zoneCheck,
      roadAlignment,
      roadAssessment,
      theoreticalFarCapSqm: null,
      envelope: {
        roadSetupResolved: false,
        scenarioRoadWidthM: null,
        v1HeightCapM: V1_BELOW_HIGH_RISE_CAP_M,
        modeledForHeightOver15M: targetConceptHeightM > 15.0,
        clause50FrontSetbackM: null,
        governingFrontSetbackM: clause55,
        sideRearSetbackM: Math.max(clause54, clause55),
        setbackPolygons: [],
        maxEnvelopeVolumeM3: 0,
        maxEnvelopeSliceAreaSqm: 0,
        frontEdgeLine: null,
        inwardUnitNormal: null,
        simplifiedPlaneAssumptions: [],
      },
      shortEnvelope: {
        roadSetupResolved: false,
        scenarioRoadWidthM: null,
        v1HeightCapM: 15.0,
        modeledForHeightOver15M: false,
        clause50FrontSetbackM: null,
        governingFrontSetbackM: 1.0,
        sideRearSetbackM: clause54,
        setbackPolygons: [],
        maxEnvelopeVolumeM3: 0,
        maxEnvelopeSliceAreaSqm: 0,
        frontEdgeLine: null,
        inwardUnitNormal: null,
        simplifiedPlaneAssumptions: [],
      },
      concepts: [],
      modeledChecksStatus: 'OUT_OF_V1_SCOPE',
      overallVerdict: 'OUT_OF_V1_SCOPE',
      ruleSummary: [
        {
          id: 'zone-y10-8',
          title: 'Zoning Boundary (Approximate ย.10-8)',
          clause: 'Bangkok Comp. Plan B.E. 2556 p. 173 (Approx.)',
          status: 'OUT_OF_V1_SCOPE',
          category: 'MODELED',
          isAssumption: true,
          detail: zoneCheck.detail,
          limitText: 'Inside approximate ย.10-8',
          actualText: `0.0 m² inside / ${zoneCheck.outsideAreaSqm.toFixed(1)} m² outside`,
        },
      ],
      v1Exclusions: V1_EXCLUSIONS_LIST,
    };
  }

  const envelope = buildEnvelopeSummary(
    localPlotRing,
    mappedFacingEdges,
    roadAssessment,
    targetConceptHeightM,
    input.buildingType
  );
  const shortEnvelope = buildEnvelopeSummary(
    localPlotRing,
    mappedFacingEdges,
    roadAssessment,
    input.buildingType === 'condo' ? 12.6 : 14.5,
    input.buildingType
  );

  const conceptOut = generateConcepts({
    localPlotRing,
    facingEdgeIndices: mappedFacingEdges,
    roadAssessment,
    roadWidthMode: input.roadWidthMode,
    buildingType: input.buildingType,
    zoneCheck,
    customConceptFrontSetbackOverrideM: input.customConceptFrontSetbackOverrideM,
    evaluate15FloorTowerFixture: input.evaluate15FloorTowerFixture,
  });

  const primaryConcept = conceptOut.concepts[0];
  const modeledChecksStatus = primaryConcept ? primaryConcept.modeledChecksStatus : 'FAIL';
  const overallVerdict = primaryConcept ? primaryConcept.overallVerdict : 'FAIL';

  return {
    isValidPolygon: true,
    plotAreaSqm,
    perimeterM,
    centroidLonLat: originLonLat,
    originLonLat,
    localPlotRing,
    zoneCheck,
    roadAlignment,
    roadAssessment,
    theoreticalFarCapSqm: plotAreaSqm * Y10_MAX_FAR,
    envelope,
    shortEnvelope,
    concepts: conceptOut.concepts,
    towerFixtureResult: conceptOut.towerFixtureResult,
    infeasibilityReason: conceptOut.infeasibilityReason,
    modeledChecksStatus,
    overallVerdict,
    ruleSummary: primaryConcept ? primaryConcept.checks : [],
    v1Exclusions: V1_EXCLUSIONS_LIST,
  };
}
