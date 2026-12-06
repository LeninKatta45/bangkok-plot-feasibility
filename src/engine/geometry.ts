import polygonClipping from 'polygon-clipping';
import type { LonLat, MultiPolygon2D, Point2D, Polygon2D, Ring2D } from './types';

const WGS84_A = 6378137.0;
const WGS84_E2 = 0.00669437999014;
const DEG_TO_RAD = Math.PI / 180;

export function getMetersPerDegree(latDeg: number): { mPerLon: number; mPerLat: number } {
  const phi = latDeg * DEG_TO_RAD;
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const denom = Math.sqrt(1 - WGS84_E2 * sinPhi * sinPhi);
  const mPerLon = (DEG_TO_RAD * WGS84_A * cosPhi) / denom;
  const mPerLat = (DEG_TO_RAD * WGS84_A * (1 - WGS84_E2)) / (denom * denom * denom);
  return { mPerLon, mPerLat };
}

export function lonLatToLocal(pt: LonLat, origin: LonLat): Point2D {
  const { mPerLon, mPerLat } = getMetersPerDegree(origin[1]);
  return [(pt[0] - origin[0]) * mPerLon, (pt[1] - origin[1]) * mPerLat];
}

export function localToLonLat(pt: Point2D, origin: LonLat): LonLat {
  const { mPerLon, mPerLat } = getMetersPerDegree(origin[1]);
  return [origin[0] + pt[0] / mPerLon, origin[1] + pt[1] / mPerLat];
}

export function stripClosingPoint(ring: Point2D[]): Ring2D {
  if (ring.length < 2) return ring.slice();
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-9) {
    return ring.slice(0, -1);
  }
  return ring.slice();
}

export function ensureClosedRing(ring: Ring2D): Ring2D {
  const open = stripClosingPoint(ring);
  if (open.length === 0) return [];
  return [...open, [open[0][0], open[0][1]]];
}

export function signedRingArea(ring: Ring2D): number {
  const open = stripClosingPoint(ring);
  if (open.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < open.length; i++) {
    const [x1, y1] = open[i];
    const [x2, y2] = open[(i + 1) % open.length];
    sum += x1 * y2 - x2 * y1;
  }
  return 0.5 * sum;
}

export function ensureCCW(ring: Ring2D): Ring2D {
  const open = stripClosingPoint(ring);
  return signedRingArea(open) < 0 ? [...open].reverse() : open;
}

/**
 * Normalizes a ring to CCW while remapping edge indices so the same physical edges
 * remain selected even if the input polygon was drawn clockwise.
 */
export function ensureCCWWithEdgeIndices(
  ring: Ring2D,
  edgeIndices: number[]
): { ring: Ring2D; edgeIndices: number[]; wasReversed: boolean } {
  const open = stripClosingPoint(ring);
  const n = open.length;
  if (n < 3) return { ring: open, edgeIndices: [], wasReversed: false };
  if (signedRingArea(open) >= 0) {
    return {
      ring: open,
      edgeIndices: edgeIndices.map((idx) => ((idx % n) + n) % n),
      wasReversed: false,
    };
  }
  const reversed = [...open].reverse();
  const remapped = edgeIndices.map((idx) => {
    const norm = ((idx % n) + n) % n;
    return (n - 2 - norm + n) % n;
  });
  return { ring: reversed, edgeIndices: remapped, wasReversed: true };
}

export function ensureCW(ring: Ring2D): Ring2D {
  const open = stripClosingPoint(ring);
  return signedRingArea(open) > 0 ? [...open].reverse() : open;
}

export function ringAreaSqm(ring: Ring2D): number {
  return Math.abs(signedRingArea(ring));
}

export function polygonAreaSqm(poly: Polygon2D): number {
  if (poly.length === 0) return 0;
  let area = ringAreaSqm(poly[0]);
  for (let i = 1; i < poly.length; i++) {
    area -= ringAreaSqm(poly[i]);
  }
  return Math.max(0, area);
}

export function multiPolygonAreaSqm(mp: MultiPolygon2D): number {
  return mp.reduce((acc, p) => acc + polygonAreaSqm(p), 0);
}

export function ringPerimeterM(ring: Ring2D): number {
  const open = stripClosingPoint(ring);
  if (open.length < 2) return 0;
  let len = 0;
  for (let i = 0; i < open.length; i++) {
    const [x1, y1] = open[i];
    const [x2, y2] = open[(i + 1) % open.length];
    len += Math.hypot(x2 - x1, y2 - y1);
  }
  return len;
}

