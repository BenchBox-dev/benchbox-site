import { corpusLabelTexts, sharedCorpusLabelTexts } from "@/lib/corpusLabels";
import type { CorpusLabelState } from "@/lib/useCorpusLabels";

function LabelItems({ texts, testId, label, resultId, className }: { texts: readonly string[]; testId: string; label: string; resultId?: string; className: string }) {
  return (
    <ul class={`flex flex-wrap gap-1 ${className}`} data-testid={testId} data-result-id={resultId} aria-label={label}>
      {texts.map((text) => (
        <li
          key={text}
          class="inline-flex items-center rounded border border-[var(--bb-data-border)] bg-[var(--bb-surface-data-muted)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--bb-data-fg-muted)]"
          data-testid={`${testId}-item`}
        >
          {text}
        </li>
      ))}
    </ul>
  );
}

export function CorpusLabelList({
  state,
  resultId,
  testId = "corpus-labels",
  class: className = "",
  reportFailure = false,
  cohortResultIds = [],
}: {
  state: CorpusLabelState;
  resultId: string;
  testId?: string;
  class?: string;
  reportFailure?: boolean;
  cohortResultIds?: readonly string[];
}) {
  if (state.status === "failed" && !reportFailure) return null;
  if (state.status === "failed") {
    return (
      <p class={`text-xs text-[var(--bb-tone-warning-fg)] ${className}`} role="note" data-testid={`${testId}-failed`}>
        The corpus labels of this snapshot could not be read.
      </p>
    );
  }
  const shared = state.status === "ready" ? sharedCorpusLabelTexts(state.labels, cohortResultIds) : [];
  const texts = corpusLabelTexts(state.labels.get(resultId)).filter((text) => !shared.includes(text));
  if (texts.length === 0) return null;
  return <LabelItems texts={texts} testId={testId} label="Corpus labels" resultId={resultId} className={className} />;
}

export function CommonCorpusLabelList({
  state,
  resultIds,
  testId,
  class: className = "",
  cohortResultIds = [],
}: {
  state: CorpusLabelState;
  resultIds: readonly string[];
  testId: string;
  class?: string;
  cohortResultIds?: readonly string[];
}) {
  if (state.status !== "ready") return null;
  const cohortShared = sharedCorpusLabelTexts(state.labels, cohortResultIds);
  const shared = sharedCorpusLabelTexts(state.labels, resultIds).filter((text) => !cohortShared.includes(text));
  if (shared.length === 0) return null;
  return <LabelItems texts={shared} testId={testId} label="Labels every run here carries" className={className} />;
}

export function SharedCorpusLabelList({
  state,
  resultIds,
  testId,
  heading = "Every result here",
  class: className = "",
}: {
  state: CorpusLabelState;
  resultIds: readonly string[];
  testId: string;
  heading?: string;
  class?: string;
}) {
  if (state.status !== "ready" || resultIds.length === 0) return null;
  const shared = sharedCorpusLabelTexts(state.labels, resultIds);
  if (shared.length === 0) return null;
  return (
    <div class={`flex flex-wrap items-center gap-2 text-xs text-[var(--bb-fg-muted)] ${className}`} role="note" data-testid={`${testId}-note`}>
      <span>{heading}:</span>
      <LabelItems texts={shared} testId={testId} label="Labels every result here carries" className="" />
    </div>
  );
}
