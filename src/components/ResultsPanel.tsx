import { AlertTriangle, CheckCircle2, ChevronRight, ShieldAlert, XCircle } from 'lucide-react';
import type { CheckStatus, ConceptDesign, FeasibilityResult, RuleCheckItem } from '../engine/types';

interface ResultsPanelProps {
  result: FeasibilityResult;
  activeConcept: ConceptDesign | null;
  onSelectConcept: (conceptId: string) => void;
}

const CONCEPT_SHORT_NAMES: Record<string, string> = {
  'condo-7f-courtyard': 'Courtyard condo',
  'condo-4f-pavilion': 'Garden pavilion condo',
  'office-6f-boutique': 'Boutique office',
  'office-4f-courtyard': 'Courtyard office',
};

const SCANNABLE_LABELS: Record<string, string> = {
  'zone-y10-8': 'Zoning boundary (ย.10-8)',
  'far-cap': 'Zoning floor-area cap (FAR 8:1)',
  'v1-scope-cap': 'Modeled scope (< 23 m, < 10,000 m²)',
  'mr33-gate': 'High-rise threshold (MR 33)',
  'clause-50-front': 'Road front setback',
  'clause-55-clear-space': 'Clear space around building',
  'clause-54-openings': 'Side & rear opening setback',
  'clause-49-height-plane': 'Street height limit',
  'bma-clause-52-open-space': 'Plot open space',
  'clause-17-osr': 'Open space ratio (4% OSR)',
  'clause-17-permeable': 'Permeable planting (50%)',
  'clause-53-abutment': 'Road frontage abutment',
  'clause-52-6-front-open-space': 'Front open-space access',
  'clause-52-7-rear-walkway': 'Rear service walkway',
  'site-frontage-row': 'Site frontage & legal road width',
};

