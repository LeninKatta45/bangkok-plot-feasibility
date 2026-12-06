import { AlertTriangle, CheckCircle2, Info, ShieldAlert, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { CheckStatus, ConceptDesign, FeasibilityResult } from '../engine/types';

interface ResultsPanelProps {
  result: FeasibilityResult;
  activeConcept: ConceptDesign | null;
  onSelectConcept: (conceptId: string) => void;
}

function StatusBadge({ status, label }: { status: CheckStatus; label?: string }) {
  const styles: Record<CheckStatus, string> = {
    PASS: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/40',
    FAIL: 'bg-rose-500/15 text-rose-300 ring-rose-500/40',
    NEEDS_VERIFICATION: 'bg-amber-500/15 text-amber-300 ring-amber-500/40',
    OUT_OF_V1_SCOPE: 'bg-purple-500/15 text-purple-300 ring-purple-500/40',
  };
  const text = label ?? status.replace(/_/g, ' ');
  return (
    <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ring-1 ${styles[status]}`}>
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
    <div className="flex flex-col gap-3 text-xs">
      {/* Validation Error */}
      {!result.isValidPolygon && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 p-3 text-rose-200">
          <div className="font-semibold">Invalid Plot Polygon</div>
          <p className="mt-1 text-rose-300">{result.validationError}</p>
        </div>
      )}

      {/* Split Verdict Banner */}
      <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-400">
              Modeled Geometry &amp; Rules
            </div>
            <div className="mt-1">
              <StatusBadge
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
            <div className="text-[11px] uppercase tracking-wide text-slate-400">
              Overall Site Verdict
            </div>
            <div className="mt-1">
              <StatusBadge
                status={activeOverallVerdict}
                label={activeOverallVerdict === 'OUT_OF_V1_SCOPE' ? 'OUT OF SCOPE' : undefined}
              />
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-800 pt-2 text-[11px] text-slate-300">
          <span>
            Plot: <strong>{result.plotAreaSqm.toFixed(1)} m²</strong> ({result.perimeterM.toFixed(1)} m perim.)
          </span>
          <span>
            Zone (Approx.):{' '}
            <strong
              className={
                result.zoneCheck.status === 'INSIDE'
                  ? 'text-emerald-300'
                  : result.zoneCheck.status === 'CROSS_BOUNDARY' || result.zoneCheck.status === 'BORDERLINE'
                    ? 'text-amber-300'
                    : 'text-rose-300'
              }
            >
              {result.zoneCheck.status}
            </strong>
          </span>
          <span>
            Road Setup:{' '}
            <strong className={result.roadAssessment.roadSetupResolved ? 'text-emerald-300' : 'text-amber-300'}>
              {result.roadAssessment.roadSetupResolved ? 'ALIGNED (SCENARIO)' : 'NEEDS VERIFICATION'}
            </strong>
          </span>
        </div>
        <p className="mt-1 text-[11px] text-slate-400">{result.zoneCheck.detail}</p>
        {!result.roadAssessment.roadSetupResolved && (
          <p className="mt-1 text-[11px] text-amber-300">{result.roadAssessment.reason}</p>
        )}
      </div>

      {/* Out-of-scope banner suppresses zone-specific FAR, envelope, and concept cards */}
      {isOutOfScope && result.isValidPolygon && (
        <div className="rounded-lg border border-purple-500/40 bg-purple-950/30 p-3 text-purple-200">
          <div className="font-semibold">Outside Supported Zone ย.10-8 (Out of V1 Scope)</div>
          <p className="mt-1 text-[11px] text-purple-200/90">
            This plot lies outside the approximate ย.10-8 boundary. The plot outline stays visible on the map and 3D ground plane, while ย.10-8 FAR, setback envelope, and concept designs are suppressed.
          </p>
        </div>
      )}

      {/* Concept Comparison Cards */}
      {!isOutOfScope && result.concepts.length > 0 && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {result.concepts.map((concept) => {
            const isSelected = activeConcept?.id === concept.id;
            return (
              <button
                key={concept.id}
                type="button"
                onClick={() => onSelectConcept(concept.id)}
                className={`rounded-lg border p-2.5 text-left transition ${
                  isSelected
                    ? 'border-sky-500/80 bg-sky-950/30 ring-1 ring-sky-500/40'
                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="font-semibold text-slate-100">{concept.name}</div>
                  <StatusBadge
                    status={concept.modeledChecksStatus}
                    label={
                      concept.modeledChecksStatus === 'PASS'
                        ? 'Modeled OK'
                        : concept.modeledChecksStatus === 'FAIL'
                          ? 'Modeled Fail'
                          : 'Needs Verif.'
                    }
                  />
                </div>
                <div className="mt-0.5 text-[10px] text-slate-400">{concept.typology}</div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-200">
                  <span>
                    <strong>{concept.totalGfaSqm.toFixed(0)} m²</strong> (FAR {concept.achievedFar.toFixed(2)})
                  </span>
                  <span>
                    {concept.floors.length}F · {concept.totalHeightM.toFixed(1)} m
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Three Strictly Separated Capacity Outputs */}
      {!isOutOfScope && result.isValidPolygon && (
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
          <div className="text-[10px] uppercase tracking-wide text-slate-400">
            1. Theoretical FAR (8:1)
          </div>
          <div className="mt-1 text-base font-bold text-slate-100">
            {result.theoreticalFarCapSqm !== null
              ? `${result.theoreticalFarCapSqm.toLocaleString(undefined, { maximumFractionDigits: 0 })} m²`
              : '—'}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-400">
            Numeric ceiling only (FAR does not define building shape)
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
          <div className="text-[10px] uppercase tracking-wide text-slate-400">
            2. Scenario 3D Envelope
          </div>
          <div className="mt-1 text-base font-bold text-sky-300">
            {!activeEnvelope.roadSetupResolved || activeEnvelope.scenarioRoadWidthM === null
              ? 'Unresolved'
              : `${activeEnvelope.maxEnvelopeSliceAreaSqm.toLocaleString(undefined, {
                  maximumFractionDigits: 0,
                })} m²`}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-400">
            {!activeEnvelope.roadSetupResolved || activeEnvelope.scenarioRoadWidthM === null
              ? 'Road setup unresolved'
              : `Ref. floor-plate sum (${activeEnvelope.governingFrontSetbackM.toFixed(1)} m front, ≤ ${activeEnvelope.v1HeightCapM} m)`}
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
          <div className="text-[10px] uppercase tracking-wide text-slate-400">
            3. Concept Floor Sum
          </div>
          <div className="mt-1 text-base font-bold text-emerald-300">
            {activeConcept
              ? `${activeConcept.totalGfaSqm.toLocaleString(undefined, {
                  maximumFractionDigits: 0,
                })} m²`
              : '0 m²'}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-400">
            {activeConcept
              ? `FAR ${activeConcept.achievedFar.toFixed(2)}:1 · ${activeConcept.totalHeightM.toFixed(1)} m (${activeConcept.floors.length}F)`
              : 'No concept fits'}
          </div>
        </div>
      </div>
      )}

      {/* Infeasibility Message */}
      {result.infeasibilityReason && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-amber-200">
          <div className="font-semibold">No Supported Concept Fits These Assumptions</div>
          <p className="mt-1 text-[11px] text-amber-200/90">{result.infeasibilityReason}</p>
        </div>
      )}

      {/* Active Concept Floor-by-Floor & Open Space */}
      {activeConcept && (
        <>
          <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-100">{activeConcept.name}</div>
                <div className="text-[11px] text-slate-400">{activeConcept.typology}</div>
              </div>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                Front Setback: {activeConcept.governingFrontSetbackM.toFixed(1)} m
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-1 pr-2">Floor</th>
                    <th className="py-1 pr-2">Use</th>
                    <th className="py-1 pr-2 text-right">Top (m)</th>
                    <th className="py-1 pr-2 text-right">Area (m²)</th>
                    <th className="py-1 text-right">2:1 Plane</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {activeConcept.floors.map((f) => (
                    <tr key={f.label}>
                      <td className="py-1 pr-2 font-medium text-slate-200">{f.label}</td>
                      <td className="py-1 pr-2 text-slate-300">{f.use}</td>
                      <td className="py-1 pr-2 text-right text-slate-300">{f.topElevationM.toFixed(1)}</td>
                      <td className="py-1 pr-2 text-right font-mono text-slate-200">
                        {f.areaSqm.toFixed(1)}
                      </td>
                      <td className="py-1 text-right">
                        {f.fits2to1AtTopElevation === false ? (
                          <span className="text-rose-400">
                            FAIL (&gt;{f.max2to1AllowedAtFrontM?.toFixed(1)}m)
                          </span>
                        ) : !f.fitsSetbackAtFloor ? (
                          <span className="text-rose-400">Setback FAIL</span>
                        ) : f.fits2to1AtTopElevation === true && f.max2to1AllowedAtFrontM !== null ? (
                          <span className="text-emerald-400">
                            ≤ {f.max2to1AllowedAtFrontM.toFixed(1)}m
                          </span>
                        ) : (
                          <span className="text-amber-300">Needs verification</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Open Space & Permeable Planting Geometry */}
          <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
            <div className="mb-2 font-semibold text-slate-200">
              Geometric Open Space &amp; Permeable Planting
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded bg-slate-950/70 p-2">
                <div className="text-slate-400">Qualifying Open Space (ที่ว่าง)</div>
                <div className="mt-0.5 text-sm font-semibold text-slate-100">
                  {activeConcept.openSpace.qualifyingOpenSpaceSqm.toFixed(1)} m²
                </div>
                <div className="text-[10px] text-slate-400">
                  Req ≥ {activeConcept.openSpace.bindingOpenSpaceMinSqm.toFixed(1)} m² (BMA{' '}
                  {activeConcept.openSpace.bmaRequiredOpenSpaceSqm.toFixed(0)} / OSR{' '}
                  {activeConcept.openSpace.osrRequiredOpenSpaceSqm.toFixed(0)})
                </div>
              </div>
              <div className="rounded bg-slate-950/70 p-2">
                <div className="text-slate-400">Explicit Permeable Planting</div>
                <div className="mt-0.5 text-sm font-semibold text-emerald-300">
                  {activeConcept.openSpace.explicitPlantingSqm.toFixed(1)} m²
                </div>
                <div className="text-[10px] text-slate-400">
                  Req ≥ {activeConcept.openSpace.requiredPermeablePlantingSqm.toFixed(1)} m² (50% of provided)
                </div>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-400">
              <span>
                Uncovered Hardscape (Open space only):{' '}
                <strong className="text-slate-200">
                  {activeConcept.openSpace.qualifyingUncoveredHardscapeSqm.toFixed(1)} m²
                </strong>
              </span>
              <span>
                Covered Canopies (Excluded from both):{' '}
                <strong className="text-purple-300">
                  {activeConcept.openSpace.nonQualifyingCoveredSqm.toFixed(1)} m²
                </strong>
              </span>
              <span>
                Slivers &lt;1.0 m (Assumed non-planting):{' '}
                <strong className="text-slate-300">
                  {activeConcept.openSpace.excludedNarrowSliverSqm.toFixed(1)} m²
                </strong>
              </span>
            </div>
          </div>
        </>
      )}

      {/* Checklist */}
      {activeChecks.length > 0 && (
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
          <div className="mb-2 font-semibold text-slate-200">Rule &amp; Verification Checklist</div>
          <div className="flex flex-col gap-2">
            {activeChecks.map((item) => (
              <div
                key={item.id}
                className="rounded border border-slate-800/90 bg-slate-950/70 p-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium text-slate-100">{item.title}</div>
                    <div className="text-[10px] text-slate-400">
                      {item.clause} · {item.category === 'SITE_VERIFICATION' ? 'Site Verification' : 'Modeled Check'}
                      {item.isAssumption ? ' · Engineering Assumption' : ''}
                    </div>
                  </div>
                  <StatusBadge status={item.status} />
                </div>
                <p className="mt-1 text-[11px] text-slate-300">{item.detail}</p>
                {(item.limitText || item.actualText) && (
                  <div className="mt-1 flex flex-wrap gap-3 text-[10px] text-slate-400">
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
      <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3">
        <button
          type="button"
          onClick={() => setShowAssumptions((v) => !v)}
          className="flex w-full items-center justify-between text-left font-semibold text-slate-200"
        >
          <span className="inline-flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5 text-sky-400" /> V1 Scope Limits, Assumptions &amp; Attribution
          </span>
          <span className="text-[11px] text-sky-400">{showAssumptions ? 'Hide' : 'Show'}</span>
        </button>

        {showAssumptions && (
          <div className="mt-2 space-y-2 border-t border-slate-800 pt-2 text-[11px] text-slate-300">
            <div>
              <div className="font-semibold text-slate-200">V1 Scope Exclusions</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-400">
                {result.v1Exclusions.map((ex, i) => (
                  <li key={i}>{ex}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="font-semibold text-slate-200">Envelope &amp; Geometry Assumptions</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-400">
                {activeEnvelope.simplifiedPlaneAssumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
                <li>1.0 m minimum planting-strip width is a modeling assumption, not a statutory rule.</li>
              </ul>
            </div>
            <div className="text-[10px] text-slate-400">
              Spatial Context: &copy; OpenStreetMap contributors (ODbL-1.0, retrieved 2026-12-06, bbox 100.5805–100.5865°E / 13.7262–13.7308°N, 279 buildings / 97 road ways). Basemap tiles require network connectivity.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
