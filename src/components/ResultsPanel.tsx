import { AlertTriangle, ChevronRight, ShieldAlert, XCircle } from 'lucide-react';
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

const COMPACT_CHECK_LABELS: Record<string, string> = {
  'zone-y10-8': 'Zoning boundary',
  'far-cap': 'Zoning floor-area cap',
  'v1-scope-cap': 'Modeled scope',
  'mr33-gate': 'High-rise threshold',
  'clause-50-front': 'Road front setback',
  'clause-55-clear-space': 'Building clear space',
  'clause-54-openings': 'Side & rear openings',
  'clause-49-height-plane': 'Street height',
  'bma-clause-52-open-space': 'Plot open space',
  'clause-17-osr': 'OSR (4% floor area)',
  'clause-17-permeable': 'Permeable planting',
  'clause-53-abutment': 'Road abutment',
  'clause-52-6-front-open-space': 'Front open-space access',
  'clause-52-7-rear-walkway': 'Rear service walkway',
  'site-frontage-row': 'Site frontage & road width',
};

function statusTextWord(status: CheckStatus): string {
  switch (status) {
    case 'PASS':
      return 'Pass';
    case 'FAIL':
      return 'Fail';
    case 'NEEDS_VERIFICATION':
      return 'Verify';
    case 'OUT_OF_V1_SCOPE':
      return 'Out of scope';
  }
}

/**
 * Exception-only status indicator: neutral text for routine passes, restrained red for
 * failures, restrained amber for verification, at most one icon per exception, never dot+icon.
 */
function StatusLabel({ status, label }: { status: CheckStatus; label: string }) {
  if (status === 'PASS') {
    return <span className="shrink-0 text-[11px] font-medium text-zinc-200">{label}</span>;
  }
  if (status === 'FAIL') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-rose-400">
        <XCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
        {label}
      </span>
    );
  }
  if (status === 'NEEDS_VERIFICATION') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-amber-400">
        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-zinc-300">
      <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}

function getConceptException(
  concept: ConceptDesign,
  isCrossBoundary: boolean,
  isUnknownRoad: boolean
): { status: CheckStatus; label: string } | null {
  if (isCrossBoundary) {
    return { status: 'NEEDS_VERIFICATION', label: 'Illustrative only' };
  }
  const failFloorIdx = concept.floors.findIndex((f) => f.fits2to1AtTopElevation === false);
  if (failFloorIdx !== -1) {
    const f = concept.floors[failFloorIdx];
    return {
      status: 'FAIL',
      label: `F${failFloorIdx + 1} exceeds ${f.max2to1AllowedAtFrontM?.toFixed(1) ?? '?'} m limit`,
    };
  }
  const firstFail = concept.checks.find((c) => c.status === 'FAIL');
  if (firstFail) {
    const short = COMPACT_CHECK_LABELS[firstFail.id] ?? firstFail.title;
    return { status: 'FAIL', label: `Fails ${short.toLowerCase()}` };
  }
  if (isUnknownRoad) {
    return { status: 'NEEDS_VERIFICATION', label: 'Provisional · road unknown' };
  }
  const modeledVerif = concept.checks.find(
    (c) => c.category === 'MODELED' && c.status === 'NEEDS_VERIFICATION'
  );
  if (modeledVerif) {
    return { status: 'NEEDS_VERIFICATION', label: 'Needs road verification' };
  }
  return null;
}

function formatCompactComparison(item: RuleCheckItem, concept: ConceptDesign | null): string {
  const word = statusTextWord(item.status);

  if (item.id === 'clause-49-height-plane' && concept) {
    const failFloor = concept.floors.find((f) => f.fits2to1AtTopElevation === false);
    if (failFloor && failFloor.max2to1AllowedAtFrontM !== null) {
      return `${failFloor.topElevationM.toFixed(1)} m / ${failFloor.max2to1AllowedAtFrontM.toFixed(1)} m limit · ${word}`;
    }
    const topFloor = concept.floors[concept.floors.length - 1];
    if (topFloor && topFloor.max2to1AllowedAtFrontM !== null) {
      return `${topFloor.topElevationM.toFixed(1)} m / ${topFloor.max2to1AllowedAtFrontM.toFixed(1)} m limit · ${word}`;
    }
    return `Road setup unresolved · ${word}`;
  }

  if (item.id === 'site-frontage-row') {
    return `Demo assumption · ${word}`;
  }

  if (item.actualText && item.limitText) {
    return `${item.actualText} / ${item.limitText} · ${word}`;
  }
  return word;
}

