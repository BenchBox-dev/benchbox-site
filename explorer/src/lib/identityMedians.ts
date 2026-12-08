import { hasCorpusReadModel } from "@/lib/corpusLabelQueries";
import { formatTuningMode } from "@/lib/displayLabels";
import { getMetaLeaderboardData, nullableStringClause, queryWithOptionalColumns } from "@/lib/duckdbQueries";
import { formatLatencyMs, formatScoreMetric } from "@/lib/metricFormatters";
import { NATIVE_LAYOUT_MINIMUM_EXCLUSION, normalizePrimaryMetric, primaryMetricHigherIsBetter, type PrimaryMetric } from "@/lib/displayEligibility";
import type { MedianRun, MetaLeaderboard, MetaMedian, MetaRank } from "@/types";

export interface IdentityMedian {
  cohort_key: string;
  leaderboard_cohort_key: string | null;
  benchmark: string;
  scale_factor: number;
  phase: string;
  stream_count: number | null;
  data_layout?: string | null;
  lane: string;
  platform_id: string;
  platform: string;
  variant_id: string;
  variant_label: string;
  tuning_mode: string;
  comparison_version: string;
  version_is_release: boolean;
  run_count: number;
  median_score: number | null;
  spread: number | null;
  is_leaderboard_version: boolean;
  rank: number | null;
  total_in_cohort: number;
  ranking_exclusion_reason: string | null;
  primary_metric: PrimaryMetric;
  runs: MedianRun[];
}

export interface MedianMemberRow {
  cohort_key: string;
  leaderboard_cohort_key: string | null;
  benchmark: string;
  scale_factor: number;
  phase: string;
  stream_count: number | null;
  data_layout?: string | null;
  primary_metric: string;
  lane: string;
  platform_id: string;
  variant_id: string;
  tuning_mode: string;
  comparison_version: string;
  version_is_release: boolean;
  run_count: number;
  median_score: number | null;
  spread: number | null;
  is_leaderboard_version: boolean;
  rank: number | null;
  total_in_cohort: number;
  ranking_exclusion_reason: string | null;
  result_id: string | null;
  short_id: string | null;
  run_date: string | null;
  platform: string | null;
  variant_label: string | null;
  is_ranking_eligible: boolean | null;
  run_exclusion_reason: string | null;
  run_score: number | null;
}

function medianMembersSql(hasLayout: boolean, layoutFilter: string): string {
  return `
WITH cohorts AS (
  SELECT br.cohort_key, any_value(cm.cohort_key) AS leaderboard_cohort_key, any_value(br.benchmark) AS benchmark,
    any_value(br.scale_factor) AS scale_factor, any_value(br.phase) AS phase, any_value(br.stream_count) AS stream_count,
    any_value(br.primary_metric) AS primary_metric${hasLayout ? ", any_value(br.data_layout) AS data_layout" : ""}
  FROM bench.benchmark_rankings br
  LEFT JOIN bench.cohort_metadata cm USING (result_id)${layoutFilter}
  GROUP BY br.cohort_key
),
members AS (
  SELECT br.cohort_key, br.lane, br.variant_id, br.tuning_mode, br.comparison_version,
    br.result_id, br.short_id, br.run_date, br.platform, br.variant_label, br.is_ranking_eligible,
    br.ranking_exclusion_reason AS run_exclusion_reason, ls.score AS run_score
  FROM bench.benchmark_rankings br
  JOIN cohorts USING (cohort_key)
  LEFT JOIN bench.result_lane_scores ls USING (result_id, lane)
)
SELECT im.cohort_key, c.leaderboard_cohort_key, c.benchmark, c.scale_factor, c.phase, c.stream_count, c.primary_metric${hasLayout ? ", c.data_layout" : ""},
  im.lane, im.platform_id, im.variant_id, im.tuning_mode, im.comparison_version, im.version_is_release, im.run_count,
  im.median_score,
  im.spread, im.is_leaderboard_version, im.rank, im.total_in_cohort, im.ranking_exclusion_reason,
  x.result_id, x.short_id, x.run_date, x.platform, x.variant_label, x.is_ranking_eligible, x.run_exclusion_reason, x.run_score
FROM bench.identity_medians im
JOIN cohorts c USING (cohort_key)
LEFT JOIN members x USING (cohort_key, lane, variant_id, tuning_mode, comparison_version)
ORDER BY im.cohort_key, im.variant_id, im.tuning_mode, im.comparison_version, im.lane, x.run_date, x.result_id`;
}

