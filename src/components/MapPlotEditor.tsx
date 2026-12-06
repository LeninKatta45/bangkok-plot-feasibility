import L from 'leaflet';
import { useEffect, useRef } from 'react';
import y108Boundary from '../data/y10_8_boundary_odbl.json';
import { NAMED_MAPPED_ROADS } from '../data/presets';
import { stripClosingPoint } from '../engine/geometry';
import type { LonLat } from '../engine/types';

interface MapPlotEditorProps {
  ringLonLat: LonLat[];
  facingEdgeIndices: number[];
  selectedRoadId: string | null;
  isDrawing: boolean;
  draftPoints: LonLat[];
  onUpdateRing: (nextRing: LonLat[]) => void;
  onToggleFacingEdge: (edgeIdx: number) => void;
  onSelectRoad: (roadId: string) => void;
  onAddDraftPoint: (pt: LonLat) => void;
}

export function MapPlotEditor({
  ringLonLat,
  facingEdgeIndices,
  selectedRoadId,
  isDrawing,
  draftPoints,
  onUpdateRing,
  onToggleFacingEdge,
  onSelectRoad,
  onAddDraftPoint,
}: MapPlotEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [13.7285, 100.5835],
      zoom: 18,
      maxZoom: 20,
      minZoom: 14,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    // Static reference ย.10-8 boundary (ODbL-1.0 street-traced reference)
    const zoneLatLngs = (y108Boundary.ringLonLat as LonLat[]).map(
      ([lon, lat]) => [lat, lon] as L.LatLngExpression
    );
    L.polygon(zoneLatLngs, {
      color: '#f59e0b',
      weight: 2,
      dashArray: '6 4',
      fillColor: '#f59e0b',
      fillOpacity: 0.04,
      interactive: false,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layersRef.current = group;

    // Redraw Leaflet tiles & vector overlays whenever the pane is resized
    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
  }, []);

  // Handle map clicks during draw mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const handler = (e: L.LeafletMouseEvent) => {
      if (!isDrawing) return;
      onAddDraftPoint([
        Number(e.latlng.lng.toFixed(7)),
        Number(e.latlng.lat.toFixed(7)),
      ]);
    };
    map.on('click', handler);
    map.getContainer().style.cursor = isDrawing ? 'crosshair' : '';
    return () => {
      map.off('click', handler);
      map.getContainer().style.cursor = '';
    };
  }, [isDrawing, onAddDraftPoint]);

  // Render roads, plot polygon, clickable edges, draggable vertices, and draft draw
  useEffect(() => {
    const group = layersRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();

    // 1. Named mapped roads (clickable to select & highlight all segments)
    for (const road of NAMED_MAPPED_ROADS) {
      const segs = road.segments.length > 0 ? road.segments : [road.coordinates];
      const isSelected = road.id === selectedRoadId;
      for (const seg of segs) {
        if (seg.length < 2) continue;
        const latLngs = seg.map(([lon, lat]) => [lat, lon] as L.LatLngExpression);
        const poly = L.polyline(latLngs, {
          color: isSelected ? '#0284c7' : '#475569',
          weight: isSelected ? 7 : 4,
          opacity: isSelected ? 0.95 : 0.7,
        });
        poly.bindTooltip(
          `${road.name} (${road.highwayClass}) — Click to select as facing road`,
          { sticky: true }
        );
        poly.on('click', (ev) => {
          if (isDrawing) return;
          L.DomEvent.stopPropagation(ev);
          onSelectRoad(road.id);
        });
        poly.addTo(group);
      }
    }

    // 2. Plot polygon + clickable edges + draggable vertices
    const clean = stripClosingPoint(ringLonLat as unknown as [number, number][]) as unknown as LonLat[];
    if (clean.length >= 3) {
      const polyLatLngs = clean.map(([lon, lat]) => [lat, lon] as L.LatLngExpression);
      L.polygon(polyLatLngs, {
        color: '#10b981',
        weight: 1.5,
        fillColor: '#10b981',
        fillOpacity: 0.16,
        interactive: false,
      }).addTo(group);

      const facingSet = new Set(facingEdgeIndices);
      for (let i = 0; i < clean.length; i++) {
        const a = clean[i];
        const b = clean[(i + 1) % clean.length];
        const isFacing = facingSet.has(i);
        const edgeLine = L.polyline(
          [
            [a[1], a[0]],
            [b[1], b[0]],
          ],
          {
            color: isFacing ? '#f59e0b' : '#10b981',
            weight: isFacing ? 6 : 3,
            opacity: 0.95,
          }
        );
        edgeLine.bindTooltip(
          isFacing
            ? `Edge #${i + 1} (Facing Road — click to toggle)`
            : `Edge #${i + 1} (Side/Rear — click to mark as facing road)`,
          { sticky: true }
        );
        edgeLine.on('click', (ev) => {
          if (isDrawing) return;
          L.DomEvent.stopPropagation(ev);
          onToggleFacingEdge(i);
        });
        edgeLine.addTo(group);
      }

      if (!isDrawing) {
        clean.forEach(([lon, lat], idx) => {
          const icon = L.divIcon({
            className: '',
            html: `<div style="width:12px;height:12px;border-radius:9999px;background:#ffffff;border:2px solid #059669;box-shadow:0 1px 3px rgba(0,0,0,0.45);cursor:grab;"></div>`,
            iconSize: [12, 12],
            iconAnchor: [6, 6],
          });
          const marker = L.marker([lat, lon], { draggable: true, icon });
          marker.on('dragend', () => {
            const pos = marker.getLatLng();
            const updated = clean.map((pt, j) =>
              j === idx
                ? ([Number(pos.lng.toFixed(7)), Number(pos.lat.toFixed(7))] as LonLat)
                : pt
            );
            onUpdateRing(updated);
          });
          marker.addTo(group);
        });
      }
    }

    // 3. Draft drawing preview
    if (isDrawing && draftPoints.length > 0) {
      const draftLatLngs = draftPoints.map(([lon, lat]) => [lat, lon] as L.LatLngExpression);
      L.polyline(draftLatLngs, { color: '#38bdf8', weight: 3, dashArray: '4 4' }).addTo(group);
      draftPoints.forEach(([lon, lat]) => {
        L.circleMarker([lat, lon], {
          radius: 5,
          color: '#0284c7',
          fillColor: '#38bdf8',
          fillOpacity: 1,
        }).addTo(group);
      });
    }
  }, [
    ringLonLat,
    facingEdgeIndices,
    selectedRoadId,
    isDrawing,
    draftPoints,
    onUpdateRing,
    onToggleFacingEdge,
    onSelectRoad,
  ]);

  // Pan smoothly to plot centroid when preset changes significantly
  useEffect(() => {
    const map = mapRef.current;
    if (!map || ringLonLat.length === 0) return;
    const avgLon = ringLonLat.reduce((s, p) => s + p[0], 0) / ringLonLat.length;
    const avgLat = ringLonLat.reduce((s, p) => s + p[1], 0) / ringLonLat.length;
    const dist = map.getCenter().distanceTo([avgLat, avgLon]);
    if (dist > 120) {
      map.panTo([avgLat, avgLon]);
    }
  }, [ringLonLat]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-md border border-[#2b2b30]">
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute bottom-2 left-2 z-[400] flex flex-wrap gap-2 rounded border border-[#2b2b30] bg-[#141416]/90 px-2.5 py-1.5 text-[11px] text-zinc-200 backdrop-blur">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-3 rounded-sm bg-amber-400" /> Facing Edge
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-3 rounded-sm bg-sky-500" /> Selected Road
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-3 rounded-sm border border-amber-400 border-dashed" /> Approx. ย.10-8 Ref
        </span>
      </div>
    </div>
  );
}
