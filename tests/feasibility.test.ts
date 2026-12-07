import earcut from 'earcut';
import { describe, expect, it } from 'vitest';
import { NAMED_MAPPED_ROADS, PLOT_PRESETS } from '../src/data/presets';
import { evaluatePlotFeasibility } from '../src/engine/feasibility';
import {
  insetPolygonByEdgeSetbacks,
  makeOrientedRect,
  polygonAreaSqm,
  stripClosingPoint,
} from '../src/engine/geometry';
import { evaluateOpenSpaceGeometry } from '../src/engine/openSpace';
import {
  compute2to1HeightCeilingM,
  computeClause50FrontSetbackM,
  computeClause55ClearSpaceM,
} from '../src/engine/rules';
import type { LonLat, Polygon2D } from '../src/engine/types';

const DEMO_RECT = PLOT_PRESETS.find((p) => p.id === 'demo-rect')!;
const L_SHAPE = PLOT_PRESETS.find((p) => p.id === 'concave-l')!;
const NARROW_STRIP = PLOT_PRESETS.find((p) => p.id === 'narrow-strip')!;
const CROSS_BOUNDARY = PLOT_PRESETS.find((p) => p.id === 'cross-boundary')!;
const OUT_OF_ZONE = PLOT_PRESETS.find((p) => p.id === 'out-of-zone')!;
const SUKHUMVIT_61_ROAD_ID =
  NAMED_MAPPED_ROADS.find((r) => r.name.includes('Sukhumvit 61'))?.id ?? DEMO_RECT.defaultRoadId;