export function ringCentroid(ring: Ring2D): Point2D {
  const open = stripClosingPoint(ring);
  if (open.length === 0) return [0, 0];
  let cx = 0;
  let cy = 0;
  let twiceArea = 0;
  for (let i = 0; i < open.length; i++) {
    const [x1, y1] = open[i];
    const [x2, y2] = open[(i + 1) % open.length];
    const cross = x1 * y2 - x2 * y1;
    twiceArea += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  if (Math.abs(twiceArea) < 1e-8) {
    const sx = open.reduce((s, p) => s + p[0], 0) / open.length;
    const sy = open.reduce((s, p) => s + p[1], 0) / open.length;
    return [sx, sy];
  }
  return [cx / (3 * twiceArea), cy / (3 * twiceArea)];
}

function orient(a: Point2D, b: Point2D, c: Point2D): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function onSegment(a: Point2D, b: Point2D, p: Point2D): boolean {
  return (
    Math.min(a[0], b[0]) - 1e-9 <= p[0] &&
    p[0] <= Math.max(a[0], b[0]) + 1e-9 &&
    Math.min(a[1], b[1]) - 1e-9 <= p[1] &&
    p[1] <= Math.max(a[1], b[1]) + 1e-9
  );
}

export function segmentsIntersect(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): boolean {
  const o1 = orient(a1, a2, b1);
  const o2 = orient(a1, a2, b2);
  const o3 = orient(b1, b2, a1);
  const o4 = orient(b1, b2, a2);
  if ((o1 > 1e-9 && o2 < -1e-9 || o1 < -1e-9 && o2 > 1e-9) &&
      (o3 > 1e-9 && o4 < -1e-9 || o3 < -1e-9 && o4 > 1e-9)) {
    return true;
  }
  if (Math.abs(o1) <= 1e-9 && onSegment(a1, a2, b1)) return true;
  if (Math.abs(o2) <= 1e-9 && onSegment(a1, a2, b2)) return true;
  if (Math.abs(o3) <= 1e-9 && onSegment(b1, b2, a1)) return true;
  if (Math.abs(o4) <= 1e-9 && onSegment(b1, b2, a2)) return true;
  return false;
}

export function isSimplePolygon(ring: Ring2D): boolean {
  const open = stripClosingPoint(ring);
  const n = open.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a1 = open[i];
    const a2 = open[(i + 1) % n];
    if (Math.hypot(a2[0] - a1[0], a2[1] - a1[1]) < 1e-6) return false;
    for (let j = i + 1; j < n; j++) {
      // Adjacent edges share a vertex
      if (j === (i + 1) % n || i === (j + 1) % n) continue;
      const b1 = open[j];
      const b2 = open[(j + 1) % n];
      if (segmentsIntersect(a1, a2, b1, b2)) return false;
    }
  }
  return true;
}

