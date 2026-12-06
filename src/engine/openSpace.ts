import {
  differencePolys,
  insetPolygonByEdgeSetbacks,
  intersectPolys,
  multiPolygonAreaSqm,
  polygonAreaSqm,
  unionPolys,
} from './geometry';
import type { BuildingType, MultiPolygon2D, OpenSpaceBreakdown, Polygon2D } from './types';

/**
 * Modeling assumption (not a statutory rule): exclude planting strips narrower than ~1.0 m
 * from qualifying permeable planting.
 */
export const MODELING_MIN_PLANTING_WIDTH_M = 1.0;

export interface OpenSpaceInputs {
  plotPoly: Polygon2D;
  groundFootprintPolys: Polygon2D[];
  coveredProjectionsPolys: Polygon2D[];
  uncoveredHardscapePolys: Polygon2D[];
  explicitPlantingPolys: Polygon2D[];
  buildingType: BuildingType;
  totalGfaSqm: number;
}

function isAtLeastMinWidth(poly: Polygon2D, minWidthM: number): boolean {
  if (poly.length === 0 || polygonAreaSqm(poly) < 0.25) return false;
  const insetRadius = minWidthM * 0.49;
  const ring = poly[0];
  const setbacks = ring.map(() => insetRadius);
  const core = insetPolygonByEdgeSetbacks(ring, setbacks);
  return multiPolygonAreaSqm(core) > 1e-3;
}

/**
 * Computes qualifying open space (BMA Clause 52 + 2013 Clause 17(2)) and
 * water-permeable planting from disjoint 2D geometry without double-subtracting
 * overlapping covered canopies over driveways.
 */
export function evaluateOpenSpaceGeometry(inputs: OpenSpaceInputs): OpenSpaceBreakdown {
  const {
    plotPoly,
    groundFootprintPolys,
    coveredProjectionsPolys,
    uncoveredHardscapePolys,
    explicitPlantingPolys,
    buildingType,
    totalGfaSqm,
  } = inputs;

  const plotMp: MultiPolygon2D = [plotPoly];
  const plotAreaSqm = polygonAreaSqm(plotPoly);

  const groundFootprint = intersectPolys(groundFootprintPolys, plotMp);
  const groundFootprintSqm = multiPolygonAreaSqm(groundFootprint);

  // 1. Land outside ground building footprint
  const unbuiltPlot = differencePolys(plotMp, groundFootprint);

  // 2. Covered projections (canopies, overhangs): count toward NEITHER open space NOR planting.
  // Subtracted ONCE from unbuiltPlot before splitting hardscape vs planting.
  const nonQualifyingCovered = intersectPolys(coveredProjectionsPolys, unbuiltPlot);
  const nonQualifyingCoveredSqm = multiPolygonAreaSqm(nonQualifyingCovered);

  const uncoveredUnbuilt = differencePolys(unbuiltPlot, nonQualifyingCovered);

  // 3. Qualifying uncovered hardscape (driveway / uncovered surface parking NOT under a canopy):
  // counts toward qualifying open space (ที่ว่าง), NOT toward permeable planting.
  const qualifyingUncoveredHardscape = intersectPolys(uncoveredHardscapePolys, uncoveredUnbuilt);
  const qualifyingUncoveredHardscapeSqm = multiPolygonAreaSqm(qualifyingUncoveredHardscape);

  // 4. Explicit planting polygons inside remaining unbuilt, uncovered, non-hardscape land
  const availableForPlanting = differencePolys(uncoveredUnbuilt, qualifyingUncoveredHardscape);
  const validPlantingPieces: Polygon2D[] = [];
  const excludedSlivers: Polygon2D[] = [];

  for (const candidate of explicitPlantingPolys) {
    const clippedPieces = intersectPolys([candidate], availableForPlanting);
    for (const poly of clippedPieces) {
      if (isAtLeastMinWidth(poly, MODELING_MIN_PLANTING_WIDTH_M)) {
        validPlantingPieces.push(poly);
      } else {
        excludedSlivers.push(poly);
      }
    }
  }

  const validPlanting = unionPolys(validPlantingPieces);
  const explicitPlantingSqm = multiPolygonAreaSqm(validPlanting);
  const excludedNarrowSliverSqm = multiPolygonAreaSqm(excludedSlivers);

  // Every uncovered square meter outside building footprint & canopies qualifies as BMA ที่ว่าง
  const qualifyingOpenSpaceSqm = multiPolygonAreaSqm(uncoveredUnbuilt);

  const bmaRatio = buildingType === 'condo' ? 0.3 : 0.1;
  const bmaRequiredOpenSpaceSqm = plotAreaSqm * bmaRatio;
  const osrRequiredOpenSpaceSqm = totalGfaSqm * 0.04;
  const bindingOpenSpaceMinSqm = Math.max(bmaRequiredOpenSpaceSqm, osrRequiredOpenSpaceSqm);
  const requiredPermeablePlantingSqm = qualifyingOpenSpaceSqm * 0.5;

  return {
    plotAreaSqm,
    groundFootprintSqm,
    nonQualifyingCoveredSqm,
    qualifyingUncoveredHardscapeSqm,
    explicitPlantingSqm,
    excludedNarrowSliverSqm,
    qualifyingOpenSpaceSqm,
    bmaRequiredOpenSpaceSqm,
    osrRequiredOpenSpaceSqm,
    bindingOpenSpaceMinSqm,
    requiredPermeablePlantingSqm,
    polygons: {
      covered: nonQualifyingCovered,
      hardscape: qualifyingUncoveredHardscape,
      planting: validPlanting,
      excludedSlivers,
    },
  };
}