function nullableNumber(value: number | null): number | null {
  return value === null ? null : Number(value);
}

export function groupIdentityMedians(rows: readonly MedianMemberRow[]): IdentityMedian[] {
  const medians = new Map<string, IdentityMedian>();
  for (const row of rows) {
    const key = [row.cohort_key, row.lane, row.variant_id, row.tuning_mode, row.comparison_version].join("\u0000");
    let median = medians.get(key);
    if (median === undefined) {
      median = {
        cohort_key: row.cohort_key,
        leaderboard_cohort_key: row.leaderboard_cohort_key,
        benchmark: row.benchmark,
        scale_factor: Number(row.scale_factor),
        phase: row.phase,
        stream_count: nullableNumber(row.stream_count),
        data_layout: row.data_layout ?? null,
        lane: row.lane,
        platform_id: row.platform_id,
        platform: row.platform ?? row.platform_id,
        variant_id: row.variant_id,
        variant_label: row.variant_label ?? row.platform ?? row.variant_id,
        tuning_mode: row.tuning_mode,
        comparison_version: row.comparison_version,
        version_is_release: Boolean(row.version_is_release),
        run_count: Number(row.run_count),
        median_score: nullableNumber(row.median_score),
        spread: nullableNumber(row.spread),
        is_leaderboard_version: Boolean(row.is_leaderboard_version),
        rank: nullableNumber(row.rank),
        total_in_cohort: Number(row.total_in_cohort),
        ranking_exclusion_reason: row.ranking_exclusion_reason,
        primary_metric: normalizePrimaryMetric(row.primary_metric),
        runs: [],
      };
      medians.set(key, median);
    }
    if (row.result_id !== null) {
      median.runs.push({
        result_id: row.result_id,
        short_id: row.short_id,
        run_date: row.run_date ?? "",
        ranked: Boolean(row.is_ranking_eligible) && row.run_exclusion_reason !== NATIVE_LAYOUT_MINIMUM_EXCLUSION,
        ranking_exclusion_reason: row.run_exclusion_reason,
        score: nullableNumber(row.run_score),
      });
    }
  }
  return [...medians.values()];
}

export async function loadIdentityMedians(dataLayout: string | null = null): Promise<IdentityMedian[] | null> {
  if (!(await hasCorpusReadModel())) return dataLayout === null ? null : [];
  const rows = await queryWithOptionalColumns<MedianMemberRow>(
    { dataLayout: true, cacheKey: "identity-medians" },
    ({ dataLayout: hasLayout }) => {
      if (!hasLayout && dataLayout !== null) return null;
      const layout = hasLayout ? nullableStringClause("br.data_layout", dataLayout, " WHERE ") : { sql: "", params: [] };
      return { sql: medianMembersSql(hasLayout, layout.sql), params: layout.params };
    },
  );
  return groupIdentityMedians(rows);
}

const UNTUNED = "notuning";

export function medianSettingLabel(median: IdentityMedian): string {
  return median.tuning_mode === UNTUNED
    ? median.variant_label
    : `${median.variant_label} · ${formatTuningMode(median.tuning_mode)}`;
}

function leaderboardPreference(median: IdentityMedian): number {
  if (median.rank !== null) return 0;
  return median.is_leaderboard_version ? 1 : 2;
}

function compareLeaderboardMedians(a: IdentityMedian, b: IdentityMedian): number {
  return (
    leaderboardPreference(a) - leaderboardPreference(b) ||
    Number(a.tuning_mode !== UNTUNED) - Number(b.tuning_mode !== UNTUNED) ||
    a.tuning_mode.localeCompare(b.tuning_mode)
  );
}

function rankingKey(median: Pick<IdentityMedian, "cohort_key" | "lane">): string {
  return `${median.cohort_key}\u0000${median.lane}`;
}

