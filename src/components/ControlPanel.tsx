import { Building2, MapPin, Pencil, Route, Ruler } from 'lucide-react';
import { NAMED_MAPPED_ROADS, PLOT_PRESETS } from '../data/presets';
import type { BuildingType, RoadWidthMode } from '../engine/types';

interface ControlPanelProps {
  activePresetId: string;
  edgeCount: number;
  facingEdgeIndices: number[];
  selectedRoadId: string | null;
  cornerConditionUnresolved: boolean;
  roadWidthMode: RoadWidthMode;
  userSuppliedRowM: number;
  buildingType: BuildingType;
  isDrawing: boolean;
  draftPointCount: number;
  onSelectPreset: (presetId: string) => void;
  onToggleFacingEdge: (idx: number) => void;
  onSelectRoad: (roadId: string) => void;
  onToggleCornerUnresolved: (val: boolean) => void;
  onChangeRoadWidthMode: (mode: RoadWidthMode) => void;
  onChangeUserRowM: (val: number) => void;
  onChangeBuildingType: (bt: BuildingType) => void;
  onStartDraw: () => void;
  onFinishDraw: () => void;
  onCancelDraw: () => void;
}

export function ControlPanel({
  activePresetId,
  edgeCount,
  facingEdgeIndices,
  selectedRoadId,
  cornerConditionUnresolved,
  roadWidthMode,
  userSuppliedRowM,
  buildingType,
  isDrawing,
  draftPointCount,
  onSelectPreset,
  onToggleFacingEdge,
  onSelectRoad,
  onToggleCornerUnresolved,
  onChangeRoadWidthMode,
  onChangeUserRowM,
  onChangeBuildingType,
  onStartDraw,
  onFinishDraw,
  onCancelDraw,
}: ControlPanelProps) {
  const facingSet = new Set(facingEdgeIndices);

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-sm">
      {/* Plot & Draw */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-300">
            <MapPin className="h-3.5 w-3.5 text-emerald-400" /> Plot Boundary
          </span>
          {!isDrawing ? (
            <button
              type="button"
              onClick={onStartDraw}
              className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-xs font-medium text-sky-300 ring-1 ring-slate-700 hover:bg-slate-700"
            >
              <Pencil className="h-3 w-3" /> Draw Polygon
            </button>
          ) : (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={onFinishDraw}
                disabled={draftPointCount < 3}
                className="rounded bg-emerald-600 px-2 py-1 text-xs font-medium text-white disabled:opacity-40"
              >
                Finish ({draftPointCount})
              </button>
              <button
                type="button"
                onClick={onCancelDraw}
                className="rounded bg-slate-800 px-2 py-1 text-xs font-medium text-slate-300"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        <select
          aria-label="Plot preset"
          value={activePresetId}
          onChange={(e) => onSelectPreset(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
        >
          {PLOT_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
          {activePresetId === 'custom' && <option value="custom">Custom Drawn / Edited Plot</option>}
        </select>

        {isDrawing && (
          <p className="mt-1.5 text-[11px] text-sky-300">
            Click on the map to place vertices (concave shapes supported), then click Finish.
          </p>
        )}
      </div>

      {/* Named Mapped Road & Facing Edges */}
      <div className="border-t border-slate-800 pt-2.5">
        <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-300">
          <Route className="h-3.5 w-3.5 text-sky-400" /> Named Mapped Road &amp; Facing Edge
        </label>
        <select
          aria-label="Named mapped road"
          value={selectedRoadId ?? 'UNRESOLVED'}
          onChange={(e) => onSelectRoad(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
        >
          {NAMED_MAPPED_ROADS.map((road) => (
            <option key={road.id} value={road.id}>
              {road.name} ({road.highwayClass})
            </option>
          ))}
        </select>

        <div className="mt-2 flex flex-wrap items-center gap-1">
          <span className="mr-1 text-[11px] text-slate-400">Plot edge(s):</span>
          {Array.from({ length: edgeCount }, (_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onToggleFacingEdge(idx)}
              className={`rounded px-2 py-0.5 text-[11px] font-medium ring-1 transition ${
                facingSet.has(idx)
                  ? 'bg-amber-500/20 text-amber-300 ring-amber-500/60'
                  : 'bg-slate-950 text-slate-400 ring-slate-800 hover:text-slate-200'
              }`}
            >
              #{idx + 1}
            </button>
          ))}
        </div>

        <label className="mt-2 flex items-center gap-2 text-[11px] text-slate-300">
          <input
            type="checkbox"
            checked={cornerConditionUnresolved}
            onChange={(e) => onToggleCornerUnresolved(e.target.checked)}
            className="rounded border-slate-700 bg-slate-950"
          />
          Corner / opposite road boundary unresolved
        </label>
      </div>

      {/* Road Width Scenario / Input */}
      <div className="border-t border-slate-800 pt-2.5">
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-300">
          <Ruler className="h-3.5 w-3.5 text-amber-400" /> Road Width Scenario (Legal ROW Unverified)
        </div>
        <div className="grid grid-cols-2 gap-1.5 text-xs">
          {(
            [
              { id: 'DEMO_10M', label: 'Demo Scenario: 10 m' },
              { id: 'DEMO_8M', label: 'Demo Scenario: 8 m' },
              { id: 'USER_SUPPLIED', label: 'User-supplied ROW' },
              { id: 'UNKNOWN', label: 'Unknown / Unverified' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeRoadWidthMode(opt.id)}
              className={`rounded px-2 py-1.5 text-left font-medium ring-1 transition ${
                roadWidthMode === opt.id
                  ? 'bg-amber-500/15 text-amber-200 ring-amber-500/60'
                  : 'bg-slate-950 text-slate-400 ring-slate-800 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {roadWidthMode === 'USER_SUPPLIED' && (
          <div className="mt-2 flex items-center gap-2">
            <label className="text-xs text-slate-400">ROW (m):</label>
            <input
              type="number"
              min={3}
              max={60}
              step={0.5}
              value={userSuppliedRowM}
              onChange={(e) => onChangeUserRowM(Number(e.target.value) || 0)}
              className="w-24 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
            />
            <span className="text-[11px] text-amber-300">Not verified by BMA registry</span>
          </div>
        )}
      </div>

      {/* Building Type */}
      <div className="border-t border-slate-800 pt-2.5">
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-300">
          <Building2 className="h-3.5 w-3.5 text-emerald-400" /> Building Type (V1 &lt; 23 m Scope)
        </div>
        <div className="grid grid-cols-2 gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => onChangeBuildingType('condo')}
            className={`rounded px-2.5 py-1.5 font-medium ring-1 transition ${
              buildingType === 'condo'
                ? 'bg-emerald-500/20 text-emerald-200 ring-emerald-500/60'
                : 'bg-slate-950 text-slate-400 ring-slate-800 hover:text-slate-200'
            }`}
          >
            Condo (อาคารอยู่อาศัยรวม)
          </button>
          <button
            type="button"
            onClick={() => onChangeBuildingType('office')}
            className={`rounded px-2.5 py-1.5 font-medium ring-1 transition ${
              buildingType === 'office'
                ? 'bg-sky-500/20 text-sky-200 ring-sky-500/60'
                : 'bg-slate-950 text-slate-400 ring-slate-800 hover:text-slate-200'
            }`}
          >
            Small Office (สำนักงาน)
          </button>
        </div>
      </div>
    </div>
  );
}