function getDecisionHeadline(
  result: FeasibilityResult,
  activeConcept: ConceptDesign | null
): { status: CheckStatus; text: string } | null {
  if (!result.isValidPolygon) return null;
  if (result.overallVerdict === 'OUT_OF_V1_SCOPE') {
    return {
      status: 'OUT_OF_V1_SCOPE',
      text: 'Outside the supported zone. Choose a plot in ย.10-8.',
    };
  }
  if (result.zoneCheck.status === 'CROSS_BOUNDARY') {
    return {
      status: 'NEEDS_VERIFICATION',
      text: 'Plot crosses the supported zone. Verify the boundary before estimating capacity.',
    };
  }
  if (!result.roadAssessment.roadSetupResolved && result.roadAssessment.roadWidthM === null) {
    return {
      status: 'NEEDS_VERIFICATION',
      text: 'Road width is unknown. Enter a width to preview setbacks and height.',
    };
  }
  if (activeConcept) {
    const failIdx = activeConcept.floors.findIndex((f) => f.fits2to1AtTopElevation === false);
    if (failIdx !== -1) {
      const f = activeConcept.floors[failIdx];
      return {
        status: 'FAIL',
        text: `Floor ${failIdx + 1} exceeds the height limit: ${f.topElevationM.toFixed(1)} m vs ${f.max2to1AllowedAtFrontM?.toFixed(1) ?? '?'} m.`,
      };
    }
    const firstFail = activeConcept.checks.find((c) => c.status === 'FAIL');
    if (firstFail) {
      return {
        status: 'FAIL',
        text: `${COMPACT_CHECK_LABELS[firstFail.id] ?? firstFail.title} fails (${firstFail.actualText ?? 'see checklist'}).`,
      };
    }
  }
  if (!result.roadAssessment.roadSetupResolved) {
    return {
      status: 'NEEDS_VERIFICATION',
      text: result.roadAssessment.reason,
    };
  }
  if (result.zoneCheck.status === 'BORDERLINE') {
    return {
      status: 'NEEDS_VERIFICATION',
      text: `Plot is within ${result.zoneCheck.minDistToBoundaryM.toFixed(1)} m of the approximate ย.10-8 boundary. Verify the official zoning map.`,
    };
  }
  return null;
}

