import earcut from 'earcut';
import { Maximize2, Minimize2 } from 'lucide-react';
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
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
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

interface ContextBuildingInfo {
  osmWayId: number;
  name: string;
  provenance: 'OSM-tagged height' | 'Estimated from OSM levels' | 'Modeled fallback (unmeasured)';
  heightM: number;
  detail: string;
}

function createTextSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(24, 24, 27, 0.88)';
  ctx.fillRect(0, 8, 384, 48);
  ctx.strokeStyle = 'rgba(113, 113, 122, 0.75)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 9, 382, 46);
  ctx.fillStyle = '#e4e4e7';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 192, 32);

  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(22, 3.6, 1);
  return sprite;
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if ('geometry' in obj && obj.geometry instanceof THREE.BufferGeometry) {
      obj.geometry.dispose();
    }
    if ('material' in obj && obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.Material) {
          const maybeMap = (m as THREE.Material & { map?: THREE.Texture | null }).map;
          if (maybeMap) maybeMap.dispose();
          m.dispose();
        }
      }
    }
  });
}

function clearAndDisposeGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children.pop()!;
    group.remove(child);
    disposeObject3D(child);
  }
}

export function Viewport3D({
  result,
  activeConcept,
  isFullscreen,
  onToggleFullscreen,
}: Viewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const contextGroupRef = useRef<THREE.Group | null>(null);
  const plotGroupRef = useRef<THREE.Group | null>(null);
  const contextMeshesRef = useRef<THREE.Mesh[]>([]);

  const [showEnvelope, setShowEnvelope] = useState(true);
  const [showConcept, setShowConcept] = useState(true);
  const [showGroundLayers, setShowGroundLayers] = useState(true);
  const [showContext, setShowContext] = useState(true);
  const [inspectedContext, setInspectedContext] = useState<ContextBuildingInfo | null>(null);

  const activeEnvelope =
    activeConcept && activeConcept.totalHeightM <= 15.0 ? result.shortEnvelope : result.envelope;

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141416);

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

    const hemi = new THREE.HemisphereLight(0xf4f4f5, 0x27272a, 1.05);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.1);
    dir.position.set(60, 95, 45);
    scene.add(dir);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(600, 600),
      new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    scene.add(ground);

    const contextGroup = new THREE.Group();
    const plotGroup = new THREE.Group();
    scene.add(contextGroup);
    scene.add(plotGroup);

    sceneRef.current = scene;
    cameraRef.current = camera;
    controlsRef.current = controls;
    contextGroupRef.current = contextGroup;
    plotGroupRef.current = plotGroup;

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const ro = new ResizeObserver(() => {
      if (!el) return;
      const w = Math.max(1, el.clientWidth);
      const h = Math.max(1, el.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(el);

    const raycaster = new THREE.Raycaster();
    const pointerDown = { x: 0, y: 0 };
    const onPointerDown = (ev: PointerEvent) => {
      pointerDown.x = ev.clientX;
      pointerDown.y = ev.clientY;
    };
    const onPointerUp = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - pointerDown.x, ev.clientY - pointerDown.y) > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(contextMeshesRef.current, false);
      if (hits.length > 0 && hits[0].object.userData?.contextInfo) {
        setInspectedContext(hits[0].object.userData.contextInfo as ContextBuildingInfo);
      } else {
        setInspectedContext(null);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      disposeObject3D(scene);
      contextMeshesRef.current = [];
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) {
        el.removeChild(renderer.domElement);
      }
    };
  }, []);

  const originLon = result.originLonLat[0];
  const originLat = result.originLonLat[1];

  // Effect A: Neighborhood 3D context (reused across concept/road-width/envelope interactions!)
  useEffect(() => {
    const ctxGroup = contextGroupRef.current;
    if (!ctxGroup) return;
    clearAndDisposeGroup(ctxGroup);
    contextMeshesRef.current = [];

    if (!showContext) return;

    const originLonLat: LonLat = [originLon, originLat];
    const labeledStreets = new Set<string>();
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
        const streetLabel = road.nameEn || road.name;
        if (
          streetLabel &&
          !labeledStreets.has(streetLabel) &&
          ['Soi Sukhumvit 61', 'Soi Sukhumvit 55', 'Soi Thong Lo 4', 'Soi Ekkamai 1'].includes(
            streetLabel
          )
        ) {
          const midPt = pts[Math.floor(pts.length / 2)];
          if (Math.hypot(midPt.x, midPt.z) < 260) {
            const sprite = createTextSprite(streetLabel);
            sprite.position.set(midPt.x, 3.0, midPt.z);
            ctxGroup.add(sprite);
            labeledStreets.add(streetLabel);
          }
        }
      }
    }

    for (const bldg of nearbyContext.buildings) {
      const localRing = (bldg.ring as LonLat[]).map((c) => lonLatToLocal(c, originLonLat));
      const hasHeight = Boolean(bldg.osmHeight);
      const parsedLevels = bldg.osmLevels ? Number.parseFloat(String(bldg.osmLevels)) : NaN;
      const hasLevels = Number.isFinite(parsedLevels) && parsedLevels > 0;

      let heightM = 9.0;
      let provenance: ContextBuildingInfo['provenance'] = 'Modeled fallback (unmeasured)';
      let detail = 'No OSM height or levels tag; rendered at 9.0 m (~3F) fallback.';
      let color = 0x475569;

      if (hasHeight) {
        heightM = Number.parseFloat(String(bldg.osmHeight)) || 9.0;
        provenance = 'OSM-tagged height';
        detail = `Explicit OSM height=${bldg.osmHeight}`;
        color = 0x3b82f6;
      } else if (hasLevels) {
        heightM = parsedLevels * 3.2;
        provenance = 'Estimated from OSM levels';
        detail = `${parsedLevels} OSM levels × 3.2 m/floor = ${heightM.toFixed(1)} m`;
        color = 0xd97706;
      }

      const mesh = createExtrudedFloorMesh([localRing], 0, heightM, color, hasLevels ? 0.52 : 0.3);
      if (mesh) {
        mesh.userData.contextInfo = {
          osmWayId: bldg.osmWayId,
          name: bldg.name || 'Unnamed Building',
          provenance,
          heightM,
          detail,
        } satisfies ContextBuildingInfo;
        contextMeshesRef.current.push(mesh);
        ctxGroup.add(mesh);
      }
    }
  }, [originLon, originLat, showContext]);

  // Effect B: Plot pad, ground layers, 3D envelope, and active concept massing (disposes old GPU objects!)
  useEffect(() => {
    const group = plotGroupRef.current;
    if (!group) return;
    clearAndDisposeGroup(group);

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

    // 4. Scenario-Based 3D Setback & 2:1 Height Envelope matching active concept's height regime
    if (
      showEnvelope &&
      activeEnvelope.roadSetupResolved &&
      activeEnvelope.scenarioRoadWidthM !== null &&
      activeEnvelope.frontEdgeLine &&
      activeEnvelope.inwardUnitNormal
    ) {
      const {
        scenarioRoadWidthM,
        v1HeightCapM,
        setbackPolygons,
        frontEdgeLine,
        inwardUnitNormal,
      } = activeEnvelope;
      const originPt = frontEdgeLine[0];
      const vDir = inwardUnitNormal;
      const dAt = (lx: number, ly: number) =>
        (lx - originPt[0]) * vDir[0] + (ly - originPt[1]) * vDir[1];

      const split = partitionSetbackForSlopedRoof(
        setbackPolygons,
        originPt,
        vDir,
        scenarioRoadWidthM,
        v1HeightCapM
      );
      for (const p of split.slopedPolys) {
        const g = createVariableTopPrism(
          p,
          0.15,
          (lx, ly) => Math.min(v1HeightCapM, 2.0 * (scenarioRoadWidthM + Math.max(0, dAt(lx, ly)))),
          0x38bdf8,
          0.16
        );
        if (g) group.add(g);
      }
      for (const p of split.flatPolys) {
        const g = createVariableTopPrism(p, 0.15, () => v1HeightCapM, 0x38bdf8, 0.14);
        if (g) group.add(g);
      }
    }

    // 5. Active Concept Floor-by-Floor Massing (preserves courtyard holes!)
    if (showConcept && activeConcept) {
      activeConcept.floors.forEach((floor, idx) => {
        const failsFloor = floor.fits2to1AtTopElevation === false || !floor.fitsSetbackAtFloor;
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
  }, [result, activeConcept, activeEnvelope, showEnvelope, showConcept, showGroundLayers]);

  const setCameraPreset = (preset: CameraPreset) => {
    const cam = cameraRef.current;
    const ctl = controlsRef.current;
    if (!cam || !ctl) return;
    ctl.target.set(0, 8, 0);
    if (preset === 'PERSP') {
      cam.position.set(58, 48, 62);
    } else if (preset === 'STREET_SECTION') {
      const n = activeEnvelope.inwardUnitNormal ?? [0, 1];
      // Look side-on perpendicular to street normal to inspect the 2:1 height plane!
      cam.position.set(-n[1] * 78, 18, -n[0] * 78);
    } else {
      cam.position.set(0, 92, 0.01);
      ctl.target.set(0, 0, 0);
    }
    ctl.update();
  };

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-[1000] flex h-screen w-screen flex-col bg-[#141416]'
          : 'flex h-full w-full flex-col overflow-hidden rounded-md border border-[#2b2b30] bg-[#141416]'
      }
    >
      {/* 3D Canvas Area + Top Floating Toolbar */}
      <div className="relative min-h-0 flex-1">
        <div ref={mountRef} className="h-full w-full" />

        {/* Top Toolbar: wraps cleanly on narrow panes */}
        <div className="pointer-events-none absolute left-2.5 right-2.5 top-2.5 flex flex-wrap items-center justify-between gap-1.5">
          <div className="pointer-events-auto flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setCameraPreset('PERSP')}
              className="rounded border border-[#34343b] bg-[#18181b]/95 px-2 py-1 text-[11px] font-medium text-zinc-200 hover:border-zinc-500 hover:bg-[#242429]"
            >
              3D Orbit
            </button>
            <button
              type="button"
              onClick={() => setCameraPreset('STREET_SECTION')}
              className="rounded border border-[#34343b] bg-[#18181b]/95 px-2 py-1 text-[11px] font-medium text-zinc-200 hover:border-zinc-500 hover:bg-[#242429]"
            >
              2:1 Profile
            </button>
            <button
              type="button"
              onClick={() => setCameraPreset('TOP')}
              className="rounded border border-[#34343b] bg-[#18181b]/95 px-2 py-1 text-[11px] font-medium text-zinc-200 hover:border-zinc-500 hover:bg-[#242429]"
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
                className={`rounded border px-2 py-1 text-[11px] font-medium transition ${
                  item.active
                    ? 'border-zinc-400 bg-[#27272c]/95 text-zinc-100'
                    : 'border-[#2c2c33] bg-[#141416]/90 text-zinc-400 hover:border-zinc-600'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? 'Exit Fullscreen 3D' : 'Fullscreen 3D'}
              className="inline-flex items-center gap-1 rounded border border-[#34343b] bg-[#18181b]/95 px-2 py-1 text-[11px] font-medium text-zinc-200 hover:border-zinc-400 hover:bg-[#242429]"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-3 w-3" /> Exit Fullscreen
                </>
              ) : (
                <>
                  <Maximize2 className="h-3 w-3" /> Fullscreen 3D
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Dedicated Dismissible Building Inspector Row (in normal layout flow, below canvas, above legend) */}
      {inspectedContext && (
        <div
          data-testid="building-inspector-row"
          className="shrink-0 border-t border-[#2b2b30] bg-[#18181b] px-3 py-2 text-[11px] text-zinc-200"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 break-words">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="font-semibold text-zinc-100">{inspectedContext.name}</span>
                <span className="font-medium text-amber-400">{inspectedContext.provenance}</span>
              </div>
              <div className="mt-0.5 break-words text-[10px] text-zinc-400">
                OSM Way #{inspectedContext.osmWayId} · {inspectedContext.detail}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setInspectedContext(null)}
              aria-label="Dismiss building inspector"
              className="shrink-0 rounded border border-[#34343b] bg-[#121214] px-1.5 py-0.5 text-[11px] text-zinc-300 hover:border-zinc-500 hover:text-zinc-100"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Dedicated Provenance Legend Row (in normal layout flow) */}
      <div className="shrink-0 border-t border-[#2b2b30] bg-[#141416] px-3 py-2 text-[11px] text-zinc-300">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-sky-400/50 ring-1 ring-sky-400" />{' '}
              {!activeEnvelope.roadSetupResolved
                ? 'Envelope hidden (road setup unresolved)'
                : activeEnvelope.modeledForHeightOver15M
                  ? `Envelope (${activeEnvelope.governingFrontSetbackM.toFixed(1)} m front ground-up, ≤ ${activeEnvelope.v1HeightCapM} m V1 cap)`
                  : `Envelope (${activeEnvelope.governingFrontSetbackM.toFixed(1)} m front, ≤ 15 m)`}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-emerald-500" /> Explicit Planting
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-slate-400" /> Hardscape
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-rose-500" /> Rule Violation
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-amber-600/80" /> Est. from Levels (11)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-slate-600/80" /> Modeled Fallback 9m (268)
            </span>
          </div>
          <span className="text-[10px] text-zinc-400">
            Click any surrounding building to inspect height provenance (OSM-tagged: 0/279)
          </span>
        </div>
      </div>
    </div>
  );
}
