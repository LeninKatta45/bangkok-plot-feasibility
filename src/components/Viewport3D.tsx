import earcut from 'earcut';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import nearbyContext from '../data/nearby_osm_context.json';
import { partitionSetbackForSlopedRoof } from '../engine/envelope3d';
import { lonLatToLocal, stripClosingPoint } from '../engine/geometry';
import type { ConceptDesign, FeasibilityResult, LonLat, Point2D, Polygon2D } from '../engine/types';

interface Viewport3DProps {
  result: FeasibilityResult;
  activeConcept: ConceptDesign | null;
}

type CameraPreset = 'PERSP' | 'STREET_SECTION' | 'TOP';

function buildPolygonFlatShape(poly: Polygon2D): THREE.Shape | null {
  if (poly.length === 0) return null;
  const outer = stripClosingPoint(poly[0]);
  if (outer.length < 3) return null;
  const shape = new THREE.Shape();
  shape.moveTo(outer[0][0], outer[0][1]);
  for (let i = 1; i < outer.length; i++) {
    shape.lineTo(outer[i][0], outer[i][1]);
  }
  shape.closePath();

  for (let h = 1; h < poly.length; h++) {
    const holeRing = stripClosingPoint(poly[h]);
    if (holeRing.length < 3) continue;
    const hole = new THREE.Path();
    hole.moveTo(holeRing[0][0], holeRing[0][1]);
    for (let i = 1; i < holeRing.length; i++) {
      hole.lineTo(holeRing[i][0], holeRing[i][1]);
    }
    hole.closePath();
    shape.holes.push(hole);
  }
  return shape;
}

function createExtrudedFloorMesh(
  poly: Polygon2D,
  baseY: number,
  height: number,
  color: number,
  opacity = 0.92
): THREE.Mesh | null {
  const shape = buildPolygonFlatShape(poly);
  if (!shape) return null;
  // Note: Three.js Shape sits in XY, extruded along +Z; rotate -90 deg around X so X=east, Y=elevation, Z=-north
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
  });
  geom.rotateX(-Math.PI / 2);
  geom.translate(0, baseY, 0);
  const mat = new THREE.MeshStandardMaterial({
    color,
    transparent: opacity < 1,
    opacity,
    roughness: 0.55,
    metalness: 0.08,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds a watertight 3D BufferGeometry for a polygon with optional interior holes
 * whose bottom is at `baseY` and top varies linearly via `topFn(x, yLocal)`.
 */
function createVariableTopPrism(
  poly: Polygon2D,
  baseY: number,
  topFn: (xLocal: number, yLocal: number) => number,
  color: number,
  opacity: number
): THREE.Group | null {
  if (poly.length === 0) return null;
  const flatCoords: number[] = [];
  const holeIndices: number[] = [];
  const rings: Point2D[][] = [];

  for (let r = 0; r < poly.length; r++) {
    const clean = stripClosingPoint(poly[r]);
    if (clean.length < 3) continue;
    if (r > 0) holeIndices.push(flatCoords.length / 2);
    rings.push(clean);
    for (const [px, py] of clean) {
      flatCoords.push(px, py);
    }
  }
  if (rings.length === 0) return null;

  const indices = earcut(flatCoords, holeIndices.length > 0 ? holeIndices : undefined, 2);
  if (indices.length === 0) return null;

  const numVerts = flatCoords.length / 2;
  const positions: number[] = [];
  const triIndices: number[] = [];

  // Top cap vertices (0 .. numVerts-1) and bottom cap vertices (numVerts .. 2*numVerts-1)
  for (let i = 0; i < numVerts; i++) {
    const lx = flatCoords[2 * i];
    const ly = flatCoords[2 * i + 1];
    const topY = Math.max(baseY + 0.05, topFn(lx, ly));
    positions.push(lx, topY, -ly);
  }
  for (let i = 0; i < numVerts; i++) {
    const lx = flatCoords[2 * i];
    const ly = flatCoords[2 * i + 1];
    positions.push(lx, baseY, -ly);
  }

  // Top triangles
  for (let i = 0; i < indices.length; i += 3) {
    triIndices.push(indices[i], indices[i + 1], indices[i + 2]);
  }
  // Bottom triangles (reversed)
  for (let i = 0; i < indices.length; i += 3) {
    triIndices.push(numVerts + indices[i], numVerts + indices[i + 2], numVerts + indices[i + 1]);
  }

  // Side walls along every ring
  let offset = 0;
  for (const ring of rings) {
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const aTop = offset + i;
      const bTop = offset + ((i + 1) % n);
      const aBot = numVerts + aTop;
      const bBot = numVerts + bTop;
      triIndices.push(aTop, aBot, bTop);
      triIndices.push(bTop, aBot, bBot);
    }
    offset += n;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(triIndices);
  geom.computeVertexNormals();

  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color,
    transparent: true,
    opacity,
    roughness: 0.4,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  group.add(new THREE.Mesh(geom, mat));

  const edges = new THREE.EdgesGeometry(geom, 15);
  const line = new THREE.LineSegments(
    edges,
    new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75 })
  );
  group.add(line);
  return group;
}

