import { useCallback, useMemo, useState } from 'react';
import { ControlPanel } from './components/ControlPanel';
import { MapPlotEditor } from './components/MapPlotEditor';
import { ResultsPanel } from './components/ResultsPanel';
import { Viewport3D } from './components/Viewport3D';
import { PLOT_PRESETS } from './data/presets';
import { evaluatePlotFeasibility } from './engine/feasibility';
import { stripClosingPoint } from './engine/geometry';
import type { BuildingType, LonLat, RoadWidthMode } from './engine/types';

export function App() {
  const defaultPreset = PLOT_PRESETS[0];

  const [activePresetId, setActivePresetId] = useState<string>(defaultPreset.id);
  const [ringLonLat, setRingLonLat] = useState<LonLat[]>(defaultPreset.ringLonLat);
  const [facingEdgeIndices, setFacingEdgeIndices] = useState<number[]>(
    defaultPreset.facingEdgeIndices
  );
  const [selectedRoadId, setSelectedRoadId] = useState<string | null>(
    defaultPreset.defaultRoadId
  );
  const [cornerConditionUnresolved, setCornerConditionUnresolved] = useState<boolean>(false);
  const [roadWidthMode, setRoadWidthMode] = useState<RoadWidthMode>('DEMO_10M');
  const [userSuppliedRowM, setUserSuppliedRowM] = useState<number>(10);
  const [buildingType, setBuildingType] = useState<BuildingType>('condo');
  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(null);

  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [draftPoints, setDraftPoints] = useState<LonLat[]>([]);

  const result = useMemo(
    () =>
      evaluatePlotFeasibility({
        ringLonLat,
        facingEdgeIndices,
        selectedRoadId,
        cornerConditionUnresolved,
        roadWidthMode,
        userSuppliedRowM,
        buildingType,
      }),
    [
      ringLonLat,
      facingEdgeIndices,
      selectedRoadId,
      cornerConditionUnresolved,
      roadWidthMode,
      userSuppliedRowM,
      buildingType,
    ]
  );

  const activeConcept =
    result.concepts.find((c) => c.id === selectedConceptId) ?? result.concepts[0] ?? null;
  const edgeCount = stripClosingPoint(ringLonLat).length;

  const handleSelectPreset = useCallback((presetId: string) => {
    const preset = PLOT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setIsDrawing(false);
    setDraftPoints([]);
    setActivePresetId(preset.id);
    setRingLonLat(preset.ringLonLat);
    setFacingEdgeIndices(preset.facingEdgeIndices);
    setSelectedRoadId(preset.defaultRoadId);
    setCornerConditionUnresolved(false);
  }, []);

  const handleUpdateRing = useCallback((nextRing: LonLat[]) => {
    setActivePresetId('custom');
    setRingLonLat(nextRing);
  }, []);

  const handleToggleFacingEdge = useCallback((idx: number) => {
    setFacingEdgeIndices((prev) => {
      if (prev.includes(idx)) {
        return prev.length > 1 ? prev.filter((i) => i !== idx) : prev;
      }
      return [...prev, idx].sort((a, b) => a - b);
    });
  }, []);

  const handleAddDraftPoint = useCallback((pt: LonLat) => {
    setDraftPoints((prev) => [...prev, pt]);
  }, []);

  const handleFinishDraw = useCallback(() => {
    if (draftPoints.length < 3) return;
    setActivePresetId('custom');
    setRingLonLat(draftPoints);
    setFacingEdgeIndices([0]);
    setIsDrawing(false);
    setDraftPoints([]);
  }, [draftPoints]);

  return (
    <div className="flex h-screen flex-col bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-4 py-2.5">
        <div>
          <h1 className="text-sm font-bold tracking-tight text-white sm:text-base">
            Bangkok Zone <span className="text-amber-400">ย.10-8</span> Plot Feasibility Tool (V1)
          </h1>
          <p className="text-[11px] text-slate-400">
            Pre-architect feasibility explorer · Below-high-rise (&lt; 23 m / &lt; 10,000 m²) modeled scope · Not a BMA permit determination
          </p>
        </div>
        <div className="rounded bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-300 ring-1 ring-amber-500/30">
          Demo Plot &amp; 10 m / 8 m ROW are illustrative scenarios — verify survey &amp; road registry
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="grid min-h-0 flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-12">
        {/* Left: Map on Top (easier to inspect plot & streets) + Compact Controls below */}
        <section className="flex min-h-0 flex-col gap-2.5 lg:col-span-4">
          <div className="min-h-[300px] flex-1">
            <MapPlotEditor
              ringLonLat={ringLonLat}
              facingEdgeIndices={facingEdgeIndices}
              selectedRoadId={selectedRoadId}
              isDrawing={isDrawing}
              draftPoints={draftPoints}
              onUpdateRing={handleUpdateRing}
              onToggleFacingEdge={handleToggleFacingEdge}
              onSelectRoad={setSelectedRoadId}
              onAddDraftPoint={handleAddDraftPoint}
            />
          </div>
          <ControlPanel
            activePresetId={activePresetId}
            edgeCount={edgeCount}
            facingEdgeIndices={facingEdgeIndices}
            selectedRoadId={selectedRoadId}
            cornerConditionUnresolved={cornerConditionUnresolved}
            roadWidthMode={roadWidthMode}
            userSuppliedRowM={userSuppliedRowM}
            buildingType={buildingType}
            isDrawing={isDrawing}
            draftPointCount={draftPoints.length}
            onSelectPreset={handleSelectPreset}
            onToggleFacingEdge={handleToggleFacingEdge}
            onSelectRoad={setSelectedRoadId}
            onToggleCornerUnresolved={setCornerConditionUnresolved}
            onChangeRoadWidthMode={setRoadWidthMode}
            onChangeUserRowM={setUserSuppliedRowM}
            onChangeBuildingType={setBuildingType}
            onStartDraw={() => {
              setDraftPoints([]);
              setIsDrawing(true);
            }}
            onFinishDraw={handleFinishDraw}
            onCancelDraw={() => {
              setIsDrawing(false);
              setDraftPoints([]);
            }}
          />
        </section>

        {/* Center: 3D Envelope & Massing */}
        <section className="min-h-[360px] lg:col-span-4">
          <Viewport3D result={result} activeConcept={activeConcept} />
        </section>

        {/* Right: Results, Floors & Checklist */}
        <section className="min-h-0 overflow-y-auto pr-1 lg:col-span-4">
          <ResultsPanel
            result={result}
            activeConcept={activeConcept}
            onSelectConcept={setSelectedConceptId}
          />
        </section>
      </main>
    </div>
  );
}
export default App;
