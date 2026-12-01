import { useEffect, useMemo, useState } from "preact/hooks";
import { Select } from "@/components/Select";
import { MedianRunLinks } from "@/components/MedianRuns";
import { VersionChart } from "@/components/VersionChart";
import { sharedCorpusLabelTexts } from "@/lib/corpusLabels";
import { formatPhaseWithStreams } from "@/lib/displayLabels";
import { primaryMetricLabel } from "@/lib/displayEligibility";
import {
  compareVersions,
  formatMedianScore,
  formatSpread,
  loadIdentityMedians,
  medianSettingLabel,
  SPREAD_DEFINITION,
  type IdentityMedian,
} from "@/lib/identityMedians";
import { formatScaleFactor } from "@/lib/metricFormatters";
import { resultReceiptHref } from "@/lib/resultLinks";
import { useCorpusLabels } from "@/lib/useCorpusLabels";
import { stringSerde, useUrlState } from "@/lib/useUrlState";
import { humanizeBenchmark } from "@/utils";

interface VersionCohort {
  key: string;
  label: string;
  medians: IdentityMedian[];
}

function versionCohorts(medians: readonly IdentityMedian[], platformId: string): VersionCohort[] {
  const byCohort = new Map<string, IdentityMedian[]>();
  for (const median of medians) {
    if (median.platform_id !== platformId) continue;
    byCohort.set(median.cohort_key, [...(byCohort.get(median.cohort_key) ?? []), median]);
  }
  return [...byCohort]
    .filter(([, rows]) => new Set(rows.map((row) => row.comparison_version)).size > 1)
    .map(([key, rows]) => ({
      key,
      label: `${humanizeBenchmark(rows[0]!.benchmark)} · ${formatScaleFactor(rows[0]!.scale_factor)} · ${formatPhaseWithStreams(rows[0]!.phase, rows[0]!.stream_count)}`,
      medians: [...rows].sort(
        (a, b) => a.variant_label.localeCompare(b.variant_label) || compareVersions(a.comparison_version, b.comparison_version),
      ),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function VersionView({ platformId }: { platformId: string }) {
  const corpusLabels = useCorpusLabels();
  const [medians, setMedians] = useState<IdentityMedian[] | null>(null);
  const [selectedKey, setSelectedKey] = useUrlState("version_cohort", "", stringSerde);
  useEffect(() => {
    let cancelled = false;
    loadIdentityMedians().then(
      (rows) => {
        if (!cancelled) setMedians(rows);
      },
      (error: unknown) => {
        console.error("identity medians could not be read from the snapshot", error);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);
  const cohorts = useMemo(() => versionCohorts(medians ?? [], platformId), [medians, platformId]);
  if (cohorts.length === 0) return null;
  const cohort = cohorts.find((entry) => entry.key === selectedKey) ?? cohorts[0]!;
  const metric = cohort.medians[0]!.primary_metric;
  const platform = cohort.medians[0]!.platform;
  const labels = sharedCorpusLabelTexts(
    corpusLabels.labels,
    cohort.medians.flatMap((median) => median.runs.map((run) => run.result_id)),
  );

  return (
    <section id="platform-section-versions" class="mt-8 scroll-mt-24" aria-labelledby="platform-heading-versions" data-testid="version-view">
      <h2 id="platform-heading-versions" class="mb-1 text-lg font-semibold text-[var(--bb-data-fg-primary)]">
        Versions
      </h2>
      <p class="mb-3 text-sm text-[var(--bb-data-fg-muted)]">
        Every version of {platform} in a ranking that has more than one. Each row is the median of one engine setting at
        one version; the leaderboard uses the newest released version.
      </p>
      <Select
        ariaLabel="Ranking with several versions"
        data-testid="version-cohort-select"
        options={cohorts.map((entry) => ({ value: entry.key, label: entry.label }))}
        value={cohort.key}
        onChange={setSelectedKey}
        class="mb-3"
      />
      <VersionChart
        title={`${platform} by version`}
        subtitle={cohort.label}
        labels={labels}
        metric={metric}
        medians={cohort.medians}
      />
      <div class="mt-3 overflow-x-auto rounded-lg border border-[var(--bb-data-border)] bg-[var(--bb-surface-data)]">
        <table class="min-w-full divide-y divide-[var(--bb-data-border)] text-sm" aria-label={`${platform} medians by version for ${cohort.label}`}>
          <thead class="bg-[var(--bb-surface-data-muted)]">
            <tr>
              <th class="table-th text-left">Engine setting</th>
              <th class="table-th text-left">Version</th>
              <th class="table-th text-left">{primaryMetricLabel(metric)} (median)</th>
              <th class="table-th text-left" title={SPREAD_DEFINITION}>Ranked runs</th>
              <th class="table-th text-left">Runs</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--bb-data-border)]">
            {cohort.medians.map((median) => (
              <tr key={[median.variant_id, median.lane, median.tuning_mode, median.comparison_version].join("\u0000")} data-testid="version-row" data-version={median.comparison_version}>
                <td class="table-td font-medium text-[var(--bb-data-fg-primary)]">{medianSettingLabel(median)}</td>
                <td class="table-td font-mono">
                  {median.comparison_version}
                  {!median.version_is_release && <span class="ml-2 font-sans text-xs text-[var(--bb-data-fg-muted)]">pre-release</span>}
                  {median.is_leaderboard_version && (
                    <span class="ml-2 font-sans text-xs text-[var(--bb-tone-success-fg)]">leaderboard version</span>
                  )}
                </td>
                <td class="table-td font-mono">{formatMedianScore(median.median_score, metric)}</td>
                <td class="table-td" title={SPREAD_DEFINITION}>
                  {median.run_count}
                  {median.run_count > 1 && ` · ${formatSpread(median)}`}
                </td>
                <td class="table-td">
                  {median.runs.length === 1 ? (
                    <a href={resultReceiptHref(median.runs[0]!.result_id)} data-testid="version-row-run" class="text-xs no-underline">
                      Receipt →
                    </a>
                  ) : (
                    <MedianRunLinks
                      runs={median.runs}
                      label={`Runs behind the ${medianSettingLabel(median)} ${median.comparison_version} median`}
                      testId="version-row-runs"
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
