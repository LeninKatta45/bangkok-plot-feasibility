import { NAMED_MAPPED_ROADS } from '../data/presets';
import { generateConcepts } from './concepts';
import { buildEnvelopeSummary } from './envelope3d';
import {
  ensureCCW,
  isSimplePolygon,
  lonLatToLocal,
  ringAreaSqm,
  ringCentroid,
  ringPerimeterM,
  stripClosingPoint,
} from './geometry';
import { resolveScenarioRoadWidthM, V1_EXCLUSIONS_LIST, Y10_MAX_FAR } from './rules';
import type { FeasibilityResult, PlotInput } from './types';
import { checkZoneContainment } from './zoneCheck';

export function evaluatePlotFeasibility(input: PlotInput): FeasibilityResult {
  const cleanLonLat = stripClosingPoint(input.ringLonLat);
  const originLonLat =
    cleanLonLat.length > 0
      ? [
          cleanLonLat.reduce((s, p) => s + p[0], 0) / cleanLonLat.length,
          cleanLonLat.reduce((s, p) => s + p[1], 0) / cleanLonLat.length,
        ] as [number, number]
      : ([100.5835, 13.7285] as [number, number]);

  const rawLocal = cleanLonLat.map((p) => lonLatToLocal(p, originLonLat));
  const simple = cleanLonLat.length >= 3 && isSimplePolygon(rawLocal);
  const localPlotRing = simple ? ensureCCW(rawLocal) : rawLocal;
  const plotAreaSqm = ringAreaSqm(localPlotRing);
  const perimeterM = ringPerimeterM(localPlotRing);
  const centroidLocal = ringCentroid(localPlotRing);

  const selectedRoad =
    NAMED_MAPPED_ROADS.find((r) => r.id === input.selectedRoadId) ?? null;

  const zoneCheck = checkZoneContainment(cleanLonLat, originLonLat);
  const roadWidthM = resolveScenarioRoadWidthM(input.roadWidthMode, input.userSuppliedRowM);
  const envelope = buildEnvelopeSummary(localPlotRing, input.facingEdgeIndices, roadWidthM);

  if (!simple || plotAreaSqm < 50) {
    return {
      isValidPolygon: false,
      validationError: !simple
        ? 'Polygon edges self-intersect or have fewer than 3 distinct vertices. Please redraw without crossing edges.'
        : `Plot area (${plotAreaSqm.toFixed(1)} m²) is below the 50 m² minimum modeled plot size.`,
      plotAreaSqm,
      perimeterM,
      centroidLonLat: originLonLat,
      originLonLat,
      localPlotRing,
      zoneCheck,
      theoreticalFarCapSqm: plotAreaSqm * Y10_MAX_FAR,
      envelope,
      concepts: [],
      infeasibilityReason: 'No supported concept fits these assumptions due to invalid plot geometry.',
      modeledChecksStatus: 'FAIL',
      overallVerdict: 'FAIL',
      ruleSummary: [],
      v1Exclusions: V1_EXCLUSIONS_LIST,
    };
  }

  const conceptOut = generateConcepts({
    localPlotRing,
    facingEdgeIndices: input.facingEdgeIndices,
    selectedRoad,
    cornerConditionUnresolved: Boolean(input.cornerConditionUnresolved),
    roadWidthMode: input.roadWidthMode,
    roadWidthM,
    buildingType: input.buildingType,
    zoneCheck,
    customConceptFrontSetbackOverrideM: input.customConceptFrontSetbackOverrideM,
    evaluate15FloorTowerFixture: input.evaluate15FloorTowerFixture,
  });

  const primaryConcept = conceptOut.concepts[0];
  const modeledChecksStatus = primaryConcept ? primaryConcept.modeledChecksStatus : 'FAIL';
  const overallVerdict =
    zoneCheck.status === 'OUTSIDE'
      ? 'OUT_OF_V1_SCOPE'
      : primaryConcept
        ? primaryConcept.overallVerdict
        : 'FAIL';

  return {
    isValidPolygon: true,
    plotAreaSqm,
    perimeterM,
    centroidLonLat: [
      originLonLat[0] + (centroidLocal[0] !== 0 ? 0 : 0),
      originLonLat[1],
    ],
    originLonLat,
    localPlotRing,
    zoneCheck,
    theoreticalFarCapSqm: plotAreaSqm * Y10_MAX_FAR,
    envelope,
    concepts: conceptOut.concepts,
    towerFixtureResult: conceptOut.towerFixtureResult,
    infeasibilityReason: conceptOut.infeasibilityReason,
    modeledChecksStatus,
    overallVerdict,
    ruleSummary: primaryConcept ? primaryConcept.checks : [],
    v1Exclusions: V1_EXCLUSIONS_LIST,
  };
}