export function pointInRing(pt: Point2D, ring: Ring2D): boolean {
  const open = stripClosingPoint(ring);
  let inside = false;
  for (let i = 0, j = open.length - 1; i < open.length; j = i++) {
    const [xi, yi] = open[i];
    const [xj, yj] = open[j];
    const intersect =
      yi > pt[1] !== yj > pt[1] &&
      pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi + 1e-18) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointToSegmentDistM(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-12) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

export function pointToRingBoundaryDistM(p: Point2D, ring: Ring2D): number {
  const open = stripClosingPoint(ring);
  let best = Infinity;
  for (let i = 0; i < open.length; i++) {
    const d = pointToSegmentDistM(p, open[i], open[(i + 1) % open.length]);
    if (d < best) best = d;
  }
  return best;
}

function snapCoord(v: number): number {
  const s = Math.round(v * 1e6) / 1e6;
  return Object.is(s, -0) ? 0 : s;
}

function toClipPoly(poly: Polygon2D): polygonClipping.Polygon {
  return poly.map((r, idx) => {
    const oriented = idx === 0 ? ensureCCW(r) : ensureCW(r);
    return ensureClosedRing(oriented).map(([x, y]) => [snapCoord(x), snapCoord(y)]);
  });
}

function toClipMulti(mp: MultiPolygon2D): polygonClipping.MultiPolygon {
  return mp.filter((p) => p.length > 0 && stripClosingPoint(p[0]).length >= 3).map(toClipPoly);
}

function fromClipMulti(res: polygonClipping.MultiPolygon): MultiPolygon2D {
  const out: MultiPolygon2D = [];
  for (const poly of res) {
    if (poly.length === 0) continue;
    const rings: Polygon2D = [];
    for (let i = 0; i < poly.length; i++) {
      const open = stripClosingPoint(poly[i] as Point2D[]);
      if (open.length >= 3 && ringAreaSqm(open) > 1e-4) {
        rings.push(i === 0 ? ensureCCW(open) : ensureCW(open));
      }
    }
    if (rings.length > 0 && polygonAreaSqm(rings) > 1e-3) {
      out.push(rings);
    }
  }
  return out;
}

export function unionPolys(a: MultiPolygon2D, b: MultiPolygon2D = []): MultiPolygon2D {
  const all = [...toClipMulti(a), ...toClipMulti(b)];
  if (all.length === 0) return [];
  if (all.length === 1) return fromClipMulti([all[0]]);
  return fromClipMulti(polygonClipping.union(all[0], ...all.slice(1)));
}

export function intersectPolys(a: MultiPolygon2D, b: MultiPolygon2D): MultiPolygon2D {
  const ca = toClipMulti(a);
  const cb = toClipMulti(b);
  if (ca.length === 0 || cb.length === 0) return [];
  return fromClipMulti(polygonClipping.intersection(ca, cb));
}

export function differencePolys(a: MultiPolygon2D, b: MultiPolygon2D): MultiPolygon2D {
  const ca = toClipMulti(a);
  const cb = toClipMulti(b);
  if (ca.length === 0) return [];
  if (cb.length === 0) return fromClipMulti(ca);
  return fromClipMulti(polygonClipping.difference(ca, cb));
}

/**
 * Create a Euclidean capsule buffer polygon of radius `r` around segment A->B.
 * Uses 16-sided semicircular endcaps so concave vertex corners get smooth Euclidean setbacks.
 */
export function buildSegmentCapsule(a: Point2D, b: Point2D, r: number, capSegments = 8): Polygon2D {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-8) {
    const pts: Ring2D = [];
    for (let i = 0; i < capSegments * 2; i++) {
      const ang = (2 * Math.PI * i) / (capSegments * 2);
      pts.push([a[0] + r * Math.cos(ang), a[1] + r * Math.sin(ang)]);
    }
    return [ensureCCW(pts)];
  }
  const baseAngle = Math.atan2(dy, dx);
  const pts: Ring2D = [];
  // Semicircle around B from baseAngle - pi/2 to baseAngle + pi/2
  for (let i = 0; i <= capSegments; i++) {
    const ang = baseAngle - Math.PI / 2 + (Math.PI * i) / capSegments;
    pts.push([b[0] + r * Math.cos(ang), b[1] + r * Math.sin(ang)]);
  }
  // Semicircle around A from baseAngle + pi/2 to baseAngle + 3*pi/2
  for (let i = 0; i <= capSegments; i++) {
    const ang = baseAngle + Math.PI / 2 + (Math.PI * i) / capSegments;
    pts.push([a[0] + r * Math.cos(ang), a[1] + r * Math.sin(ang)]);
  }
  return [ensureCCW(pts)];
}

/**
 * Inward offset of a simple polygon with per-edge setback distances.
 * Subtracts Euclidean segment capsules from the polygon using polygon-clipping,
 * preserving concave geometry and disconnected pieces cleanly.
 */
export function insetPolygonByEdgeSetbacks(
  outerRing: Ring2D,
  edgeSetbacksM: number[]
): MultiPolygon2D {
  const open = ensureCCW(outerRing);
  if (open.length < 3) return [];
  let acc: MultiPolygon2D = [[open]];
  for (let i = 0; i < open.length; i++) {
    const s = edgeSetbacksM[i] ?? 0;
    if (s > 1e-4) {
      const cap = buildSegmentCapsule(open[i], open[(i + 1) % open.length], s, 8);
      acc = differencePolys(acc, [cap]);
      if (acc.length === 0) return [];
    }
  }
  return acc;
}

/**
 * Clip a MultiPolygon2D to the half-plane where dot(p - origin, normal) >= dMin
 * and/or dot(p - origin, normal) <= dMax.
 */
export function clipMultiPolygonToDistanceBand(
  mp: MultiPolygon2D,
  origin: Point2D,
  unitNormal: Point2D,
  dMin: number,
  dMax: number
): MultiPolygon2D {
  if (mp.length === 0 || dMax <= dMin + 1e-6) return [];
  const tangent: Point2D = [-unitNormal[1], unitNormal[0]];
  const span = 5000;
  const p0: Point2D = [
    origin[0] + unitNormal[0] * dMin - tangent[0] * span,
    origin[1] + unitNormal[1] * dMin - tangent[1] * span,
  ];
  const p1: Point2D = [
    origin[0] + unitNormal[0] * dMin + tangent[0] * span,
    origin[1] + unitNormal[1] * dMin + tangent[1] * span,
  ];
  const p2: Point2D = [
    origin[0] + unitNormal[0] * dMax + tangent[0] * span,
    origin[1] + unitNormal[1] * dMax + tangent[1] * span,
  ];
  const p3: Point2D = [
    origin[0] + unitNormal[0] * dMax - tangent[0] * span,
    origin[1] + unitNormal[1] * dMax - tangent[1] * span,
  ];
  return intersectPolys(mp, [[ensureCCW([p0, p1, p2, p3])]]);
}

