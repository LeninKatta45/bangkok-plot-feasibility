import { AlertTriangle, CheckCircle2, Info, ShieldAlert, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { CheckStatus, ConceptDesign, FeasibilityResult } from '../engine/types';

interface ResultsPanelProps {
  result: FeasibilityResult;
  activeConcept: ConceptDesign | null;
  onSelectConcept: (conceptId: string) => void;
}

function StatusMarker({ status, label }: { status: CheckStatus; label?: string }) {
  const styles: Record<CheckStatus, { text: string; dot: string }> = {
    PASS: { text: 'text-emerald-400', dot: 'bg-emerald-400' },
    FAIL: { text: 'text-rose-400', dot: 'bg-rose-400' },
    NEEDS_VERIFICATION: { text: 'text-amber-400', dot: 'bg-amber-400' },
    OUT_OF_V1_SCOPE: { text: 'text-zinc-300', dot: 'bg-zinc-400' },
  };
  const text = label ?? status.replace(/_/g, ' ');
  const style = styles[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 text-[11px] font-semibold tracking-wide ${style.text}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {status === 'PASS' && <CheckCircle2 className="h-3 w-3" />}
      {status === 'FAIL' && <XCircle className="h-3 w-3" />}
      {status === 'NEEDS_VERIFICATION' && <AlertTriangle className="h-3 w-3" />}
      {status === 'OUT_OF_V1_SCOPE' && <ShieldAlert className="h-3 w-3" />}
      {text}
    </span>
  );
}

export function ResultsPanel({ result, activeConcept, onSelectConcept }: ResultsPanelProps) {
  const [showAssumptions, setShowAssumptions] = useState(false);

  const activeEnvelope =
    activeConcept && activeConcept.totalHeightM <= 15.0 ? result.shortEnvelope : result.envelope;
  const isOutOfScope = result.overallVerdict === 'OUT_OF_V1_SCOPE';
  const activeModeledStatus = isOutOfScope
    ? 'OUT_OF_V1_SCOPE'
    : activeConcept?.modeledChecksStatus ?? result.modeledChecksStatus;
  const activeOverallVerdict = isOutOfScope
    ? 'OUT_OF_V1_SCOPE'
    : activeConcept?.overallVerdict ?? result.overallVerdict;
  const activeChecks = activeConcept?.checks ?? result.ruleSummary;

  return (
    <div className="@container flex flex-col gap-3 text-xs">
      {/* Validation Error */}
      {!result.isValidPolygon && (
        <div className="rounded-md border border-[#2b2b30] border-l-2 border-l-rose-400 bg-[#161619] p-3 text-zinc-200">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-zinc-100">Invalid Plot Polygon</span>
            <StatusMarker status="FAIL" label="INVALID GEOMETRY" />
          </div>
          <p className="mt-1 text-zinc-300">{result.validationError}</p>
        </div>
      )}

      {/* Planning Report Header & Site Verdict */}
      <div className="rounded-md border border-[#2b2b30] bg-[#161619] p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Modeled Geometry &amp; Rules
            </div>
            <div className="mt-1">
              <StatusMarker
                status={activeModeledStatus}
                label={
                  activeModeledStatus === 'OUT_OF_V1_SCOPE'
                    ? 'OUT OF SCOPE'
                    : activeModeledStatus === 'PASS'
                      ? 'FITS MODELED CHECKS'
                      : activeModeledStatus === 'FAIL'
                        ? 'MODELED CHECKS FAIL'
                        : 'MODELED: NEEDS VERIFICATION'
                }
              />
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Overall Site Verdict
            </div>
            <div className="mt-1 flex justify-end">
              <StatusMarker
                status={activeOverallVerdict}
                label={activeOverallVerdict === 'OUT_OF_V1_SCOPE' ? 'OUT OF SCOPE' : undefined}
              />
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 border-t border-[#26262b] pt-2 text-[11px] text-zinc-300">
          <span>
            Plot: <strong className="tabular-nums text-zinc-100">{result.plotAreaSqm.toFixed(1)} m²</strong>{' '}
            <span className="tabular-nums text-zinc-400">({result.perimeterM.toFixed(1)} m perim.)</span>
          </span>
          <span>
            Zone (Approx.):{' '}
            <strong
              className={
                result.zoneCheck.status === 'INSIDE'
                  ? 'text-emerald-400'
                  : result.zoneCheck.status === 'CROSS_BOUNDARY' || result.zoneCheck.status === 'BORDERLINE'
                    ? 'text-amber-400'
                    : result.zoneCheck.status === 'OUTSIDE'
                      ? 'text-zinc-300'
                      : 'text-rose-400'
              }
            >
              {result.zoneCheck.status}
            </strong>
          </span>
          <span>
            Road Setup:{' '}
            <strong className={result.roadAssessment.roadSetupResolved ? 'text-emerald-400' : 'text-amber-400'}>
              {result.roadAssessment.roadSetupResolved ? 'ALIGNED (SCENARIO)' : 'NEEDS VERIFICATION'}
            </strong>
          </span>
        </div>
        <p className="mt-1 text-[11px] text-zinc-400">{result.zoneCheck.detail}</p>
        {!result.roadAssessment.roadSetupResolved && !isOutOfScope && (
          <p className="mt-1 text-[11px] text-amber-400">{result.roadAssessment.reason}</p>
        )}
      </div>

      {/* Out-of-scope banner suppresses zone-specific FAR, envelope, and concept cards */}
      {isOutOfScope && result.isValidPolygon && (
        <div className="rounded-md border border-[#2b2b30] border-l-2 border-l-zinc-400 bg-[#161619] p-3 text-zinc-200">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-zinc-100">Outside Supported Zone ย.10-8</span>
            <StatusMarker status="OUT_OF_V1_SCOPE" label="OUT OF SCOPE" />
          </div>
          <p className="mt-1 text-[11px] text-zinc-400">
            This plot lies outside the approximate ย.10-8 boundary. The plot outline stays visible on the map and 3D ground plane, while ย.10-8 FAR, setback envelope, and concept designs are suppressed.
          </p>
        </div>
      )}

      {/* Planning Report Capacity Hierarchy: Lead with Concept Floor Area; keep FAR & Envelope secondary */}
      {!isOutOfScope && result.isValidPolygon && (
        <div className="rounded-md border border-[#2b2b30] bg-[#161619] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Feasibility Yield Summary
          </div>

          {/* Primary Figure: Concept Floor Area */}
          <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2 border-b border-[#26262b] pb-2.5">
            <div>
              <div className="text-[11px] font-medium text-zinc-300">
                Concept Floor Area (Summed Plates)
              </div>
              <div className="mt-0.5 text-2xl font-bold tracking-tight tabular-nums text-zinc-50">
                {activeConcept
                  ? `${activeConcept.totalGfaSqm.toLocaleString(undefined, {
                      maximumFractionDigits: 0,
                    })} m²`
                  : '0 m²'}
              </div>
            </div>
            <div className="text-right text-[11px] tabular-nums text-zinc-300">
              {activeConcept ? (
                <>
                  <div className="font-semibold text-zinc-100">
                    Achieved FAR {activeConcept.achievedFar.toFixed(2)}:1
                  </div>
                  <div className="text-zinc-400">
                    {activeConcept.floors.length} floors · {activeConcept.totalHeightM.toFixed(1)} m tall
                  </div>
                </>
              ) : (
                <div className="text-zinc-400">No concept fits</div>
              )}
            </div>
          </div>

          {/* Visually Secondary Reference Ceilings */}
          <div className="mt-2.5 grid grid-cols-1 gap-2 @[340px]:grid-cols-2">
            <div className="rounded border border-[#26262b] bg-[#121214] px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                Theoretical FAR (8:1 Ceiling)
              </div>
              <div className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-300">
                {result.theoreticalFarCapSqm !== null
                  ? `${result.theoreticalFarCapSqm.toLocaleString(undefined, { maximumFractionDigits: 0 })} m²`
                  : '—'}
              </div>
              <div className="mt-0.5 text-[10px] text-zinc-500">
                Numeric cap only (not a 3D form)
              </div>
            </div>

            <div className="rounded border border-[#26262b] bg-[#121214] px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                Scenario Envelope Ref.
              </div>
              <div className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-300">
                {!activeEnvelope.roadSetupResolved || activeEnvelope.scenarioRoadWidthM === null
                  ? 'Unresolved'
                  : `${activeEnvelope.maxEnvelopeSliceAreaSqm.toLocaleString(undefined, {
                      maximumFractionDigits: 0,
                    })} m²`}
              </div>
              <div className="mt-0.5 text-[10px] text-zinc-500">
                {!activeEnvelope.roadSetupResolved || activeEnvelope.scenarioRoadWidthM === null
                  ? 'Road setup unresolved'
                  : `Ref. floor-plate sum (${activeEnvelope.governingFrontSetbackM.toFixed(1)} m front, ≤ ${activeEnvelope.v1HeightCapM} m)`}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Concept Comparison Cards (stack on narrow panes, 2-up when wide) */}
      {!isOutOfScope && result.concepts.length > 0 && (
        <div className="grid grid-cols-1 gap-2 @[390px]:grid-cols-2">
          {result.concepts.map((concept) => {
            const isSelected = activeConcept?.id === concept.id;
            return (
              <button
                key={concept.id}
                type="button"
                onClick={() => onSelectConcept(concept.id)}
                className={`rounded-md border p-2.5 text-left transition ${
                  isSelected
                    ? 'border-zinc-400 bg-[#222227]'
                    : 'border-[#28282e] bg-[#141416] hover:border-zinc-600'
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="font-semibold text-zinc-100">{concept.name}</div>
                  <StatusMarker
                    status={concept.modeledChecksStatus}
                    label={
                      concept.modeledChecksStatus === 'PASS'
                        ? 'PASS'
                        : concept.modeledChecksStatus === 'FAIL'
                          ? 'FAIL'
                          : 'VERIFY'
                    }
                  />
                </div>
                <div className="mt-0.5 text-[10px] text-zinc-400">{concept.typology}</div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums text-zinc-200">
                  <span>
                    <strong>{concept.totalGfaSqm.toFixed(0)} m²</strong>{' '}
                    <span className="text-zinc-400">(FAR {concept.achievedFar.toFixed(2)})</span>
                  </span>
                  <span className="text-zinc-300">
                    {concept.floors.length}F · {concept.totalHeightM.toFixed(1)} m
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Infeasibility Message */}
      {result.infeasibilityReason && (
        <div className="rounded-md border border-[#2b2b30] border-l-2 border-l-amber-400 bg-[#161619] p-3 text-zinc-200">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-zinc-100">No Supported Concept Fits These Assumptions</span>
            <StatusMarker status="FAIL" label="INFEASIBLE" />
          </div>
          <p className="mt-1 text-[11px] text-zinc-400">{result.infeasibilityReason}</p>
        </div>
      )}

      {/* Active Concept Floor-by-Floor & Open Space */}
      {activeConcept && (
        <>
          <div className="rounded-md border border-[#2b2b30] bg-[#161619] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-zinc-100">{activeConcept.name}</div>
                <div className="text-[11px] text-zinc-400">{activeConcept.typology}</div>
              </div>
              <span className="rounded border border-[#323239] bg-[#121214] px-2 py-0.5 text-[11px] tabular-nums text-zinc-300">
                Front Setback: {activeConcept.governingFrontSetbackM.toFixed(1)} m
              </span>
            </div>

            <div className="overflow-x-auto results-scrollbar">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-[#2b2b30] text-[10px] uppercase tracking-wider text-zinc-400">
                  <tr>
                    <th className="py-1 pr-2">Floor</th>
                    <th className="py-1 pr-2">Use</th>
                    <th className="py-1 pr-2 text-right">Top (m)</th>
                    <th className="py-1 pr-2 text-right">Area (m²)</th>
                    <th className="py-1 text-right">2:1 Plane</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#232328] tabular-nums">
                  {activeConcept.floors.map((f) => (
                    <tr key={f.label}>
                      <td className="py-1 pr-2 font-medium text-zinc-200">{f.label}</td>
                      <td className="py-1 pr-2 text-zinc-300">{f.use}</td>
                      <td className="py-1 pr-2 text-right text-zinc-300">{f.topElevationM.toFixed(1)}</td>
                      <td className="py-1 pr-2 text-right font-mono text-zinc-200">
                        {f.areaSqm.toFixed(1)}
                      </td>
                      <td className="py-1 text-right">
                        {f.fits2to1AtTopElevation === false ? (
                          <span className="font-medium text-rose-400">
                            FAIL (&gt;{f.max2to1AllowedAtFrontM?.toFixed(1)}m)
                          </span>
                        ) : !f.fitsSetbackAtFloor ? (
                          <span className="font-medium text-rose-400">Setback FAIL</span>
                        ) : f.fits2to1AtTopElevation === true && f.max2to1AllowedAtFrontM !== null ? (
                          <span className="text-emerald-400">
                            PASS ≤ {f.max2to1AllowedAtFrontM.toFixed(1)}m
                          </span>
                        ) : (
                          <span className="text-amber-400">Needs verification</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Open Space & Permeable Planting Geometry */}
          <div className="rounded-md border border-[#2b2b30] bg-[#161619] p-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Geometric Open Space &amp; Permeable Planting
            </div>
            <div className="grid grid-cols-1 gap-2 text-[11px] @[340px]:grid-cols-2">
              <div className="rounded border border-[#26262b] bg-[#121214] p-2">
                <div className="text-zinc-400">Qualifying Open Space (ที่ว่าง)</div>
                <div className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-100">
                  {activeConcept.openSpace.qualifyingOpenSpaceSqm.toFixed(1)} m²
                </div>
                <div className="text-[10px] tabular-nums text-zinc-500">
                  Req ≥ {activeConcept.openSpace.bindingOpenSpaceMinSqm.toFixed(1)} m² (BMA{' '}
                  {activeConcept.openSpace.bmaRequiredOpenSpaceSqm.toFixed(0)} / OSR{' '}
                  {activeConcept.openSpace.osrRequiredOpenSpaceSqm.toFixed(0)})
                </div>
              </div>
              <div className="rounded border border-[#26262b] bg-[#121214] p-2">
                <div className="text-zinc-400">Explicit Permeable Planting</div>
                <div className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-100">
                  {activeConcept.openSpace.explicitPlantingSqm.toFixed(1)} m²
                </div>
                <div className="text-[10px] tabular-nums text-zinc-500">
                  Req ≥ {activeConcept.openSpace.requiredPermeablePlantingSqm.toFixed(1)} m² (50% of provided)
                </div>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] tabular-nums text-zinc-400">
              <span>
                Uncovered Hardscape (Open space only):{' '}
                <strong className="text-zinc-200">
                  {activeConcept.openSpace.qualifyingUncoveredHardscapeSqm.toFixed(1)} m²
                </strong>
              </span>
              <span>
                Covered Canopies (Excluded from both):{' '}
                <strong className="text-zinc-200">
                  {activeConcept.openSpace.nonQualifyingCoveredSqm.toFixed(1)} m²
                </strong>
              </span>
              <span>
                Slivers &lt;1.0 m (Assumed non-planting):{' '}
                <strong className="text-zinc-300">
                  {activeConcept.openSpace.excludedNarrowSliverSqm.toFixed(1)} m²
                </strong>
              </span>
            </div>
          </div>
        </>
      )}

      {/* Checklist */}
      {activeChecks.length > 0 && (
        <div className="rounded-md border border-[#2b2b30] bg-[#161619] p-3">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Rule &amp; Verification Checklist
          </div>
          <div className="flex flex-col divide-y divide-[#232328] border-t border-[#26262b]">
            {activeChecks.map((item) => (
              <div key={item.id} className="py-2 first:pt-2 last:pb-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium text-zinc-100">{item.title}</div>
                    <div className="text-[10px] text-zinc-400">
                      {item.clause} · {item.category === 'SITE_VERIFICATION' ? 'Site Verification' : 'Modeled Check'}
                      {item.isAssumption ? ' · Engineering Assumption' : ''}
                    </div>
                  </div>
                  <StatusMarker status={item.status} />
                </div>
                <p className="mt-1 text-[11px] text-zinc-300">{item.detail}</p>
                {(item.limitText || item.actualText) && (
                  <div className="mt-1 flex flex-wrap gap-3 text-[10px] tabular-nums text-zinc-400">
                    {item.limitText && <span>Limit: {item.limitText}</span>}
                    {item.actualText && <span>Actual: {item.actualText}</span>}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Assumptions & V1 Limits */}
      <div className="rounded-md border border-[#2b2b30] bg-[#161619] p-3">
        <button
          type="button"
          onClick={() => setShowAssumptions((v) => !v)}
          className="flex w-full items-center justify-between text-left font-semibold text-zinc-200"
        >
          <span className="inline-flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5 text-zinc-400" /> V1 Scope Limits, Assumptions &amp; Attribution
          </span>
          <span className="text-[11px] text-zinc-400">{showAssumptions ? 'Hide' : 'Show'}</span>
        </button>

        {showAssumptions && (
          <div className="mt-2 space-y-2 border-t border-[#26262b] pt-2 text-[11px] text-zinc-300">
            <div>
              <div className="font-semibold text-zinc-200">V1 Scope Exclusions</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-zinc-400">
                {result.v1Exclusions.map((ex, i) => (
                  <li key={i}>{ex}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="font-semibold text-zinc-200">Envelope &amp; Geometry Assumptions</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-zinc-400">
                {activeEnvelope.simplifiedPlaneAssumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
                <li>1.0 m minimum planting-strip width is a modeling assumption, not a statutory rule.</li>
              </ul>
            </div>
            <div className="text-[10px] text-zinc-400">
              Spatial Context: &copy; OpenStreetMap contributors (ODbL-1.0, retrieved 2026-12-06, bbox 100.5805–100.5865°E / 13.7262–13.7308°N, 279 buildings / 97 road ways). Basemap tiles require network connectivity.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
