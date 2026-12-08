import { formatTimingExclusion, NATIVE_LAYOUT_MINIMUM_EXCLUSION } from "@/lib/displayEligibility";
import { formatSpread, SPREAD_DEFINITION } from "@/lib/identityMedians";
import { publicResultIdToken, resultReceiptHref } from "@/lib/resultLinks";
import type { MedianRun, MetaMedian } from "@/types";

export function MedianSummary({ median, testId, class: className = "" }: { median: MetaMedian; testId: string; class?: string }) {
  const runs = median.ranking_exclusion_reason === NATIVE_LAYOUT_MINIMUM_EXCLUSION ? "run" : "ranked run";
  return (
    <span class={className} data-testid={testId} title={SPREAD_DEFINITION}>
      {median.run_count < 2
        ? `${median.run_count} ${runs}${median.run_count === 1 ? "" : "s"}`
        : `median of ${median.run_count} ${runs}s · ${formatSpread(median)}`}
    </span>
  );
}

export function MedianRunLinks({
  runs,
  label,
  testId,
  class: className = "",
}: {
  runs: readonly MedianRun[];
  label: string;
  testId: string;
  class?: string;
}) {
  if (runs.length === 0) return null;
  return (
    <details data-testid={testId} class={`text-left font-sans ${className}`} onClick={(event) => event.stopPropagation()}>
      <summary class="cursor-pointer text-[11px] font-medium text-[var(--bb-accent-hover)]">
        {runs.length === 1 ? "1 run" : `${runs.length} runs`}
      </summary>
      <ul class="mt-1 space-y-0.5 text-[11px]" aria-label={label}>
        {runs.map((run) => (
          <li key={run.result_id} data-testid={`${testId}-run`} data-result-id={run.result_id}>
            <a href={resultReceiptHref(run.result_id)} class="font-mono no-underline">
              {publicResultIdToken(run.result_id)} · {run.run_date}
            </a>
            {!run.ranked && (
              <span class="ml-1 text-[var(--bb-data-fg-muted)]">
                not ranked: {formatTimingExclusion(run.ranking_exclusion_reason, "not ranked")}
              </span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
