export type LonLat = [number, number]; // [lon, lat]
export type Point2D = [number, number]; // [xMeters, yMeters] in local ENU around origin
export type Ring2D = Point2D[];
export type Polygon2D = Ring2D[]; // [outerRing, ...holeRings]
export type MultiPolygon2D = Polygon2D[];

export type RoadWidthMode = 'DEMO_10M' | 'DEMO_8M' | 'USER_SUPPLIED' | 'UNKNOWN';
export type BuildingType = 'condo' | 'office';
export type CheckStatus = 'PASS' | 'FAIL' | 'NEEDS_VERIFICATION' | 'OUT_OF_V1_SCOPE';

export interface NamedRoadOption {
  id: string;
  name: string;
  nameTh?: string;
  highwayClass: string;
  coordinates: LonLat[];
  segments: LonLat[][];
  source: 'OSM_ODBL' | 'UNRESOLVED';
  osmWayId?: number;
  note?: string;
}

export interface RoadEdgeAlignment {
  aligned: boolean;
  minDistanceM: number | null;
  reason: string;
}

export interface RoadSetupAssessment {
  roadSetupResolved: boolean;
  roadWidthM: number | null;
  aligned: boolean;
  cornerUnresolved: boolean;
  minDistanceM: number | null;
  reason: string;
}

export interface PlotInput {
  ringLonLat: LonLat[];
  facingEdgeIndices: number[];
  selectedRoadId: string | null;
  cornerConditionUnresolved?: boolean;
  roadWidthMode: RoadWidthMode;
  userSuppliedRowM?: number;
  buildingType: BuildingType;
  /** Optional unit-test fixture override to evaluate a custom ground front setback against Clause 55 */
  customConceptFrontSetbackOverrideM?: number;
  /** Optional unit-test fixture to run the 15-floor MR 33 tower through geometry & rules */
  evaluate15FloorTowerFixture?: boolean;
}

export interface RuleCheckItem {
  id: string;
  title: string;
  clause: string;
  status: CheckStatus;
  category: 'MODELED' | 'SITE_VERIFICATION' | 'V1_SCOPE';
  isAssumption: boolean;
  detail: string;
  limitText?: string;
  actualText?: string;
}

export interface OpenSpaceBreakdown {
  plotAreaSqm: number;
  groundFootprintSqm: number;
  nonQualifyingCoveredSqm: number;
  qualifyingUncoveredHardscapeSqm: number;
  explicitPlantingSqm: number;
  excludedNarrowSliverSqm: number;
  qualifyingOpenSpaceSqm: number;
  bmaRequiredOpenSpaceSqm: number;
  osrRequiredOpenSpaceSqm: number;
  bindingOpenSpaceMinSqm: number;
  requiredPermeablePlantingSqm: number;
  polygons: {
    covered: Polygon2D[];
    hardscape: Polygon2D[];
    planting: Polygon2D[];
    excludedSlivers: Polygon2D[];
  };
}

export interface FloorSpec {
  label: string;
  use: string;
  baseElevationM: number;
  floorHeightM: number;
  topElevationM: number;
  areaSqm: number;
  footprintLocal: Polygon2D[];
  fitsSetbackAtFloor: boolean;
  fits2to1AtTopElevation: boolean | null;
  max2to1AllowedAtFrontM: number | null;
}

export interface ConceptDesign {
  id: string;
  name: string;
  typology: string;
  totalHeightM: number;
  totalGfaSqm: number;
  achievedFar: number;
  floors: FloorSpec[];
  openSpace: OpenSpaceBreakdown;
  governingFrontSetbackM: number;
  clause50FrontSetbackM: number | null;
  clause55ClearSpaceM: number;
  clause54SideRearSetbackM: number;
  modeledChecksStatus: 'PASS' | 'FAIL' | 'NEEDS_VERIFICATION';
  overallVerdict: CheckStatus;
  checks: RuleCheckItem[];
}

export interface ZoneCheckResult {
  status: 'INSIDE' | 'BORDERLINE' | 'CROSS_BOUNDARY' | 'OUTSIDE';
  insideAreaSqm: number;
  outsideAreaSqm: number;
  maxProtrusionM: number;
  minDistToBoundaryM: number;
  isApproximate: boolean;
  detail: string;
  sourceLabel: string;
}

export interface EnvelopeSummary {
  roadSetupResolved: boolean;
  scenarioRoadWidthM: number | null;
  v1HeightCapM: number;
  modeledForHeightOver15M: boolean;
  clause50FrontSetbackM: number | null;
  governingFrontSetbackM: number;
  sideRearSetbackM: number;
  setbackPolygons: Polygon2D[];
  maxEnvelopeVolumeM3: number;
  maxEnvelopeSliceAreaSqm: number;
  frontEdgeLine: [Point2D, Point2D] | null;
  inwardUnitNormal: Point2D | null;
  simplifiedPlaneAssumptions: string[];
}

export interface FeasibilityResult {
  isValidPolygon: boolean;
  validationError?: string;
  plotAreaSqm: number;
  perimeterM: number;
  centroidLonLat: LonLat;
  originLonLat: LonLat;
  localPlotRing: Ring2D;
  zoneCheck: ZoneCheckResult;
  roadAlignment: RoadEdgeAlignment;
  roadAssessment: RoadSetupAssessment;
  theoreticalFarCapSqm: number | null;
  envelope: EnvelopeSummary;
  shortEnvelope: EnvelopeSummary;
  concepts: ConceptDesign[];
  towerFixtureResult?: ConceptDesign;
  infeasibilityReason?: string;
  modeledChecksStatus: 'PASS' | 'FAIL' | 'NEEDS_VERIFICATION' | 'OUT_OF_V1_SCOPE';
  overallVerdict: CheckStatus;
  ruleSummary: RuleCheckItem[];
  v1Exclusions: string[];
}
