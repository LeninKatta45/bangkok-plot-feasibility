import { MapPin, Pencil, Route, Ruler } from 'lucide-react';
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
    <div className="@container flex flex-col gap-2 rounded-md border border-[#2b2b30] bg-[#161619] p-2.5 text-xs">
      {/* Row 1: Plot Preset + Draw + Building Type */}
      <div className="grid grid-cols-1 gap-2 @[360px]:grid-cols-2">
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label
              htmlFor="plot-preset"
              className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400"
            >
              <MapPin className="h-3 w-3 text-zinc-400" /> Plot
            </label>
            {!isDrawing ? (
              <button
                type="button"
                onClick={onStartDraw}
                className="inline-flex items-center gap-1 rounded border border-[#34343b] bg-[#1c1c20] px-1.5 py-0.5 text-[11px] font-medium text-zinc-200 hover:border-zinc-500 hover:bg-[#242429]"
              >
                <Pencil className="h-2.5 w-2.5" /> Draw
              </button>
            ) : (
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={onFinishDraw}
                  disabled={draftPointCount < 3}
                  className="rounded border border-zinc-400 bg-[#27272c] px-1.5 py-0.5 text-[11px] font-medium text-zinc-100 disabled:opacity-40"
                >
                  Done ({draftPointCount})
                </button>
                <button
                  type="button"
                  onClick={onCancelDraw}
                  className="rounded border border-[#34343b] bg-[#1c1c20] px-1.5 py-0.5 text-[11px] text-zinc-300"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
          <select
            id="plot-preset"
            value={activePresetId}
            onChange={(e) => onSelectPreset(e.target.value)}
            className="w-full rounded border border-[#323239] bg-[#101012] px-2 py-1 text-xs text-zinc-100"
          >
            {PLOT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            {activePresetId === 'custom' && <option value="custom">Custom Drawn / Edited Plot</option>}
          </select>
        </div>

        <div>
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Building Type
          </div>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => onChangeBuildingType('condo')}
              className={`rounded border px-2 py-1 font-medium transition ${
                buildingType === 'condo'
                  ? 'border-zinc-400 bg-[#27272c] text-zinc-50'
                  : 'border-[#2c2c33] bg-[#111113] text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
              }`}
            >
              Condo
            </button>
            <button
              type="button"
              onClick={() => onChangeBuildingType('office')}
              className={`rounded border px-2 py-1 font-medium transition ${
                buildingType === 'office'
                  ? 'border-zinc-400 bg-[#27272c] text-zinc-50'
                  : 'border-[#2c2c33] bg-[#111113] text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
              }`}
            >
              Small Office
            </button>
          </div>
        </div>
      </div>

      {isDrawing && (
        <p className="text-[11px] text-zinc-300">
          Click on the map above to place vertices (concave supported), then click Done.
        </p>
      )}

      {/* Row 2: Facing road & Plot edge */}
      <div className="border-t border-[#26262b] pt-2">
        <div className="mb-1 flex items-center justify-between gap-2">
          <label
            htmlFor="mapped-road"
            className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400"
          >
            <Route className="h-3 w-3 text-zinc-400" /> Facing road
          </label>
          <label className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
            <input
              type="checkbox"
              checked={cornerConditionUnresolved}
              onChange={(e) => onToggleCornerUnresolved(e.target.checked)}
              className="rounded border-[#34343b] bg-[#101012] accent-zinc-400"
            />
            Corner unresolved
          </label>
        </div>
        <p className="mb-1.5 text-[10px] text-zinc-400">
          Choose the road directly alongside the selected plot edge.
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            id="mapped-road"
            value={selectedRoadId ?? 'UNRESOLVED'}
            onChange={(e) => onSelectRoad(e.target.value)}
            className="min-w-[160px] flex-1 rounded border border-[#323239] bg-[#101012] px-2 py-1 text-xs text-zinc-100"
          >
            {NAMED_MAPPED_ROADS.map((road) => (
              <option key={road.id} value={road.id}>
                {road.source === 'UNRESOLVED'
                  ? road.name
                  : `${road.name} (${road.highwayClass})`}
              </option>
            ))}
          </select>
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Plot edge">
            <span className="mr-0.5 text-[10px] font-medium text-zinc-400">Plot edge</span>
            {Array.from({ length: edgeCount }, (_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onToggleFacingEdge(idx)}
                className={`rounded border px-1.5 py-0.5 text-[11px] font-medium tabular-nums transition ${
                  facingSet.has(idx)
                    ? 'border-zinc-300 bg-[#27272c] text-zinc-50'
                    : 'border-[#2c2c33] bg-[#111113] text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                }`}
              >
                #{idx + 1}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Row 3: Road width */}
      <div className="border-t border-[#26262b] pt-2">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <div className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            <Ruler className="h-3 w-3 text-zinc-400" /> Road width
          </div>
          <span className="text-[10px] text-zinc-400">
            Demo widths are assumptions, not survey measurements.
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1 @[350px]:grid-cols-4">
          {(
            [
              { id: 'DEMO_10M', label: 'Demo: 10 m' },
              { id: 'DEMO_8M', label: 'Demo: 8 m' },
              { id: 'USER_SUPPLIED', label: 'Enter road width' },
              { id: 'UNKNOWN', label: 'Road width unknown' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeRoadWidthMode(opt.id)}
              className={`rounded border px-1.5 py-1 text-center text-[11px] font-medium leading-tight transition ${
                roadWidthMode === opt.id
                  ? 'border-zinc-400 bg-[#27272c] text-zinc-50'
                  : 'border-[#2c2c33] bg-[#111113] text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {roadWidthMode === 'USER_SUPPLIED' && (
          <div className="mt-1.5 flex items-center gap-2">
            <label htmlFor="user-row-input" className="text-[11px] text-zinc-400">
              Width (m):
            </label>
            <input
              id="user-row-input"
              type="number"
              min={3}
              max={60}
              step={0.5}
              value={userSuppliedRowM}
              onChange={(e) => onChangeUserRowM(Number(e.target.value) || 0)}
              className="w-20 rounded border border-[#323239] bg-[#101012] px-2 py-0.5 text-xs tabular-nums text-zinc-100"
            />
            <span className="text-[11px] text-amber-400">Entered width (unverified)</span>
          </div>
        )}
      </div>
    </div>
  );
}
