import { derivedResultsDisclaimer, derivedTpcName } from "@/lib/tpcDisclaimer";
import { TPC_DI_RESULT_LABEL, isTpcDiBenchmark } from "@/lib/tpcDi";

export function DerivedResultsNotice({
  benchmark,
  testId = "derived-results-notice",
}: {
  benchmark: string | null | undefined;
  testId?: string;
}) {
  const name = derivedTpcName(benchmark);
  const text = name ? derivedResultsDisclaimer(name) : isTpcDiBenchmark(benchmark) ? TPC_DI_RESULT_LABEL : null;
  if (!text) return null;
  return (
    <p class="mb-4 text-xs text-[var(--bb-fg-muted)]" data-testid={testId} role="note">
      {text}
    </p>
  );
}