function ordinalFloor(idxOneBased: number): string {
  const mod100 = idxOneBased % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${idxOneBased}th`;
  switch (idxOneBased % 10) {
    case 1:
      return `${idxOneBased}st`;
    case 2:
      return `${idxOneBased}nd`;
    case 3:
      return `${idxOneBased}rd`;
    default:
      return `${idxOneBased}th`;
  }
}

function StatusMarker({ status, label }: { status: CheckStatus; label: string }) {
  const styles: Record<CheckStatus, { text: string; dot: string }> = {
    PASS: { text: 'text-emerald-400', dot: 'bg-emerald-400' },
    FAIL: { text: 'text-rose-400', dot: 'bg-rose-400' },
    NEEDS_VERIFICATION: { text: 'text-amber-400', dot: 'bg-amber-400' },
    OUT_OF_V1_SCOPE: { text: 'text-zinc-300', dot: 'bg-zinc-400' },
  };
  const style = styles[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 text-[11px] font-semibold ${style.text}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {status === 'PASS' && <CheckCircle2 className="h-3 w-3" />}
      {status === 'FAIL' && <XCircle className="h-3 w-3" />}
      {status === 'NEEDS_VERIFICATION' && <AlertTriangle className="h-3 w-3" />}
      {status === 'OUT_OF_V1_SCOPE' && <ShieldAlert className="h-3 w-3" />}
      {label}
    </span>
  );
}

function formatScannableMetrics(item: RuleCheckItem, concept: ConceptDesign | null): string {
  if (item.id === 'clause-49-height-plane' && concept) {
    const worstFailIdx = concept.floors.findIndex((f) => f.fits2to1AtTopElevation === false);
    if (worstFailIdx !== -1) {
      const f = concept.floors[worstFailIdx];
      return `${f.topElevationM.toFixed(1)} m vs ${f.max2to1AllowedAtFrontM?.toFixed(1) ?? '?'} m · Fails`;
    }
    const fTop = concept.floors[concept.floors.length - 1];
    if (fTop && fTop.max2to1AllowedAtFrontM !== null) {
      return `${fTop.topElevationM.toFixed(1)} m vs ${fTop.max2to1AllowedAtFrontM.toFixed(1)} m · Passes`;
    }
  }
  const verb =
    item.status === 'PASS'
      ? 'Passes'
      : item.status === 'FAIL'
        ? 'Fails'
        : item.status === 'NEEDS_VERIFICATION'
          ? 'Needs verification'
          : 'Out of scope';

  if (item.actualText && item.limitText && item.id !== 'zone-y10-8' && item.id !== 'far-cap') {
    return `${item.actualText} vs ${item.limitText} · ${verb}`;
  }
  return verb;
}

function getTopHeadline(result: FeasibilityResult, activeConcept: ConceptDesign | null): {
  tone: 'neutral' | 'warn' | 'fail';
  text: string;
} | null {
  if (!result.isValidPolygon) return null;
  if (result.overallVerdict === 'OUT_OF_V1_SCOPE') {
    return {
      tone: 'neutral',
      text: 'Outside the supported zone. Choose a plot in ย.10-8.',
    };
  }
  if (!result.roadAssessment.roadSetupResolved) {
    if (result.roadAssessment.roadWidthM === null) {
      return {
        tone: 'warn',
        text: 'Road width is unknown. Enter a width to preview setbacks and height.',
      };
    }
    return {
      tone: 'warn',
      text: result.roadAssessment.reason,
    };
  }
  if (activeConcept) {
    const failFloorIdx = activeConcept.floors.findIndex((f) => f.fits2to1AtTopElevation === false);
    if (failFloorIdx !== -1) {
      const failFloor = activeConcept.floors[failFloorIdx];
      return {
        tone: 'fail',
        text: `The ${ordinalFloor(failFloorIdx + 1)} floor is ${failFloor.topElevationM.toFixed(1)} m and the modeled limit is ${failFloor.max2to1AllowedAtFrontM?.toFixed(1) ?? '?'} m.`,
      };
    }
    const firstFail = activeConcept.checks.find((c) => c.status === 'FAIL');
    if (firstFail) {
      return {
        tone: 'fail',
        text: `${SCANNABLE_LABELS[firstFail.id] ?? firstFail.title} fails: ${firstFail.detail}`,
      };
    }
  }
  if (result.zoneCheck.status === 'BORDERLINE') {
    return {
      tone: 'warn',
      text: `Plot is within ${result.zoneCheck.minDistToBoundaryM.toFixed(1)} m of the approximate ย.10-8 boundary. Verify the official zoning map.`,
    };
  }
  if (result.zoneCheck.status === 'CROSS_BOUNDARY') {
    return {
      tone: 'warn',
      text: `Plot crosses the ย.10-8 boundary (${result.zoneCheck.outsideAreaSqm.toFixed(1)} m² outside). Split-zone sites need BMA verification.`,
    };
  }
  return null;
}

export function ResultsPanel({ result, activeConcept, onSelectConcept }: ResultsPanelProps) {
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

  const headline = getTopHeadline(result, activeConcept);
  const modeledLabel =
    activeModeledStatus === 'PASS'
      ? 'Passes modeled checks'
      : activeModeledStatus === 'FAIL'
        ? 'Fails modeled checks'
        : activeModeledStatus === 'OUT_OF_V1_SCOPE'
          ? 'Outside supported zone'
          : 'Modeled checks need verification';
  const siteLabel =
    activeOverallVerdict === 'OUT_OF_V1_SCOPE'
      ? 'Out of scope'
      : activeOverallVerdict === 'FAIL'
        ? 'Fails modeled checks'
        : 'Site still needs verification';

  return (
    <div className="@container flex flex-col gap-3 text-xs">
      {/* Validation Error */}
      {!result.isValidPolygon && (
        <div className="rounded-md border border-[#2b2b30] border-l-2 border-l-rose-400 bg-[#161619] p-3 text-zinc-200">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-zinc-100">Invalid plot outline</span>
            <StatusMarker status="FAIL" label="Invalid geometry" />
          </div>
          <p className="mt-1 text-zinc-300">{result.validationError}</p>
        </div>
      )}

      {/* 1. Top Status & Plain-English Summary */}
      <div className="rounded-md border border-[#2b2b30] bg-[#161619] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusMarker status={activeModeledStatus} label={modeledLabel} />
          {!isOutOfScope && activeOverallVerdict !== 'FAIL' && (
            <StatusMarker status={activeOverallVerdict} label={siteLabel} />
          )}
        </div>

        {headline && (
          <p
            data-testid="results-headline"
            className={`mt-2 text-xs font-medium leading-snug ${
              headline.tone === 'fail'
                ? 'text-rose-300'
                : headline.tone === 'warn'
                  ? 'text-amber-300'
                  : 'text-zinc-200'
            }`}
          >
            {headline.text}
          </p>
        )}

        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-[#26262b] pt-2 text-[11px] text-zinc-400">
          <span>
            Plot <strong className="tabular-nums text-zinc-200">{result.plotAreaSqm.toFixed(1)} m²</strong>
          </span>
          <span>
            Zone{' '}
            <strong
              className={
                result.zoneCheck.status === 'INSIDE'
                  ? 'text-emerald-400'
                  : result.zoneCheck.status === 'BORDERLINE' || result.zoneCheck.status === 'CROSS_BOUNDARY'
                    ? 'text-amber-400'
                    : 'text-zinc-300'
              }
            >
              {result.zoneCheck.status === 'INSIDE'
                ? 'Inside approx. ย.10-8'
                : result.zoneCheck.status === 'BORDERLINE'
                  ? 'Borderline ย.10-8'
                  : result.zoneCheck.status === 'CROSS_BOUNDARY'
                    ? 'Crosses ย.10-8'
                    : 'Outside ย.10-8'}
            </strong>
          </span>
        </div>
      </div>

      {/* 2. Lead with Concept Floor Area; keep FAR and Envelope secondary */}
      {!isOutOfScope && result.isValidPolygon && (
        <div className="rounded-md border border-[#2b2b30] bg-[#161619] p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#26262b] pb-2.5">
            <div>
              <div className="text-[11px] font-medium text-zinc-400">Concept floor area</div>
              <div className="mt-0.5 text-2xl font-bold tracking-tight tabular-nums text-zinc-50">
                {activeConcept
                  ? `${activeConcept.totalGfaSqm.toLocaleString(undefined, {
                      maximumFractionDigits: 0,
                    })} m²`
                  : '0 m²'}
              </div>
            </div>
            <div className="text-right text-[11px] tabular-nums text-zinc-400">
              {activeConcept ? (
                <>
                  <div className="font-semibold text-zinc-200">
                    FAR {activeConcept.achievedFar.toFixed(2)}:1
                  </div>
                  <div>
                    {activeConcept.floors.length} floors · {activeConcept.totalHeightM.toFixed(1)} m
                  </div>
                </>
              ) : (
                <div>No concept fits</div>
              )}
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2 @[340px]:grid-cols-2">
            <div className="rounded border border-[#26262b] bg-[#121214] px-2.5 py-2">
              <div className="text-[10px] text-zinc-400">Zoning floor-area cap (FAR)</div>
              <div className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-200">
                {result.theoreticalFarCapSqm !== null
                  ? `${result.theoreticalFarCapSqm.toLocaleString(undefined, { maximumFractionDigits: 0 })} m²`
                  : '—'}
              </div>
              <div className="mt-0.5 text-[10px] text-zinc-500">8:1 zone ceiling</div>
            </div>

            <div className="rounded border border-[#26262b] bg-[#121214] px-2.5 py-2">
              <div className="text-[10px] text-zinc-400">Estimated floor area within envelope</div>
              <div className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-200">
                {!activeEnvelope.roadSetupResolved || activeEnvelope.scenarioRoadWidthM === null
                  ? 'Unresolved'
                  : `${activeEnvelope.maxEnvelopeSliceAreaSqm.toLocaleString(undefined, {
                      maximumFractionDigits: 0,
                    })} m²`}
              </div>
              <div className="mt-0.5 text-[10px] text-zinc-500">
                {!activeEnvelope.roadSetupResolved || activeEnvelope.scenarioRoadWidthM === null
                  ? 'Requires facing road & width'
                  : 'Reference estimate, not a guaranteed maximum'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Concept Selector Cards (short titles + single-line numbers) */}
      {!isOutOfScope && result.concepts.length > 0 && (
        <div className="grid grid-cols-1 gap-2 @[390px]:grid-cols-2">
          {result.concepts.map((concept) => {
            const isSelected = activeConcept?.id === concept.id;
            const shortName = CONCEPT_SHORT_NAMES[concept.id] ?? concept.name;
            const badgeText =
              concept.modeledChecksStatus === 'PASS'
                ? 'Passes modeled'
                : concept.modeledChecksStatus === 'FAIL'
                  ? 'Fails modeled'
                  : 'Needs check';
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
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-semibold text-zinc-100">{shortName}</span>
                  <StatusMarker status={concept.modeledChecksStatus} label={badgeText} />
                </div>
                <div className="mt-1 text-[11px] tabular-nums text-zinc-300">
                  {concept.floors.length} floors · {concept.totalHeightM.toFixed(1)} m ·{' '}
                  <strong>{concept.totalGfaSqm.toLocaleString(undefined, { maximumFractionDigits: 0 })} m²</strong>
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
            <span className="font-semibold text-zinc-100">No supported concept fits these assumptions</span>
            <StatusMarker status="FAIL" label="Infeasible" />
          </div>
          <p className="mt-1 text-[11px] text-zinc-400">{result.infeasibilityReason}</p>
        </div>
      )}

      {/* 4. Scannable Rule Checklist (above floor table so passes/fails/checks show without scrolling) */}
      {!isOutOfScope && activeChecks.length > 0 && (
        <div className="rounded-md border border-[#2b2b30] bg-[#161619] p-3">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Checklist
          </div>
          <div className="flex flex-col divide-y divide-[#232328] border-t border-[#26262b]">
            {activeChecks.map((item) => {
              const shortTitle = SCANNABLE_LABELS[item.id] ?? item.title;
              const summaryLine = formatScannableMetrics(item, activeConcept);
              const shortStatusLabel =
                item.status === 'PASS'
                  ? 'Passes'
                  : item.status === 'FAIL'
                    ? 'Fails'
                    : item.status === 'NEEDS_VERIFICATION'
                      ? 'Needs verification'
                      : 'Out of scope';
              return (
                <div key={item.id} className="py-1.5 first:pt-2 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium text-zinc-200">{shortTitle}</span>
                    <StatusMarker status={item.status} label={shortStatusLabel} />
                  </div>
                  <div className="mt-0.5 text-[11px] tabular-nums text-zinc-400">{summaryLine}</div>
                  {item.status !== 'PASS' && (
                    <p className="mt-0.5 text-[11px] text-zinc-300">{item.detail}</p>
                  )}
                </div>
              );
            })}
          </div>

          {/* GOV.UK-style disclosure for rule clauses & technical formulas */}
          <details className="group mt-2.5 border-t border-[#26262b] pt-2">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-medium text-zinc-300 hover:text-zinc-100">
              <ChevronRight className="h-3.5 w-3.5 text-zinc-400 transition group-open:rotate-90" />
              Rule details
            </summary>
            <div className="mt-2 space-y-2 pl-5 text-[11px] text-zinc-400">
              {activeChecks.map((item) => (
                <div key={item.id}>
                  <div className="font-medium text-zinc-300">
                    {SCANNABLE_LABELS[item.id] ?? item.title} · <span className="text-zinc-400">{item.clause}</span>
                  </div>
                  <div className="text-[10px] text-zinc-400">{item.detail}</div>
                </div>
              ))}
            </div>
          </details>
        </div>
      )}

      {/* 5. Floor-by-Floor Table & Open Space Geometry */}
      {activeConcept && (
        <>
          <div className="rounded-md border border-[#2b2b30] bg-[#161619] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-semibold text-zinc-100">
                {CONCEPT_SHORT_NAMES[activeConcept.id] ?? activeConcept.name} · Floor breakdown
              </span>
              <span className="rounded border border-[#323239] bg-[#121214] px-2 py-0.5 text-[11px] tabular-nums text-zinc-300">
                Front setback: {activeConcept.governingFrontSetbackM.toFixed(1)} m
              </span>
            </div>

            <div className="results-scrollbar overflow-x-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-[#2b2b30] text-[10px] uppercase tracking-wider text-zinc-400">
                  <tr>
                    <th className="py-1 pr-2">Floor</th>
                    <th className="py-1 pr-2">Use</th>
                    <th className="py-1 pr-2 text-right">Top (m)</th>
                    <th className="py-1 pr-2 text-right">Area (m²)</th>
                    <th className="py-1 text-right">Height check</th>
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
                            Fails (&gt;{f.max2to1AllowedAtFrontM?.toFixed(1)}m)
                          </span>
                        ) : !f.fitsSetbackAtFloor ? (
                          <span className="font-medium text-rose-400">Setback fails</span>
                        ) : f.fits2to1AtTopElevation === true && f.max2to1AllowedAtFrontM !== null ? (
                          <span className="text-emerald-400">
                            Passes ≤ {f.max2to1AllowedAtFrontM.toFixed(1)}m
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

          <div className="rounded-md border border-[#2b2b30] bg-[#161619] p-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Open space &amp; planting geometry
            </div>
            <div className="grid grid-cols-1 gap-2 text-[11px] @[340px]:grid-cols-2">
              <div className="rounded border border-[#26262b] bg-[#121214] p-2">
                <div className="text-zinc-400">Qualifying open space</div>
                <div className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-100">
                  {activeConcept.openSpace.qualifyingOpenSpaceSqm.toFixed(1)} m²
                </div>
                <div className="text-[10px] tabular-nums text-zinc-500">
                  Min {activeConcept.openSpace.bindingOpenSpaceMinSqm.toFixed(1)} m² (Plot{' '}
                  {activeConcept.openSpace.bmaRequiredOpenSpaceSqm.toFixed(0)} / OSR{' '}
                  {activeConcept.openSpace.osrRequiredOpenSpaceSqm.toFixed(0)})
                </div>
              </div>
              <div className="rounded border border-[#26262b] bg-[#121214] p-2">
                <div className="text-zinc-400">Permeable planting</div>
                <div className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-100">
                  {activeConcept.openSpace.explicitPlantingSqm.toFixed(1)} m²
                </div>
                <div className="text-[10px] tabular-nums text-zinc-500">
                  Min {activeConcept.openSpace.requiredPermeablePlantingSqm.toFixed(1)} m² (50% of open space)
                </div>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] tabular-nums text-zinc-400">
              <span>
                Hardscape (open space only):{' '}
                <strong className="text-zinc-200">
                  {activeConcept.openSpace.qualifyingUncoveredHardscapeSqm.toFixed(1)} m²
                </strong>
              </span>
              <span>
                Covered canopies (excluded):{' '}
                <strong className="text-zinc-200">
                  {activeConcept.openSpace.nonQualifyingCoveredSqm.toFixed(1)} m²
                </strong>
              </span>
              <span>
                Strips &lt;1.0 m (excluded):{' '}
                <strong className="text-zinc-300">
                  {activeConcept.openSpace.excludedNarrowSliverSqm.toFixed(1)} m²
                </strong>
              </span>
            </div>
          </div>
        </>
      )}

      {/* 6. GOV.UK-style disclosure for Sources, tolerances, counts & assumptions */}
      <details className="group rounded-md border border-[#2b2b30] bg-[#161619] p-3">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 font-semibold text-zinc-200 hover:text-zinc-100">
          <ChevronRight className="h-3.5 w-3.5 text-zinc-400 transition group-open:rotate-90" />
          Sources and assumptions
        </summary>

        <div className="mt-2 space-y-2 border-t border-[#26262b] pt-2 text-[11px] text-zinc-300">
          <div>
            <div className="font-semibold text-zinc-200">Zone boundary &amp; tolerances</div>
            <p className="mt-0.5 text-zinc-400">
              {result.zoneCheck.sourceLabel}. Containment tolerance: ≤ 0.5 m² outside area and ≤ 0.1 m protrusion; plots within 15.0 m of the traced edge are flagged borderline ({result.zoneCheck.minDistToBoundaryM.toFixed(1)} m clear, {result.zoneCheck.outsideAreaSqm.toFixed(2)} m² outside).
            </p>
          </div>
          <div>
            <div className="font-semibold text-zinc-200">Scope limits &amp; excluded checks</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-zinc-400">
              {result.v1Exclusions.map((ex, i) => (
                <li key={i}>{ex}</li>
              ))}
            </ul>
          </div>
          <div>
            <div className="font-semibold text-zinc-200">Envelope &amp; geometry assumptions</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-zinc-400">
              {activeEnvelope.simplifiedPlaneAssumptions.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
              <li>1.0 m minimum planting-strip width is a modeling assumption, not a statutory rule.</li>
            </ul>
          </div>
          <div>
            <div className="font-semibold text-zinc-200">Surrounding buildings &amp; attribution</div>
            <p className="mt-0.5 text-[10px] text-zinc-400">
              &copy; OpenStreetMap contributors (ODbL-1.0, retrieved 2026-12-06, bbox 100.5805–100.5865°E / 13.7262–13.7308°N): 97 road ways and 279 building footprints (0 OSM-tagged height, 11 estimated from OSM levels × 3.2 m, 268 modeled fallback at 9.0 m). Basemap tiles require network access.
            </p>
          </div>
        </div>
      </details>
    </div>
  );
}
