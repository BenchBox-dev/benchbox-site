import type { ChartHistoricalEntry } from "@/lib/chartRegistry";
import type { CorpusLabels } from "@/lib/corpusLabels";
import { primaryMetricValue, type PrimaryMetric } from "@/lib/displayEligibility";
import { formatTuningMode } from "@/lib/displayLabels";
import { median } from "@/lib/measurementBasis";
import { moneyStorageLabel } from "@/lib/moneyArithmetic";

export function historicalSeries(
  entries: readonly ChartHistoricalEntry[],
  metric: PrimaryMetric,
  labels: ReadonlyMap<string, CorpusLabels>,
) {
  const seenIds = new Set<string>();
  const groups = new Map<string, {
    label: string; platformId: string; count: number;
    days: Map<string, { entry: ChartHistoricalEntry; value: number }[]>;
  }>();
  for (const entry of entries) {
    if (seenIds.has(entry.result_id)) continue;
    seenIds.add(entry.result_id);
    const value = primaryMetricValue(entry, metric);
    if (value === null) continue;
    const identity = labels.get(entry.result_id)?.comparisonIdentity;
    const tuningMode = entry.tuning_mode ?? "notuning";
    const key = JSON.stringify([
      identity ?? entry.platform_id, tuningMode, entry.storage_format ?? null,
      entry.money_arithmetic ?? null, entry.money_float_exceptions ?? null,
    ]);
    let group = groups.get(key);
    if (!group) {
      const label = [
        identity ?? entry.platform,
        tuningMode === "notuning" ? null : formatTuningMode(tuningMode),
        entry.storage_format,
        moneyStorageLabel(entry.money_arithmetic),
        entry.money_float_exceptions ? `Floating-point exceptions: ${entry.money_float_exceptions}` : null,
      ].filter(Boolean).join(" · ");
      group = { label, platformId: entry.platform_id, count: 0, days: new Map() };
      groups.set(key, group);
    }
    const runs = group.days.get(entry.run_date) ?? [];
    runs.push({ entry, value });
    group.days.set(entry.run_date, runs);
    group.count++;
  }
  return [...groups].filter(([, group]) => group.count >= 2).map(([key, group]) => ({
    key,
    label: group.label,
    platformId: group.platformId,
    points: [...group.days].sort(([a], [b]) => a.localeCompare(b)).map(([date, runs]) => ({
      date,
      entries: runs.map((run) => run.entry),
      value: median(runs.map((run) => run.value))!,
    })),
  }));
}