export function Viewport3D({ result, activeConcept }: Viewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const dynamicGroupRef = useRef<THREE.Group | null>(null);

  const [showEnvelope, setShowEnvelope] = useState(true);
  const [showConcept, setShowConcept] = useState(true);
  const [showGroundLayers, setShowGroundLayers] = useState(true);
  const [showContext, setShowContext] = useState(true);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1220);

    const camera = new THREE.PerspectiveCamera(45, el.clientWidth / el.clientHeight, 0.5, 1200);
    camera.position.set(58, 48, 62);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    el.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;

    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 1.05);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.1);
    dir.position.set(60, 95, 45);
    scene.add(dir);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(600, 600),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    scene.add(ground);

    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);

    sceneRef.current = scene;
    cameraRef.current = camera;
    controlsRef.current = controls;
    dynamicGroupRef.current = dynamicGroup;

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const ro = new ResizeObserver(() => {
      if (!el) return;
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    });
    ro.observe(el);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) {
        el.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild dynamic 3D meshes whenever plot, envelope, concept, or toggles change
  useEffect(() => {
    const group = dynamicGroupRef.current;
    if (!group) return;
    while (group.children.length > 0) {
      const child = group.children.pop()!;
      group.remove(child);
    }

    const originLonLat = result.originLonLat;

    // 1. Nearby OSM context roads & buildings (Modeled fallback 9.0 m clearly styled)
    if (showContext) {
      const ctxGroup = new THREE.Group();
      for (const road of nearbyContext.roads) {
        const pts = (road.coordinates as LonLat[]).map((c) => {
          const [x, y] = lonLatToLocal(c, originLonLat);
          return new THREE.Vector3(x, 0.04, -y);
        });
        if (pts.length >= 2) {
          const geom = new THREE.BufferGeometry().setFromPoints(pts);
          const line = new THREE.Line(
            geom,
            new THREE.LineBasicMaterial({ color: road.name ? 0x64748b : 0x334155 })
          );
          ctxGroup.add(line);
        }
      }

      for (const bldg of nearbyContext.buildings) {
        const localRing = (bldg.ring as LonLat[]).map((c) => lonLatToLocal(c, originLonLat));
        // Skip context footprints overlapping inside the active plot centroid bbox heavily? Keep nearby context subtle
        const hasHeight = Boolean(bldg.osmHeight);
        const hasLevels = Boolean(bldg.osmLevels);
        const heightM = hasHeight
          ? Number.parseFloat(String(bldg.osmHeight)) || 9.0
          : hasLevels
            ? (Number.parseFloat(String(bldg.osmLevels)) || 3) * 3.2
            : 9.0; // Modeled fallback (unmeasured)
        const color = hasHeight ? 0x3b82f6 : hasLevels ? 0xd97706 : 0x475569;
        const mesh = createExtrudedFloorMesh([localRing], 0, heightM, color, 0.32);
        if (mesh) ctxGroup.add(mesh);
      }
      group.add(ctxGroup);
    }

    // 2. Plot outline pad
    if (result.localPlotRing.length >= 3) {
      const pad = createExtrudedFloorMesh([result.localPlotRing], 0, 0.12, 0x1e293b, 0.95);
      if (pad) group.add(pad);

      const borderPts = [...result.localPlotRing, result.localPlotRing[0]].map(
        ([x, y]) => new THREE.Vector3(x, 0.18, -y)
      );
      group.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(borderPts),
          new THREE.LineBasicMaterial({ color: 0x10b981 })
        )
      );
    }

    // 3. Ground Open Space & Planting Layers
    if (showGroundLayers && activeConcept) {
      const { hardscape, planting, covered } = activeConcept.openSpace.polygons;
      for (const p of hardscape) {
        const m = createExtrudedFloorMesh(p, 0.13, 0.08, 0x94a3b8, 0.9);
        if (m) group.add(m);
      }
      for (const p of planting) {
        const m = createExtrudedFloorMesh(p, 0.14, 0.14, 0x10b981, 0.92);
        if (m) group.add(m);
      }
      for (const p of covered) {
        const m = createExtrudedFloorMesh(p, 3.3, 0.25, 0xa855f7, 0.72);
        if (m) group.add(m);
      }
    }

    // 4. Scenario-Based 3D Setback & 2:1 Height Envelope (NO theoretical FAR wireframe box!)
    if (
      showEnvelope &&
      result.envelope.scenarioRoadWidthM !== null &&
      result.envelope.frontEdgeLine &&
      result.envelope.inwardUnitNormal
    ) {
      const {
        scenarioRoadWidthM,
        v1HeightCapM,
        setbackPolygonsLower,
        setbackPolygonsUpper,
        frontEdgeLine,
        inwardUnitNormal,
      } = result.envelope;
      const originPt = frontEdgeLine[0];
      const vDir = inwardUnitNormal;
      const dAt = (lx: number, ly: number) =>
        (lx - originPt[0]) * vDir[0] + (ly - originPt[1]) * vDir[1];

      // Lower tier: 0 to 15.0 m (Clause 55 1.0 m)
      const lowerSplit = partitionSetbackForSlopedRoof(
        setbackPolygonsLower,
        originPt,
        vDir,
        scenarioRoadWidthM,
        15.0
      );
      for (const p of lowerSplit.slopedPolys) {
        const g = createVariableTopPrism(
          p,
          0.15,
          (lx, ly) => Math.min(15.0, 2.0 * (scenarioRoadWidthM + Math.max(0, dAt(lx, ly)))),
          0x0ea5e9,
          0.14
        );
        if (g) group.add(g);
      }
      for (const p of lowerSplit.flatPolys) {
        const g = createVariableTopPrism(p, 0.15, () => 15.0, 0x0ea5e9, 0.12);
        if (g) group.add(g);
      }

      // Upper tier: 15.0 m to 22.99 m V1 cap (Clause 55 2.0 m)
      const upperSplit = partitionSetbackForSlopedRoof(
        setbackPolygonsUpper,
        originPt,
        vDir,
        scenarioRoadWidthM,
        v1HeightCapM
      );
      for (const p of upperSplit.slopedPolys) {
        const g = createVariableTopPrism(
          p,
          15.0,
          (lx, ly) => Math.min(v1HeightCapM, 2.0 * (scenarioRoadWidthM + Math.max(0, dAt(lx, ly)))),
          0x38bdf8,
          0.16
        );
        if (g) group.add(g);
      }
      for (const p of upperSplit.flatPolys) {
        const g = createVariableTopPrism(p, 15.0, () => v1HeightCapM, 0x38bdf8, 0.14);
        if (g) group.add(g);
      }
    }

    // 5. Active Concept Floor-by-Floor Massing (preserves courtyard holes!)
    if (showConcept && activeConcept) {
      activeConcept.floors.forEach((floor, idx) => {
        const failsFloor = !floor.fits2to1AtTopElevation || !floor.fitsSetbackAtFloor;
        const color = failsFloor
          ? 0xf43f5e
          : idx === 0
            ? 0xf59e0b
            : activeConcept.id.includes('office')
              ? 0x60a5fa
              : 0xe2e8f0;
        for (const poly of floor.footprintLocal) {
          const mesh = createExtrudedFloorMesh(
            poly,
            floor.baseElevationM + 0.15,
            Math.max(0.2, floor.floorHeightM - 0.18),
            color,
            0.92
          );
          if (mesh) group.add(mesh);
        }
      });
    }
  }, [result, activeConcept, showEnvelope, showConcept, showGroundLayers, showContext]);

  const setCameraPreset = (preset: CameraPreset) => {
    const cam = cameraRef.current;
    const ctl = controlsRef.current;
    if (!cam || !ctl) return;
    ctl.target.set(0, 8, 0);
    if (preset === 'PERSP') {
      cam.position.set(58, 48, 62);
    } else if (preset === 'STREET_SECTION') {
      const n = result.envelope.inwardUnitNormal ?? [0, 1];
      // Look side-on perpendicular to street normal to inspect the 2:1 height plane!
      cam.position.set(-n[1] * 78, 18, -n[0] * 78);
    } else {
      cam.position.set(0, 92, 0.01);
      ctl.target.set(0, 0, 0);
    }
    ctl.update();
  };

  return (
    <div className="relative h-full w-full overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
      <div ref={mountRef} className="h-full w-full" />

      {/* Top Toolbar: Camera presets & Layer toggles (non-overlapping flex bar) */}
      <div className="pointer-events-none absolute left-2.5 right-2.5 top-2.5 flex flex-wrap items-center justify-between gap-1.5">
        <div className="pointer-events-auto flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setCameraPreset('PERSP')}
            className="rounded bg-slate-900/90 px-2 py-1 text-[11px] font-medium text-slate-200 ring-1 ring-slate-700 hover:bg-slate-800"
          >
            3D Orbit
          </button>
          <button
            type="button"
            onClick={() => setCameraPreset('STREET_SECTION')}
            className="rounded bg-slate-900/90 px-2 py-1 text-[11px] font-medium text-slate-200 ring-1 ring-slate-700 hover:bg-slate-800"
          >
            2:1 Profile
          </button>
          <button
            type="button"
            onClick={() => setCameraPreset('TOP')}
            className="rounded bg-slate-900/90 px-2 py-1 text-[11px] font-medium text-slate-200 ring-1 ring-slate-700 hover:bg-slate-800"
          >
            Plan
          </button>
        </div>

        <div className="pointer-events-auto flex flex-wrap gap-1">
          {[
            { label: 'Envelope', active: showEnvelope, toggle: () => setShowEnvelope((v) => !v) },
            { label: 'Floors', active: showConcept, toggle: () => setShowConcept((v) => !v) },
            { label: 'Open/Green', active: showGroundLayers, toggle: () => setShowGroundLayers((v) => !v) },
            { label: 'Context', active: showContext, toggle: () => setShowContext((v) => !v) },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.toggle}
              className={`rounded px-2 py-1 text-[11px] font-medium ring-1 transition ${
                item.active
                  ? 'bg-sky-500/20 text-sky-300 ring-sky-500/50'
                  : 'bg-slate-900/80 text-slate-400 ring-slate-700'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Provenance Legend */}
      <div className="pointer-events-none absolute bottom-2 left-2.5 right-2.5 flex flex-wrap items-center justify-between gap-2 rounded bg-slate-950/85 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur">
        <div className="flex flex-wrap gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-400/50 ring-1 ring-sky-400" /> Scenario 3D Envelope (≤ 22.99 m V1 cap)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Explicit Planting
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-400" /> Uncovered Hardscape
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-purple-500" /> Covered Canopy
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Rule Violation
          </span>
        </div>
        <span className="text-slate-400">
          Nearby OSM Context: 96 footprints (Modeled fallback 9.0 m — height unmeasured)
        </span>
      </div>
    </div>
  );
}
