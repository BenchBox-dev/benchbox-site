import { derivedResultsDisclaimer, derivedTpcName } from "@/lib/tpcDisclaimer";

export function DerivedResultsNotice({
  benchmark,
  testId = "derived-results-notice",
}: {
  benchmark: string | null | undefined;
  testId?: string;
}) {
  const name = derivedTpcName(benchmark);
  if (!name) return null;
  return (
    <p class="mb-4 text-xs text-[var(--bb-fg-muted)]" data-testid={testId} role="note">
      {derivedResultsDisclaimer(name)}
    </p>
  );
}
