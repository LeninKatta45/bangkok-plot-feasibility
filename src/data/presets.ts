import type { LonLat, NamedRoadOption } from '../engine/types';
import nearbyContext from './nearby_osm_context.json';

export interface PlotPreset {
  id: string;
  label: string;
  description: string;
  ringLonLat: LonLat[];
  facingEdgeIndices: number[];
  defaultRoadId: string | null;
}

/**
 * Named mapped roads extracted from OpenStreetMap (ODbL 1.0) around the demo site,
 * plus an explicit "Unresolved / No Mapped Road Linked" state.
 */
export const NAMED_MAPPED_ROADS: NamedRoadOption[] = (() => {
  const grouped = new Map<string, NamedRoadOption>();
  for (const r of nearbyContext.roads) {
    const displayName = r.nameEn ? `${r.nameEn} (${r.name})` : r.name;
    if (!displayName) continue;
    const existing = grouped.get(displayName);
    const seg = r.coordinates as LonLat[];
    if (!existing) {
      grouped.set(displayName, {
        id: `osm-road-${r.osmWayId}`,
        name: displayName,
        nameTh: r.name,
        highwayClass: r.highway,
        coordinates: seg,
        segments: [seg],
        source: 'OSM_ODBL',
        osmWayId: r.osmWayId,
        note: 'OSM ODbL-1.0 centerline; legal ROW unverified from map geometry',
      });
    } else {
      existing.segments.push(seg);
      if (seg.length > existing.coordinates.length) {
        existing.coordinates = seg;
      }
    }
  }
  const sorted = Array.from(grouped.values()).sort((a, b) => a.name.localeCompare(b.name));
  return [
    ...sorted,
    {
      id: 'UNRESOLVED',
      name: 'Unresolved / No Mapped Road Linked',
      highwayClass: 'unknown',
      coordinates: [],
      segments: [],
      source: 'UNRESOLVED',
      note: 'Triggers Needs Verification on road-dependent rules',
    },
  ];
})();

export const PLOT_PRESETS: PlotPreset[] = [
  {
    id: 'demo-rect',
    label: 'Demo Rectangle (~1,914.6 m²)',
    description: 'Illustrative demo rectangle (100.5833–100.5837°E, 13.7283–13.7287°N) inside ย.10-8. Not a surveyed โฉนด.',
    // V0(SW) -> V1(SE) -> V2(NE) -> V3(NW)
    // Edge #3 (index 2: NE->NW, North edge facing Soi Sukhumvit 61)
    ringLonLat: [
      [100.5833, 13.7283],
      [100.5837, 13.7283],
      [100.5837, 13.7287],
      [100.5833, 13.7287],
    ],
    facingEdgeIndices: [2],
    defaultRoadId:
      NAMED_MAPPED_ROADS.find((r) => r.name.includes('Sukhumvit 61'))?.id ??
      NAMED_MAPPED_ROADS[0]?.id ??
      'UNRESOLVED',
  },
  {
    id: 'concave-l',
    label: 'Concave L-Shape (~2,244 m²)',
    description: 'Non-rectangular concave L-shaped plot inside ย.10-8 with an interior notch.',
    ringLonLat: [
      [100.58325, 13.72825],
      [100.58375, 13.72825],
      [100.58375, 13.72875],
      [100.5835, 13.72875],
      [100.5835, 13.7285],
      [100.58325, 13.7285],
    ],
    facingEdgeIndices: [2],
    defaultRoadId:
      NAMED_MAPPED_ROADS.find((r) => r.name.includes('Sukhumvit 61'))?.id ??
      NAMED_MAPPED_ROADS[0]?.id ??
      'UNRESOLVED',
  },
  {
    id: 'narrow-strip',
    label: 'Narrow Strip (~300 m², 7.5 m × 40 m)',
    description: 'Narrow strip inside ย.10-8 where Clause 54/55 setbacks leave insufficient usable width.',
    ringLonLat: [
      [100.5833, 13.7283],
      [100.58367, 13.7283],
      [100.58367, 13.728368],
      [100.5833, 13.728368],
    ],
    facingEdgeIndices: [1],
    defaultRoadId:
      NAMED_MAPPED_ROADS.find((r) => r.name.includes('Sukhumvit 61'))?.id ??
      NAMED_MAPPED_ROADS[0]?.id ??
      'UNRESOLVED',
  },
  {
    id: 'cross-boundary',
    label: 'Cross-Boundary Plot (Straddles ย.10-8)',
    description: 'Test polygon straddling the western ย.10-8 boundary along Soi Sukhumvit 55.',
    ringLonLat: [
      [100.5802, 13.7278],
      [100.5809, 13.7278],
      [100.5809, 13.7282],
      [100.5802, 13.7282],
    ],
    facingEdgeIndices: [3],
    defaultRoadId: 'UNRESOLVED',
  },
  {
    id: 'out-of-zone',
    label: 'Out-of-Zone Plot (West of Thonglor)',
    description: 'Test polygon located west of Soi Sukhumvit 55 outside supported zone ย.10-8.',
    ringLonLat: [
      [100.5784, 13.7278],
      [100.5789, 13.7278],
      [100.5789, 13.7282],
      [100.5784, 13.7282],
    ],
    facingEdgeIndices: [1],
    defaultRoadId: 'UNRESOLVED',
  },
];