function bestScores(medians: readonly IdentityMedian[]): Map<string, number> {
  const best = new Map<string, number>();
  for (const median of medians) {
    if (median.rank === 1 && median.median_score !== null) best.set(rankingKey(median), median.median_score);
  }
  return best;
}

function speedupVsBest(median: IdentityMedian, best: number | undefined): number | null {
  const score = median.median_score;
  if (best === undefined || score === null || best <= 0 || score <= 0) return null;
  return primaryMetricHigherIsBetter(median.primary_metric) ? score / best : best / score;
}

function metaMedian(median: IdentityMedian): MetaMedian {
  return {
    comparison_version: median.comparison_version,
    run_count: median.run_count,
    median_score: median.median_score,
    spread: median.spread,
    rank: median.rank,
    total_in_cohort: median.total_in_cohort,
    ranking_exclusion_reason: median.ranking_exclusion_reason,
    runs: median.runs,
  };
}

export function withMedianStandings(meta: MetaLeaderboard, medians: readonly IdentityMedian[]): MetaLeaderboard {
  const cohortKeys = new Set(meta.cohorts.map((cohort) => cohort.key));
  const best = bestScores(medians);
  const chosen = new Map<string, Map<string, IdentityMedian>>();
  for (const median of medians) {
    const cohortKey = median.leaderboard_cohort_key;
    if (cohortKey === null || !cohortKeys.has(cohortKey)) continue;
    const byCohort = chosen.get(median.variant_id) ?? new Map<string, IdentityMedian>();
    const current = byCohort.get(cohortKey);
    if (current === undefined || compareLeaderboardMedians(median, current) < 0) byCohort.set(cohortKey, median);
    chosen.set(median.variant_id, byCohort);
  }
  return {
    ...meta,
    median_ranks: true,
    platforms: meta.platforms.map((platform) => {
      const byCohort = chosen.get(platform.variant_id || platform.platform_id) ?? new Map<string, IdentityMedian>();
      const ranks: Record<string, MetaRank> = {};
      const cells: Record<string, MetaMedian> = {};
      for (const [cohortKey, median] of byCohort) {
        cells[cohortKey] = metaMedian(median);
        if (median.rank === null) continue;
        ranks[cohortKey] = {
          rank: median.rank,
          total: median.total_in_cohort,
          metric_value: median.median_score,
          speedup_vs_best: speedupVsBest(median, best.get(rankingKey(median))),
          median: cells[cohortKey],
        };
      }
      return { ...platform, ranks, medians: cells };
    }),
  };
}

export async function getLeaderboardData(dataLayout: string | null = null): Promise<MetaLeaderboard | null> {
  const [meta, medians] = await Promise.all([getMetaLeaderboardData(dataLayout), loadIdentityMedians(dataLayout)]);
  return meta !== null && medians !== null ? withMedianStandings(meta, medians) : meta;
}

const VERSION_PART = /(\d+)/;

function versionParts(version: string): (number | string)[] {
  return version.split(VERSION_PART).filter((part) => part !== "").map((part) => (/^\d+$/.test(part) ? Number(part) : part));
}

export function compareVersions(a: string, b: string): number {
  const aRecorded = /\d/.test(a);
  if (aRecorded !== /\d/.test(b)) return aRecorded ? -1 : 1;
  const left = versionParts(a);
  const right = versionParts(b);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const x = left[index];
    const y = right[index];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (typeof x === "number" && typeof y === "number") {
      if (x !== y) return x - y;
    } else if (typeof x === "number") {
      return -1;
    } else if (typeof y === "number") {
      return 1;
    } else if (x !== y) {
      return x < y ? -1 : 1;
    }
  }
  return 0;
}

export function formatMedianScore(value: number | null, metric: PrimaryMetric): string {
  if (value === null) return "no ranked run";
  return metric === "display_geomean_ms" ? formatLatencyMs(value).valueText : formatScoreMetric(metric, value);
}

export function formatSpread(median: Pick<IdentityMedian, "spread">): string {
  return median.spread === null ? "spread not available" : `spread ${Math.round(median.spread * 100)}%`;
}

export const SPREAD_DEFINITION =
  "Spread is the highest run score minus the lowest, as a share of the median score.";