describe('Bangkok ย.10-8 Feasibility Engine (PR 1)', () => {
  it('1. Evaluates the default demo rectangle with three separated capacity metrics and split verdicts', () => {
    const res = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: DEMO_RECT.facingEdgeIndices,
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });

    expect(res.isValidPolygon).toBe(true);
    expect(res.plotAreaSqm).toBeGreaterThan(1910);
    expect(res.plotAreaSqm).toBeLessThan(1920);
    expect(res.zoneCheck.status).toBe('INSIDE');

    // 1. Theoretical FAR ceiling (8:1)
    expect(res.theoreticalFarCapSqm).toBeCloseTo(res.plotAreaSqm * 8, 1);
    // 2. Scenario 3D envelope sliceable capacity (< 23 m V1 cap) < Theoretical FAR
    expect(res.envelope.maxEnvelopeSliceAreaSqm).toBeGreaterThan(4000);
    expect(res.envelope.maxEnvelopeSliceAreaSqm).toBeLessThan(res.theoreticalFarCapSqm!);

    expect(res.envelope.modeledForHeightOver15M).toBe(true);
    expect(res.envelope.governingFrontSetbackM).toBeCloseTo(2.0, 4);

    // 3. Generated 2 distinct Condo concepts: 7F Courtyard (21.6 m) + 4F Twin Garden Pavilions (12.6 m)
    expect(res.concepts.length).toBe(2);
    const condo = res.concepts[0];
    const pavilion = res.concepts[1];
    const sumFloors = condo.floors.reduce((s, f) => s + f.areaSqm, 0);
    expect(condo.totalGfaSqm).toBeCloseTo(sumFloors, 4);
    expect(condo.totalHeightM).toBeCloseTo(21.6, 2);

    expect(pavilion.id).toBe('condo-4f-pavilion');
    expect(pavilion.totalHeightM).toBeCloseTo(12.6, 2);
    expect(pavilion.governingFrontSetbackM).toBeCloseTo(1.0, 4); // <= 15 m => Clause 55 = 1.0 m
    expect(pavilion.floors[0].footprintLocal.length).toBe(2); // twin split wings
    expect(pavilion.modeledChecksStatus).toBe('PASS');
    expect(res.shortEnvelope.governingFrontSetbackM).toBeCloseTo(1.0, 4);
    expect(res.shortEnvelope.v1HeightCapM).toBe(15.0);

    // Separate modeled status vs unverified site verdict
    expect(condo.modeledChecksStatus).toBe('PASS');
    expect(condo.overallVerdict).toBe('NEEDS_VERIFICATION');

    // Explicit Clauses 50, 55, 54, 49, 53, 52(6), and Site Frontage checks exist
    const ids = new Set(condo.checks.map((c) => c.id));
    expect(ids.has('clause-50-front')).toBe(true);
    expect(ids.has('clause-55-clear-space')).toBe(true);
    expect(ids.has('clause-54-openings')).toBe(true);
    expect(ids.has('clause-49-height-plane')).toBe(true);
    expect(ids.has('clause-53-abutment')).toBe(true);
    expect(ids.has('clause-52-6-front-open-space')).toBe(true);
    expect(ids.has('site-frontage-row')).toBe(true);
  });

  it('2. Rejects a 21.6 m concept whose ground footprint is only 1.0 m from the front under Clause 55', () => {
    expect(computeClause55ClearSpaceM(15.0)).toBe(1.0);
    expect(computeClause55ClearSpaceM(15.1)).toBe(2.0);

    const res = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: DEMO_RECT.facingEdgeIndices,
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
      customConceptFrontSetbackOverrideM: 1.0,
    });

    const condo = res.concepts[0];
    const c50 = condo.checks.find((c) => c.id === 'clause-50-front')!;
    const c55 = condo.checks.find((c) => c.id === 'clause-55-clear-space')!;

    expect(c50.status).toBe('PASS'); // 1.0 m satisfies Clause 50 on 10 m road
    expect(c55.status).toBe('FAIL'); // 1.0 m fails Clause 55 (2.0 m clear space for > 15 m total height)
    expect(condo.modeledChecksStatus).toBe('FAIL');
    expect(condo.overallVerdict).toBe('FAIL');
  });

  it('3. Fixed-position 2 m facade road test (24 m on 10 m road vs 20 m on 8 m road) & separate front setbacks', () => {
    // Separate front setback math
    expect(computeClause50FrontSetbackM(10.0)).toBeCloseTo(1.0, 4);
    expect(computeClause50FrontSetbackM(8.0)).toBeCloseTo(2.0, 4);
    expect(compute2to1HeightCeilingM(10.0, 2.0)).toBeCloseTo(24.0, 4);
    expect(compute2to1HeightCeilingM(8.0, 2.0)).toBeCloseTo(20.0, 4);

    // Same 21.6 m facade at d = 2.0 m behind near boundary: PASSES on 10 m, FAILS on 8 m
    const res10 = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: DEMO_RECT.facingEdgeIndices,
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    const res8 = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: DEMO_RECT.facingEdgeIndices,
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_8M',
      buildingType: 'condo',
    });

    const f7_10 = res10.concepts[0].floors[6];
    const f7_8 = res8.concepts[0].floors[6];
    expect(f7_10.max2to1AllowedAtFrontM).toBeCloseTo(24.0, 1);
    expect(f7_10.fits2to1AtTopElevation).toBe(true);
    expect(res10.concepts[0].checks.find((c) => c.id === 'clause-49-height-plane')?.status).toBe('PASS');

    expect(f7_8.max2to1AllowedAtFrontM).toBeCloseTo(20.0, 1);
    expect(f7_8.fits2to1AtTopElevation).toBe(false);
    expect(res8.concepts[0].checks.find((c) => c.id === 'clause-49-height-plane')?.status).toBe('FAIL');
    expect(res8.concepts[0].modeledChecksStatus).toBe('FAIL');

    // Concept 2 (4F Garden Pavilion, 12.6 m) PASSES 2:1 even on 8 m road!
    expect(res8.concepts[1].modeledChecksStatus).toBe('PASS');
    expect(res8.concepts[1].checks.find((c) => c.id === 'clause-49-height-plane')?.status).toBe('PASS');
  });

  it('4. Evaluates canopy-over-driveway overlap without double subtraction and excludes <1 m slivers', () => {
    const plotPoly = makeOrientedRect([0, 0], [1, 0], [0, 1], 0, 40, 0, 50); // 2,000 m²
    const bldgPoly = makeOrientedRect([0, 0], [1, 0], [0, 1], 10, 30, 15, 40); // 500 m²
    const driveway = makeOrientedRect([0, 0], [1, 0], [0, 1], 0, 10, 0, 10); // 100 m²
    // Canopy: 10 m x 4 m = 40 m², overlapping 5 m x 5 m = 25 m² of the driveway (y: 5..15, x: 5..9? Let's make exact 25 m² overlap!)
    // Driveway is x:[0..10], y:[0..10]. Canopy x:[5..10], y:[5..13] => 5*8 = 40 m², overlap x:[5..10], y:[5..10] = 25 m²!
    const canopy = makeOrientedRect([0, 0], [1, 0], [0, 1], 5, 10, 5, 13); // 40 m² outside bldg, 25 m² over driveway
    const plantA = makeOrientedRect([0, 0], [1, 0], [0, 1], 10, 40, 0, 15); // 450 m²
    const plantB = makeOrientedRect([0, 0], [1, 0], [0, 1], 30, 40, 15, 30); // 150 m²
    const narrowSliver = makeOrientedRect([0, 0], [1, 0], [0, 1], 0, 0.6, 25, 35); // 0.6 m x 10 m = 6 m² (isolated <1 m strip)

    const os = evaluateOpenSpaceGeometry({
      plotPoly,
      groundFootprintPolys: [bldgPoly],
      coveredProjectionsPolys: [canopy],
      uncoveredHardscapePolys: [driveway],
      explicitPlantingPolys: [plantA, plantB, narrowSliver],
      buildingType: 'condo',
      totalGfaSqm: 3500,
    });

    expect(os.plotAreaSqm).toBeCloseTo(2000, 2);
    expect(os.groundFootprintSqm).toBeCloseTo(500, 2);
    expect(os.nonQualifyingCoveredSqm).toBeCloseTo(40, 2);
    expect(os.qualifyingUncoveredHardscapeSqm).toBeCloseTo(75, 2); // 100 - 25 overlap
    expect(os.explicitPlantingSqm).toBeCloseTo(600, 2);
    expect(os.excludedNarrowSliverSqm).toBeCloseTo(6, 2);
    // Exact open space = 2000 - 500 - 40 = 1460 (canopy subtracted ONCE, never double-subtracted!)
    expect(os.qualifyingOpenSpaceSqm).toBeCloseTo(1460, 2);
  });

  it('5. Handles concave L-shape, preserves courtyard hole through triangulation, and handles disconnected setback pieces', () => {
    const lRes = evaluatePlotFeasibility({
      ringLonLat: L_SHAPE.ringLonLat,
      facingEdgeIndices: L_SHAPE.facingEdgeIndices,
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(lRes.isValidPolygon).toBe(true);
    expect(lRes.zoneCheck.status).toBe('INSIDE');
    expect(lRes.envelope.setbackPolygons[0][0].length).toBeGreaterThanOrEqual(6);
    expect(lRes.concepts.length).toBe(2);

    // Verify courtyard hole on demo rectangle survives earcut triangulation
    const demoRes = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: DEMO_RECT.facingEdgeIndices,
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    const groundPoly: Polygon2D = demoRes.concepts[0].floors[0].footprintLocal[0];
    expect(groundPoly.length).toBeGreaterThanOrEqual(2); // outer ring + interior courtyard hole!

    const flatCoords: number[] = [];
    const holeIdx: number[] = [];
    groundPoly.forEach((ring, rIdx) => {
      const clean = stripClosingPoint(ring);
      if (rIdx > 0) holeIdx.push(flatCoords.length / 2);
      clean.forEach(([x, y]) => flatCoords.push(x, y));
    });
    const tris = earcut(flatCoords, holeIdx, 2);
    expect(tris.length).toBeGreaterThan(0);
    // Sum triangle areas and confirm it equals polygonAreaSqm (outer - hole), not outer alone
    let triArea = 0;
    for (let i = 0; i < tris.length; i += 3) {
      const i0 = tris[i] * 2;
      const i1 = tris[i + 1] * 2;
      const i2 = tris[i + 2] * 2;
      const ax = flatCoords[i0], ay = flatCoords[i0 + 1];
      const bx = flatCoords[i1], by = flatCoords[i1 + 1];
      const cx = flatCoords[i2], cy = flatCoords[i2 + 1];
      triArea += Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) * 0.5;
    }
    expect(triArea).toBeCloseTo(polygonAreaSqm(groundPoly), 1);

    // Pinched hourglass polygon produces disconnected setback pieces
    const hourglass = [
      [0, 0],
      [20, 0],
      [20, 12],
      [12, 16],
      [20, 20],
      [20, 32],
      [0, 32],
      [0, 20],
      [8, 16],
      [0, 12],
    ] as [number, number][];
    const pieces = insetPolygonByEdgeSetbacks(
      hourglass,
      hourglass.map(() => 3.0)
    );
    expect(pieces.length).toBe(2);
  });

  it('6. Rejects self-intersecting bowtie draw and catches small boundary crossings under strict tolerance', () => {
    const bowtie: LonLat[] = [
      [100.5833, 13.7283],
      [100.5837, 13.7287],
      [100.5837, 13.7283],
      [100.5833, 13.7287],
    ];
    const badRes = evaluatePlotFeasibility({
      ringLonLat: bowtie,
      facingEdgeIndices: [0],
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(badRes.isValidPolygon).toBe(false);
    expect(badRes.overallVerdict).toBe('FAIL');

    // Large plot mostly inside ย.10-8 (>99% inside) but poking ~2 m west past Soi Sukhumvit 55
    const subtleCross: LonLat[] = [
      [100.5805, 13.7280],
      [100.5845, 13.7280],
      [100.5845, 13.7290],
      [100.5805, 13.7290],
    ];
    const crossRes = evaluatePlotFeasibility({
      ringLonLat: subtleCross,
      facingEdgeIndices: [1],
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(crossRes.zoneCheck.status).toBe('CROSS_BOUNDARY');
    expect(crossRes.zoneCheck.outsideAreaSqm).toBeGreaterThan(0.5);
    expect(crossRes.overallVerdict).not.toBe('PASS');

    // Preset cross-boundary & out-of-zone
    const crossPresetRes = evaluatePlotFeasibility({
      ringLonLat: CROSS_BOUNDARY.ringLonLat,
      facingEdgeIndices: CROSS_BOUNDARY.facingEdgeIndices,
      selectedRoadId: CROSS_BOUNDARY.defaultRoadId,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(crossPresetRes.zoneCheck.status).toBe('CROSS_BOUNDARY');

    const outRes = evaluatePlotFeasibility({
      ringLonLat: OUT_OF_ZONE.ringLonLat,
      facingEdgeIndices: OUT_OF_ZONE.facingEdgeIndices,
      selectedRoadId: OUT_OF_ZONE.defaultRoadId,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(outRes.zoneCheck.status).toBe('OUTSIDE');
    expect(outRes.modeledChecksStatus).toBe('OUT_OF_V1_SCOPE');
    expect(outRes.overallVerdict).toBe('OUT_OF_V1_SCOPE');
    expect(outRes.theoreticalFarCapSqm).toBeNull();
    expect(outRes.envelope.setbackPolygons.length).toBe(0);
    expect(outRes.envelope.maxEnvelopeSliceAreaSqm).toBe(0);
    expect(outRes.concepts.length).toBe(0);
  });

  it('7. Narrow plot fails templates gracefully with the exact assumptions message', () => {
    const res = evaluatePlotFeasibility({
      ringLonLat: NARROW_STRIP.ringLonLat,
      facingEdgeIndices: NARROW_STRIP.facingEdgeIndices,
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(res.isValidPolygon).toBe(true);
    expect(res.concepts.length).toBe(0);
    expect(res.infeasibilityReason).toContain('No supported concept fits these assumptions');
    expect(res.infeasibilityReason?.toLowerCase()).not.toContain('unbuildable');
  });

  it('8. Unknown/unresolved road blocks PASS, Office<->Condo round-trip updates rules cleanly, and 15F tower fixture computes dynamically', () => {
    const unknownRes = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: DEMO_RECT.facingEdgeIndices,
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'UNKNOWN',
      buildingType: 'condo',
    });
    expect(unknownRes.overallVerdict).toBe('NEEDS_VERIFICATION');
    expect(unknownRes.concepts[0].checks.find((c) => c.id === 'clause-50-front')?.status).toBe(
      'NEEDS_VERIFICATION'
    );

    const unresolvedRoadRes = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: DEMO_RECT.facingEdgeIndices,
      selectedRoadId: 'UNRESOLVED',
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(unresolvedRoadRes.overallVerdict).toBe('NEEDS_VERIFICATION');

    // Condo -> Office -> Condo round trip
    const officeRes = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: DEMO_RECT.facingEdgeIndices,
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'office',
    });
    const office = officeRes.concepts[0];
    const studioOffice = officeRes.concepts[1];
    expect(officeRes.concepts.length).toBe(2);
    expect(office.id).toBe('office-6f-boutique');
    expect(office.modeledChecksStatus).toBe('PASS');
    expect(studioOffice.id).toBe('office-4f-courtyard');
    expect(studioOffice.totalHeightM).toBeCloseTo(14.5, 2);
    expect(studioOffice.governingFrontSetbackM).toBeCloseTo(1.0, 4);
    expect(studioOffice.modeledChecksStatus).toBe('PASS');
    expect(office.openSpace.bmaRequiredOpenSpaceSqm).toBeCloseTo(officeRes.plotAreaSqm * 0.1, 1);
    expect(office.openSpace.osrRequiredOpenSpaceSqm).toBeGreaterThan(
      office.openSpace.bmaRequiredOpenSpaceSqm
    );
    expect(office.checks.some((c) => c.id === 'clause-52-7-rear-walkway')).toBe(true);

    const backToCondoRes = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: DEMO_RECT.facingEdgeIndices,
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    const condo = backToCondoRes.concepts[0];
    expect(condo.openSpace.bmaRequiredOpenSpaceSqm).toBeCloseTo(backToCondoRes.plotAreaSqm * 0.3, 1);
    expect(condo.checks.some((c) => c.id === 'clause-52-7-rear-walkway')).toBe(false);
    // Office 6-level reference slice sum differs from Condo 7-level reference slice sum
    expect(officeRes.envelope.maxEnvelopeSliceAreaSqm).toBeLessThan(
      backToCondoRes.envelope.maxEnvelopeSliceAreaSqm
    );

    // 15F Tower fixture computed dynamically (FAILS on 8 m road, NEEDS_VERIFICATION or FAIL on 10 m demo)
    const tower8 = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: DEMO_RECT.facingEdgeIndices,
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_8M',
      buildingType: 'condo',
      evaluate15FloorTowerFixture: true,
    });
    expect(tower8.towerFixtureResult).toBeDefined();
    expect(tower8.towerFixtureResult!.overallVerdict).toBe('FAIL');
    expect(tower8.towerFixtureResult!.checks.find((c) => c.id === 'mr33-gate')?.status).toBe('FAIL');

    const tower10 = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: DEMO_RECT.facingEdgeIndices,
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
      evaluate15FloorTowerFixture: true,
    });
    expect(tower10.towerFixtureResult).toBeDefined();
    expect(tower10.towerFixtureResult!.overallVerdict).not.toBe('PASS');
  });

  it('9. Preserves the same physical frontage edge, setback, and 2:1 plane when polygon is drawn clockwise', () => {
    const ccwRes = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat, // [V0, V1, V2, V3], North edge V2->V3 is index 2
      facingEdgeIndices: [2],
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });

    const cwRing: LonLat[] = [...DEMO_RECT.ringLonLat].reverse(); // [V3, V2, V1, V0], North edge V3->V2 is index 0
    const cwRes = evaluatePlotFeasibility({
      ringLonLat: cwRing,
      facingEdgeIndices: [0],
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });

    expect(cwRes.roadAlignment.aligned).toBe(ccwRes.roadAlignment.aligned);
    expect(cwRes.envelope.governingFrontSetbackM).toBeCloseTo(
      ccwRes.envelope.governingFrontSetbackM,
      4
    );
    expect(cwRes.envelope.inwardUnitNormal![0]).toBeCloseTo(
      ccwRes.envelope.inwardUnitNormal![0],
      4
    );
    expect(cwRes.envelope.inwardUnitNormal![1]).toBeCloseTo(
      ccwRes.envelope.inwardUnitNormal![1],
      4
    );
    expect(cwRes.envelope.maxEnvelopeVolumeM3).toBeCloseTo(
      ccwRes.envelope.maxEnvelopeVolumeM3,
      2
    );
    expect(cwRes.envelope.maxEnvelopeSliceAreaSqm).toBeCloseTo(
      ccwRes.envelope.maxEnvelopeSliceAreaSqm,
      2
    );
    expect(cwRes.concepts[0].floors[6].max2to1AllowedAtFrontM).toBeCloseTo(
      ccwRes.concepts[0].floors[6].max2to1AllowedAtFrontM!,
      3
    );
  });

  it('10. Flags mismatched road/edge pairs and borderline ย.10-8 plots as NEEDS_VERIFICATION', () => {
    // South edge (#0) does NOT face Soi Sukhumvit 61 (which is north of the plot)
    const wrongEdgeRes = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: [0],
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(wrongEdgeRes.roadAlignment.aligned).toBe(false);
    expect(
      wrongEdgeRes.concepts[0].checks.find((c) => c.id === 'clause-50-front')?.status
    ).toBe('NEEDS_VERIFICATION');
    expect(
      wrongEdgeRes.concepts[0].checks.find((c) => c.id === 'clause-49-height-plane')?.status
    ).toBe('NEEDS_VERIFICATION');
    expect(wrongEdgeRes.overallVerdict).toBe('NEEDS_VERIFICATION');

    // Distant road name (Soi Thong Lo 4) on North edge (#2) also flags mismatch
    const thongLo4Id = NAMED_MAPPED_ROADS.find((r) => r.name.includes('Thong Lo 4'))!.id;
    const wrongRoadRes = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: [2],
      selectedRoadId: thongLo4Id,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(wrongRoadRes.roadAlignment.aligned).toBe(false);
    expect(wrongRoadRes.overallVerdict).toBe('NEEDS_VERIFICATION');

    // Borderline plot inside ย.10-8 within ~10 m of Soi Sukhumvit 55 boundary edge
    const borderlinePlot: LonLat[] = [
      [100.58068, 13.7280],
      [100.58108, 13.7280],
      [100.58108, 13.7284],
      [100.58068, 13.7284],
    ];
    const borderRes = evaluatePlotFeasibility({
      ringLonLat: borderlinePlot,
      facingEdgeIndices: [2],
      selectedRoadId: 'UNRESOLVED',
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(borderRes.zoneCheck.isApproximate).toBe(true);
    expect(borderRes.zoneCheck.status).toBe('BORDERLINE');
    expect(borderRes.concepts[0].checks.find((c) => c.id === 'zone-y10-8')?.status).toBe(
      'NEEDS_VERIFICATION'
    );
    expect(borderRes.overallVerdict).toBe('NEEDS_VERIFICATION');
  });

  it('11. Keeps checklist, floor table, and envelope consistent on wrong edge (8 m + Edge #1) and unresolved corner', () => {
    // 8 m + wrong Edge #1: road setup unresolved across ALL 3 outputs (no 10,210 m² envelope, no failing F7 flag, no PASS modeled status)
    const wrongEdge8m = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: [0],
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_8M',
      buildingType: 'condo',
    });
    expect(wrongEdge8m.roadAssessment.roadSetupResolved).toBe(false);
    expect(wrongEdge8m.envelope.roadSetupResolved).toBe(false);
    expect(wrongEdge8m.envelope.maxEnvelopeSliceAreaSqm).toBe(0);
    expect(wrongEdge8m.envelope.maxEnvelopeVolumeM3).toBe(0);
    expect(wrongEdge8m.modeledChecksStatus).toBe('NEEDS_VERIFICATION');
    expect(wrongEdge8m.overallVerdict).toBe('NEEDS_VERIFICATION');
    expect(wrongEdge8m.concepts[0].floors[6].fits2to1AtTopElevation).toBeNull();
    expect(
      wrongEdge8m.concepts[0].checks.find((c) => c.id === 'clause-50-front')?.status
    ).toBe('NEEDS_VERIFICATION');
    expect(
      wrongEdge8m.concepts[0].checks.find((c) => c.id === 'clause-49-height-plane')?.status
    ).toBe('NEEDS_VERIFICATION');

    // Valid aligned Edge #3, but cornerConditionUnresolved = true on 8 m and 10 m
    for (const mode of ['DEMO_8M', 'DEMO_10M'] as const) {
      const cornerRes = evaluatePlotFeasibility({
        ringLonLat: DEMO_RECT.ringLonLat,
        facingEdgeIndices: [2],
        selectedRoadId: SUKHUMVIT_61_ROAD_ID,
        cornerConditionUnresolved: true,
        roadWidthMode: mode,
        buildingType: 'condo',
      });
      expect(cornerRes.roadAssessment.roadSetupResolved).toBe(false);
      expect(cornerRes.envelope.roadSetupResolved).toBe(false);
      expect(cornerRes.envelope.maxEnvelopeSliceAreaSqm).toBe(0);
      expect(cornerRes.modeledChecksStatus).toBe('NEEDS_VERIFICATION');
      expect(cornerRes.concepts[0].floors[6].fits2to1AtTopElevation).toBeNull();
      expect(
        cornerRes.concepts[0].checks.find((c) => c.id === 'clause-50-front')?.status
      ).toBe('NEEDS_VERIFICATION');
      expect(
        cornerRes.concepts[0].checks.find((c) => c.id === 'clause-49-height-plane')?.status
      ).toBe('NEEDS_VERIFICATION');
    }
  });

  it('12. Validates empty, 2-point, and invalid rings first without crashing', () => {
    const emptyRes = evaluatePlotFeasibility({
      ringLonLat: [],
      facingEdgeIndices: [0],
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(emptyRes.isValidPolygon).toBe(false);
    expect(emptyRes.validationError).toBeTruthy();
    expect(emptyRes.concepts.length).toBe(0);
    expect(emptyRes.modeledChecksStatus).toBe('FAIL');
    expect(emptyRes.overallVerdict).toBe('FAIL');

    const twoPtRes = evaluatePlotFeasibility({
      ringLonLat: [
        [100.5833, 13.7283],
        [100.5837, 13.7283],
      ],
      facingEdgeIndices: [0],
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(twoPtRes.isValidPolygon).toBe(false);
    expect(twoPtRes.validationError).toContain('at least 3 vertices');
    expect(twoPtRes.concepts.length).toBe(0);
    expect(twoPtRes.overallVerdict).toBe('FAIL');
  });

  it('13. Formats actionable distance-mismatch copy, keeps distinct mismatch messages, and matches highlighted edge on CW plots', () => {
    const ekkamai1 = NAMED_MAPPED_ROADS.find((r) => r.name.includes('Soi Ekkamai 1'))!;
    const farRes = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: [2], // Edge #3
      selectedRoadId: ekkamai1.id,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(farRes.roadAlignment.aligned).toBe(false);
    expect(farRes.roadAssessment.roadSetupResolved).toBe(false);
    expect(farRes.envelope.roadSetupResolved).toBe(false);
    expect(farRes.envelope.maxEnvelopeSliceAreaSqm).toBe(0);
    expect(farRes.roadAssessment.reason).toContain('Soi Ekkamai 1');
    expect(farRes.roadAssessment.reason).toContain('is too far from Edge #3 to model this frontage');
    expect(farRes.roadAssessment.reason).toContain('m to the mapped centerline)');
    expect(farRes.roadAssessment.reason).toContain("If it isn't listed, choose 'Road not listed / unknown'.");
    expect(farRes.roadAssessment.reason).not.toContain('does not plausibly face');

    // Clockwise ring [V3, V2, V1, V0]: highlighted Edge #1 (idx 0) is North; highlighted Edge #3 (idx 2) is South
    const cwRing: LonLat[] = [...DEMO_RECT.ringLonLat].reverse();
    const cwFarRes = evaluatePlotFeasibility({
      ringLonLat: cwRing,
      facingEdgeIndices: [0], // Highlighted Edge #1 on CW polygon (remapped to CCW idx 2 internally)
      selectedRoadId: ekkamai1.id,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(cwFarRes.roadAssessment.reason).toContain('Edge #1');
    expect(cwFarRes.roadAssessment.reason).not.toContain('Edge #3');

    const cwSouthWrongRes = evaluatePlotFeasibility({
      ringLonLat: cwRing,
      facingEdgeIndices: [2], // Highlighted Edge #3 on CW polygon (South edge) vs Soi Sukhumvit 61 (North)
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(cwSouthWrongRes.roadAlignment.aligned).toBe(false);
    expect(cwSouthWrongRes.roadAssessment.reason).toContain('Edge #3');

    // Wrong side (<= 28 m away, behind/inside selected edge) uses distinct wrong-side message
    const wrongSideRes = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: [0], // South edge facing Northward road? Wait: check opposite inward edge
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(wrongSideRes.roadAlignment.aligned).toBe(false);

    // East edge (#2, idx 1) vs Soi Sukhumvit 61 is within 28 m at corner/angle -> distinct non-distance message
    const angleOrSideRes = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: [1], // East edge #2
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(angleOrSideRes.roadAlignment.aligned).toBe(false);
    expect(angleOrSideRes.roadAssessment.reason).not.toContain('is too far from');
    expect(angleOrSideRes.roadAssessment.reason).toContain('Edge #2');

    // Unresolved corner and unknown width keep distinct messages
    const cornerRes = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: [2],
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      cornerConditionUnresolved: true,
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(cornerRes.roadAssessment.reason).toContain('Corner / opposite road boundary marked unresolved');

    const unknownWidthRes = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: [2],
      selectedRoadId: SUKHUMVIT_61_ROAD_ID,
      roadWidthMode: 'UNKNOWN',
      buildingType: 'condo',
    });
    expect(unknownWidthRes.roadAssessment.reason).toContain('Road width is unknown/unverified');

    const unresolvedOpt = NAMED_MAPPED_ROADS.find((r) => r.id === 'UNRESOLVED')!;
    expect(unresolvedOpt.name).toBe('Road not listed / unknown');
    const unresolvedRes = evaluatePlotFeasibility({
      ringLonLat: DEMO_RECT.ringLonLat,
      facingEdgeIndices: [2],
      selectedRoadId: 'UNRESOLVED',
      roadWidthMode: 'DEMO_10M',
      buildingType: 'condo',
    });
    expect(unresolvedRes.roadAssessment.roadSetupResolved).toBe(false);
    expect(unresolvedRes.envelope.roadSetupResolved).toBe(false);
    expect(unresolvedRes.roadAssessment.reason).toContain('Road not listed / unknown');
    expect(
      unresolvedRes.concepts[0].checks.find((c) => c.id === 'clause-50-front')?.status
    ).toBe('NEEDS_VERIFICATION');
    expect(
      unresolvedRes.concepts[0].checks.find((c) => c.id === 'clause-49-height-plane')?.status
    ).toBe('NEEDS_VERIFICATION');
  });
});
