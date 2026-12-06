import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ControlPanel } from './components/ControlPanel';
import { MapPlotEditor } from './components/MapPlotEditor';
import { ResultsPanel } from './components/ResultsPanel';
import { Viewport3D } from './components/Viewport3D';
import { PLOT_PRESETS } from './data/presets';
import { evaluatePlotFeasibility } from './engine/feasibility';
import { stripClosingPoint } from './engine/geometry';
import type { BuildingType, LonLat, RoadWidthMode } from './engine/types';

const MIN_LEFT_WIDTH = 300;
const MIN_CENTER_WIDTH = 320;
const MIN_RIGHT_WIDTH = 320;
const DIVIDER_WIDTH = 8;
const DIVIDERS_TOTAL_WIDTH = DIVIDER_WIDTH * 2;
const CONTAINER_PADDING_X = 24; // p-3 (12px * 2)
const THREE_PANE_BREAKPOINT =
  MIN_LEFT_WIDTH + MIN_CENTER_WIDTH + MIN_RIGHT_WIDTH + DIVIDERS_TOTAL_WIDTH + CONTAINER_PADDING_X;

function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), Math.max(min, max));
}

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

  // Resizable IDE pane widths & 3D Fullscreen state
  const mainRef = useRef<HTMLElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1366
  );
  const [leftWidth, setLeftWidth] = useState<number>(() =>
    typeof window !== 'undefined'
      ? clamp(Math.round((window.innerWidth - 40) * 0.32), MIN_LEFT_WIDTH, 480)
      : 420
  );
  const [rightWidth, setRightWidth] = useState<number>(() =>
    typeof window !== 'undefined'
      ? clamp(Math.round((window.innerWidth - 40) * 0.33), MIN_RIGHT_WIDTH, 520)
      : 440
  );
  const [is3DFullscreen, setIs3DFullscreen] = useState<boolean>(false);
  const [activeDragSide, setActiveDragSide] = useState<'left' | 'right' | null>(null);

  const isThreePane = containerWidth >= THREE_PANE_BREAKPOINT;
  const availWidth = Math.max(
    MIN_LEFT_WIDTH + MIN_CENTER_WIDTH + MIN_RIGHT_WIDTH,
    containerWidth - CONTAINER_PADDING_X - DIVIDERS_TOTAL_WIDTH
  );

  // Clamp saved pane widths whenever container resizes so center pane never drops below MIN_CENTER_WIDTH
  const clampedLeft = clamp(leftWidth, MIN_LEFT_WIDTH, availWidth - MIN_RIGHT_WIDTH - MIN_CENTER_WIDTH);
  const clampedRight = clamp(rightWidth, MIN_RIGHT_WIDTH, availWidth - clampedLeft - MIN_CENTER_WIDTH);

  useEffect(() => {
    const updateWidth = () => {
      const w = mainRef.current?.clientWidth ?? window.innerWidth;
      setContainerWidth(w);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    if (mainRef.current) ro.observe(mainRef.current);
    window.addEventListener('resize', updateWidth);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateWidth);
    };
  }, []);

  // Esc exits 3D fullscreen without changing pane widths, camera, or selection
  useEffect(() => {
    if (!is3DFullscreen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setIs3DFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [is3DFullscreen]);

  const startDividerDrag = useCallback(
    (side: 'left' | 'right', ev: React.PointerEvent<HTMLDivElement>) => {
      ev.preventDefault();
      const startX = ev.clientX;
      const startLeft = clampedLeft;
      const startRight = clampedRight;
      const currentAvail =
        (mainRef.current?.clientWidth ?? window.innerWidth) -
        CONTAINER_PADDING_X -
        DIVIDERS_TOTAL_WIDTH;

      setActiveDragSide(side);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';

      const onMove = (moveEv: PointerEvent) => {
        const dx = moveEv.clientX - startX;
        if (side === 'left') {
          const maxLeft = currentAvail - startRight - MIN_CENTER_WIDTH;
          setLeftWidth(clamp(startLeft + dx, MIN_LEFT_WIDTH, maxLeft));
        } else {
          const maxRight = currentAvail - startLeft - MIN_CENTER_WIDTH;
          setRightWidth(clamp(startRight - dx, MIN_RIGHT_WIDTH, maxRight));
        }
      };

      const onUp = () => {
        setActiveDragSide(null);
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [clampedLeft, clampedRight]
  );

  const handleDividerKeyDown = useCallback(
    (side: 'left' | 'right', ev: React.KeyboardEvent<HTMLDivElement>) => {
      const step = ev.shiftKey ? 48 : 16;
      const maxLeft = availWidth - clampedRight - MIN_CENTER_WIDTH;
      const maxRight = availWidth - clampedLeft - MIN_CENTER_WIDTH;

      if (side === 'left') {
        if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          setLeftWidth(clamp(clampedLeft - step, MIN_LEFT_WIDTH, maxLeft));
        } else if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          setLeftWidth(clamp(clampedLeft + step, MIN_LEFT_WIDTH, maxLeft));
        } else if (ev.key === 'Home') {
          ev.preventDefault();
          setLeftWidth(MIN_LEFT_WIDTH);
        } else if (ev.key === 'End') {
          ev.preventDefault();
          setLeftWidth(Math.max(MIN_LEFT_WIDTH, maxLeft));
        }
      } else {
        if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          setRightWidth(clamp(clampedRight + step, MIN_RIGHT_WIDTH, maxRight));
        } else if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          setRightWidth(clamp(clampedRight - step, MIN_RIGHT_WIDTH, maxRight));
        } else if (ev.key === 'Home') {
          ev.preventDefault();
          setRightWidth(MIN_RIGHT_WIDTH);
        } else if (ev.key === 'End') {
          ev.preventDefault();
          setRightWidth(Math.max(MIN_RIGHT_WIDTH, maxRight));
        }
      }
    },
    [availWidth, clampedLeft, clampedRight]
  );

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

  const maxLeftBound = Math.max(MIN_LEFT_WIDTH, availWidth - clampedRight - MIN_CENTER_WIDTH);
  const maxRightBound = Math.max(MIN_RIGHT_WIDTH, availWidth - clampedLeft - MIN_CENTER_WIDTH);

  return (
    <div className="flex h-screen flex-col bg-[#111113] text-zinc-100">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2b2b30] bg-[#161619] px-4 py-2.5">
        <div>
          <h1 className="text-sm font-semibold tracking-tight text-zinc-100 sm:text-base">
            Bangkok Zone <span className="font-bold text-zinc-50">ย.10-8</span> Plot Feasibility Tool (V1)
          </h1>
          <p className="text-[11px] text-zinc-400">
            Pre-architect feasibility explorer · Below-high-rise (&lt; 23 m / &lt; 10,000 m²) modeled scope · Not a BMA permit determination
          </p>
        </div>
        <div className="flex items-center gap-1.5 rounded border border-[#34343b] bg-[#1c1c20] px-2.5 py-1 text-[11px] text-zinc-300">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden="true" />
          Demo Plot &amp; 10 m / 8 m ROW are illustrative scenarios — verify survey &amp; road registry
        </div>
      </header>

      {/* Main Resizable 3-Pane Workspace (desktop >= 980px) or Responsive Stacked Layout (< 980px) */}
      <main
        ref={mainRef}
        className={
          isThreePane
            ? 'flex min-h-0 flex-1 overflow-hidden p-3'
            : 'results-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3'
        }
      >
        {/* Left: Map & Inputs */}
        <section
          data-testid="pane-left"
          style={isThreePane ? { width: `${clampedLeft}px` } : undefined}
          className={
            isThreePane
              ? 'flex min-h-0 shrink-0 flex-col gap-2.5'
              : 'flex shrink-0 flex-col gap-2.5'
          }
        >
          <div className={isThreePane ? 'min-h-[260px] flex-1' : 'h-[320px] shrink-0'}>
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

        {/* Left Draggable Vertical Divider */}
        {isThreePane && (
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Resize Map and Inputs panel"
            aria-valuemin={MIN_LEFT_WIDTH}
            aria-valuemax={maxLeftBound}
            aria-valuenow={clampedLeft}
            onPointerDown={(e) => startDividerDrag('left', e)}
            onKeyDown={(e) => handleDividerKeyDown('left', e)}
            className={`group flex w-2 shrink-0 cursor-col-resize items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-300`}
          >
            <div
              className={`h-full w-[2px] rounded-full transition ${
                activeDragSide === 'left'
                  ? 'bg-zinc-300'
                  : 'bg-[#2b2b30] group-hover:bg-zinc-500 group-focus-visible:bg-zinc-300'
              }`}
            />
          </div>
        )}

        {/* Center: 3D View */}
        <section
          data-testid="pane-center"
          className={isThreePane ? 'min-h-0 min-w-[320px] flex-1' : 'h-[480px] shrink-0'}
        >
          <Viewport3D
            result={result}
            activeConcept={activeConcept}
            isFullscreen={is3DFullscreen}
            onToggleFullscreen={() => setIs3DFullscreen((v) => !v)}
          />
        </section>

        {/* Right Draggable Vertical Divider */}
        {isThreePane && (
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Resize Results panel"
            aria-valuemin={MIN_RIGHT_WIDTH}
            aria-valuemax={maxRightBound}
            aria-valuenow={clampedRight}
            onPointerDown={(e) => startDividerDrag('right', e)}
            onKeyDown={(e) => handleDividerKeyDown('right', e)}
            className={`group flex w-2 shrink-0 cursor-col-resize items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-300`}
          >
            <div
              className={`h-full w-[2px] rounded-full transition ${
                activeDragSide === 'right'
                  ? 'bg-zinc-300'
                  : 'bg-[#2b2b30] group-hover:bg-zinc-500 group-focus-visible:bg-zinc-300'
              }`}
            />
          </div>
        )}

        {/* Right: Results Planning Report */}
        <section
          data-testid="pane-right"
          tabIndex={0}
          aria-label="Results planning report"
          style={isThreePane ? { width: `${clampedRight}px` } : undefined}
          className={
            isThreePane
              ? 'results-scrollbar min-h-0 shrink-0 overflow-y-auto pr-1 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-500'
              : 'results-scrollbar pr-1'
          }
        >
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