export function ResultsPanel({ result, activeConcept, onSelectConcept }: ResultsPanelProps) {
  const activeEnvelope =
    activeConcept && activeConcept.totalHeightM <= 15.0 ? result.shortEnvelope : result.envelope;

  const isOutOfScope = result.overallVerdict === 'OUT_OF_V1_SCOPE';
  const isCrossBoundary = result.zoneCheck.status === 'CROSS_BOUNDARY';
  const isUnknownRoad =
    !result.roadAssessment.roadSetupResolved && result.roadAssessment.roadWidthM === null;

  const activeModeledStatus = isOutOfScope
    ? 'OUT_OF_V1_SCOPE'
    : activeConcept?.modeledChecksStatus ?? result.modeledChecksStatus;
  const activeOverallVerdict = isOutOfScope
    ? 'OUT_OF_V1_SCOPE'
    : activeConcept?.overallVerdict ?? result.overallVerdict;
  const activeChecks = activeConcept?.checks ?? result.ruleSummary;

  const modeledDecisionText =
    activeModeledStatus === 'PASS'
      ? 'Fits this scenario'
      : activeModeledStatus === 'FAIL'
        ? 'Does not fit this scenario'
        : activeModeledStatus === 'OUT_OF_V1_SCOPE'
          ? 'Outside supported zone'
          : 'Scenario needs verification';

  const headline = getDecisionHeadline(result, activeConcept);

  // Split checklist into exceptions (Fail / Verify first) and routine passes
  const exceptionChecks = activeChecks.filter((c) => c.status !== 'PASS');
  const passedChecks = activeChecks.filter((c) => c.status === 'PASS');

  return (
    <div className="@container flex flex-col gap-3 text-xs">
      {/* Invalid Polygon */}
      {!result.isValidPolygon && (
        <div className="rounded-md border border-[#2b2b30] border-l-2 border-l-rose-400 bg-[#161619] p-3 text-zinc-200">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-zinc-100">Invalid plot outline</span>
            <StatusLabel status="FAIL" label="Invalid geometry" />
          </div>
          <p className="mt-1 text-zinc-300">{result.validationError}</p>
        </div>
      )}

      {/* 1. Decision First: Modeled Summary + Distinct Site Verification Warning */}
      <div className="rounded-md border border-[#2b2b30] bg-[#161619] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusLabel status={activeModeledStatus} label={modeledDecisionText} />
          {!isOutOfScope && activeOverallVerdict !== 'PASS' && (
            <StatusLabel status="NEEDS_VERIFICATION" label="Site verification required" />
          )}
          {isOutOfScope && <StatusLabel status="OUT_OF_V1_SCOPE" label="Out of scope" />}
        </div>

        {headline && (
          <p
            data-testid="results-headline"
            className={`mt-2 text-xs font-medium leading-snug ${
              headline.status === 'FAIL'
                ? 'text-rose-300'
                : headline.status === 'NEEDS_VERIFICATION'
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
                result.zoneCheck.status === 'BORDERLINE' || result.zoneCheck.status === 'CROSS_BOUNDARY'
                  ? 'text-amber-400'
                  : 'text-zinc-200'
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

      {/* 2. Yield / Capacity Block (Suppressed for out-of-zone and cross-boundary plots!) */}
      {!isOutOfScope && !isCrossBoundary && result.isValidPolygon && result.concepts.length > 0 && (
        <div className="rounded-md border border-[#2b2b30] bg-[#161619] p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#26262b] pb-2.5">
            <div>
              <div className="text-[11px] font-medium text-zinc-400">
                {isUnknownRoad ? 'Concept floor area (provisional)' : 'Concept floor area'}
              </div>
              <div className="mt-0.5 text-2xl font-bold tracking-tight tabular-nums text-zinc-50">
                {activeConcept
                  ? `${activeConcept.totalGfaSqm.toLocaleString(undefined, {
                      maximumFractionDigits: 0,
                    })} m²`
                  : '0 m²'}
              </div>
              {isUnknownRoad && (
                <div className="mt-0.5 text-[10px] text-amber-400">
                  Provisional — setbacks and 2:1 height limit are unverified without road width
                </div>
              )}
            </div>
            <div className="text-right text-[11px] tabular-nums text-zinc-400">
              {activeConcept && (
                <>
                  <div className="font-semibold text-zinc-200">
                    FAR {activeConcept.achievedFar.toFixed(2)}:1
                  </div>
                  <div>
                    {activeConcept.floors.length} floors · {activeConcept.totalHeightM.toFixed(1)} m
                  </div>
                </>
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
                  ? 'Unavailable'
                  : `${activeEnvelope.maxEnvelopeSliceAreaSqm.toLocaleString(undefined, {
                      maximumFractionDigits: 0,
                    })} m²`}
              </div>
              <div className="mt-0.5 text-[10px] text-zinc-500">
                {!activeEnvelope.roadSetupResolved || activeEnvelope.scenarioRoadWidthM === null
                  ? isUnknownRoad
                    ? 'Road width unknown'
                    : 'Requires resolved facing road'
                  : 'Reference estimate, not a guaranteed maximum'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Concept Comparison Cards (Exception-only markers; selection via border/background) */}
      {!isOutOfScope && result.concepts.length > 0 && (
        <div className="grid grid-cols-1 gap-2 @[390px]:grid-cols-2">
          {result.concepts.map((concept) => {
            const isSelected = activeConcept?.id === concept.id;
            const shortName = CONCEPT_SHORT_NAMES[concept.id] ?? concept.name;
            const exception = getConceptException(concept, isCrossBoundary, isUnknownRoad);
            return (
              <button
                key={concept.id}
                type="button"
                onClick={() => onSelectConcept(concept.id)}
                aria-pressed={isSelected}
                className={`rounded-md border p-2.5 text-left transition ${
                  isSelected
                    ? 'border-zinc-200 border-l-2 border-l-zinc-100 bg-[#24242a]'
                    : 'border-[#28282e] bg-[#141416] hover:border-zinc-600'
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <span className="font-semibold text-zinc-100">{shortName}</span>
                  {exception && <StatusLabel status={exception.status} label={exception.label} />}
                </div>
                <div className="mt-1 text-[11px] tabular-nums text-zinc-300">
                  {concept.floors.length} floors · {concept.totalHeightM.toFixed(1)} m ·{' '}
                  <strong>{concept.totalGfaSqm.toLocaleString(undefined, { maximumFractionDigits: 0 })} m²</strong>
                  {isCrossBoundary && (
                    <span className="text-zinc-400"> (illustrative)</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Narrow / Template-Fit Fallback (Separate from any road verification issue) */}
      {result.infeasibilityReason && (
        <div className="rounded-md border border-[#2b2b30] border-l-2 border-l-amber-400 bg-[#161619] p-3 text-zinc-200">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-zinc-100">No template fits this plot</span>
            <StatusLabel status="NEEDS_VERIFICATION" label="Template limit" />
          </div>
          <p className="mt-1 text-[11px] text-zinc-300">{result.infeasibilityReason}</p>
          {!result.roadAssessment.roadSetupResolved && (
            <p className="mt-1.5 border-t border-[#26262b] pt-1.5 text-[11px] text-amber-300">
              Separate road verification issue: {result.roadAssessment.reason}
            </p>
          )}
        </div>
      )}

      {/* 4. Compact Exception-First Checklist */}
      {!isOutOfScope && activeChecks.length > 0 && (
        <div className="rounded-md border border-[#2b2b30] bg-[#161619] p-3">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            {exceptionChecks.length > 0 ? 'Exceptions & checks' : 'Checks'}
          </div>

          {exceptionChecks.length > 0 && (
            <div className="flex flex-col divide-y divide-[#232328] border-t border-[#26262b]">
              {exceptionChecks.map((item) => {
                const label = COMPACT_CHECK_LABELS[item.id] ?? item.title;
                const rowText = formatCompactComparison(item, activeConcept);
                return (
                  <div key={item.id} className="py-1.5 first:pt-2 last:pb-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium text-zinc-100">{label}</span>
                      <StatusLabel status={item.status} label={statusTextWord(item.status)} />
                    </div>
                    <div className="mt-0.5 text-[11px] tabular-nums text-zinc-300">{rowText}</div>
                  </div>
                );
              })}
            </div>
          )}

          {passedChecks.length > 0 && (
            <details className={`group ${exceptionChecks.length > 0 ? 'mt-1.5 border-t border-[#26262b] pt-2' : ''}`}>
              <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-medium text-zinc-300 hover:text-zinc-100">
                <ChevronRight className="h-3.5 w-3.5 text-zinc-400 transition group-open:rotate-90" />
                Passed checks ({passedChecks.length})
              </summary>
              <div className="mt-1.5 flex flex-col divide-y divide-[#232328] pl-5">
                {passedChecks.map((item) => (
                  <div key={item.id} className="py-1 text-[11px] tabular-nums text-zinc-300">
                    <span className="font-medium text-zinc-200">
                      {COMPACT_CHECK_LABELS[item.id] ?? item.title}
                    </span>{' '}
                    · <span className="text-zinc-400">{formatCompactComparison(item, activeConcept)}</span>
                  </div>
                ))}
              </div>
            </details>
          )}

          <details className="group mt-2 border-t border-[#26262b] pt-2">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-medium text-zinc-400 hover:text-zinc-200">
              <ChevronRight className="h-3.5 w-3.5 text-zinc-400 transition group-open:rotate-90" />
              Rule details
            </summary>
            <div className="mt-2 space-y-2 pl-5 text-[11px] text-zinc-400">
              <p className="rounded border border-[#26262b] bg-[#121214] p-2 text-[10px] leading-relaxed text-zinc-300">
                Facing-road matching checks whether the selected OpenStreetMap road centerline runs along the outward side of the highlighted plot edge within 28 m. 28 m is the app&apos;s screening threshold, not a legal setback, and a map match does not verify legal frontage or road width.
              </p>
              {activeChecks.map((item) => (
                <div key={item.id}>
                  <div className="font-medium text-zinc-300">
                    {COMPACT_CHECK_LABELS[item.id] ?? item.title} · <span>{item.clause}</span>
                  </div>
                  <div className="text-[10px] text-zinc-400">{item.detail}</div>
                </div>
              ))}
            </div>
          </details>
        </div>
      )}

      {/* 5. Floor Breakdown (Immediately after exception summary!) */}
      {activeConcept && !isOutOfScope && (
        <div className="rounded-md border border-[#2b2b30] bg-[#161619] p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="font-semibold text-zinc-100">
              {CONCEPT_SHORT_NAMES[activeConcept.id] ?? activeConcept.name} · Floor breakdown
              {isCrossBoundary ? ' (illustrative only)' : isUnknownRoad ? ' (provisional)' : ''}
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
                  <th className="py-1 text-right">Height limit</th>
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
                        <span className="font-semibold text-rose-400">
                          Fail (&gt;{f.max2to1AllowedAtFrontM?.toFixed(1)}m)
                        </span>
                      ) : !f.fitsSetbackAtFloor ? (
                        <span className="font-semibold text-rose-400">Setback fail</span>
                      ) : f.fits2to1AtTopElevation === true && f.max2to1AllowedAtFrontM !== null ? (
                        <span className="text-zinc-400">
                          ≤ {f.max2to1AllowedAtFrontM.toFixed(1)} m
                        </span>
                      ) : (
                        <span className="text-amber-400">Verify</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. Open Space & Planting Geometry (Suppressed on cross-boundary or out-of-zone) */}
      {activeConcept && !isOutOfScope && !isCrossBoundary && (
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
      )}

      {/* 7. GOV.UK-style disclosure for Sources, tolerances, counts & assumptions */}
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