export function makeOrientedRect(
  origin: Point2D,
  uDir: Point2D,
  vDir: Point2D,
  uMin: number,
  uMax: number,
  vMin: number,
  vMax: number
): Polygon2D {
  const pt = (u: number, v: number): Point2D => [
    origin[0] + u * uDir[0] + v * vDir[0],
    origin[1] + u * uDir[1] + v * vDir[1],
  ];
  return [ensureCCW([pt(uMin, vMin), pt(uMax, vMin), pt(uMax, vMax), pt(uMin, vMax)])];
}

export function makeOrientedRingWithHole(
  origin: Point2D,
  uDir: Point2D,
  vDir: Point2D,
  uMin: number,
  uMax: number,
  vMin: number,
  vMax: number,
  holeUMin: number,
  holeUMax: number,
  holeVMin: number,
  holeVMax: number
): Polygon2D {
  const pt = (u: number, v: number): Point2D => [
    origin[0] + u * uDir[0] + v * vDir[0],
    origin[1] + u * uDir[1] + v * vDir[1],
  ];
  const outer = ensureCCW([pt(uMin, vMin), pt(uMax, vMin), pt(uMax, vMax), pt(uMin, vMax)]);
  const hole = ensureCW([
    pt(holeUMin, holeVMin),
    pt(holeUMax, holeVMin),
    pt(holeUMax, holeVMax),
    pt(holeUMin, holeVMax),
  ]);
  return [outer, hole];
}

export function getLocalFrameFromFrontEdge(
  ring: Ring2D,
  facingEdgeIndices: number[]
): {
  origin: Point2D;
  uDir: Point2D;
  vDir: Point2D;
  frontEdgeLine: [Point2D, Point2D] | null;
} {
  const open = ensureCCW(ring);
  const idx = facingEdgeIndices[0] ?? 0;
  const safeIdx = ((idx % open.length) + open.length) % open.length;
  const a = open[safeIdx];
  const b = open[(safeIdx + 1) % open.length];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const uDir: Point2D = [dx / len, dy / len];
  // For CCW polygon, inward normal is [-uDir[1], uDir[0]]
  const vDir: Point2D = [-uDir[1], uDir[0]];
  return { origin: a, uDir, vDir, frontEdgeLine: [a, b] };
}

export function projectBoundsInFrame(
  mp: MultiPolygon2D,
  origin: Point2D,
  uDir: Point2D,
  vDir: Point2D
): { uMin: number; uMax: number; vMin: number; vMax: number } {
  let uMin = Infinity;
  let uMax = -Infinity;
  let vMin = Infinity;
  let vMax = -Infinity;
  for (const poly of mp) {
    for (const pt of poly[0] ?? []) {
      const rx = pt[0] - origin[0];
      const ry = pt[1] - origin[1];
      const u = rx * uDir[0] + ry * uDir[1];
      const v = rx * vDir[0] + ry * vDir[1];
      if (u < uMin) uMin = u;
      if (u > uMax) uMax = u;
      if (v < vMin) vMin = v;
      if (v > vMax) vMax = v;
    }
  }
  return { uMin, uMax, vMin, vMax };
}

/**
 * Estimate minimum usable span of a MultiPolygon along vDir (inward depth) and uDir (width).
 */
export function estimateUsableSpan(
  mp: MultiPolygon2D,
  origin: Point2D,
  uDir: Point2D,
  vDir: Point2D
): { maxWidthM: number; maxDepthM: number; totalAreaSqm: number } {
  const totalAreaSqm = multiPolygonAreaSqm(mp);
  if (mp.length === 0 || totalAreaSqm < 1e-3) {
    return { maxWidthM: 0, maxDepthM: 0, totalAreaSqm: 0 };
  }
  const { uMin, uMax, vMin, vMax } = projectBoundsInFrame(mp, origin, uDir, vDir);
  return {
    maxWidthM: Math.max(0, uMax - uMin),
    maxDepthM: Math.max(0, vMax - vMin),
    totalAreaSqm,
  };
}
