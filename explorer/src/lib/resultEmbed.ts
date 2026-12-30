import { canonicalPhase, formatTrustLabel, isPublishedVisibility } from "@/lib/displayLabels";
import { platformWithTables } from "@/lib/tableMode";
import {
  formatPrimaryMetric,
  formatTimingExclusion,
  isRankable,
  isTimingDisplayable,
  primaryMetricHigherIsBetter,
  primaryMetricLabel,
  type PrimaryMetric,
} from "@/lib/displayEligibility";
import {
  detailResultFromWideRow,
  getResultTables,
  getPrimaryMetricForBenchmark,
  getResultDetailMetrics,
  getResultProducer,
  getTpcDiScores,
  type ResultDetailMetricsRow,
} from "@/lib/duckdbQueries";
import { isTpcDiBenchmark } from "@/lib/tpcDi";
import { loadCorpusLabels } from "@/lib/corpusLabelQueries";
import { corpusLabelTexts, type CorpusLabels } from "@/lib/corpusLabels";
import { formatScaleFactor } from "@/lib/metricFormatters";
import { originLabel } from "@/lib/resultOrigin";
import { resultDetailHref } from "@/lib/resultLinks";
import { formatRunDate } from "@/lib/runAge";
import { humanizeBenchmark } from "@/utils";

export interface EmbedMetric {
  id: PrimaryMetric;
  label: string;
  direction: "higher is better" | "lower is better";
  text: string;
}

export interface PublishedEmbedResult {
  state: "published";
  resultId: string;
  platform: string;
  benchmark: string;
  scale: string;
  runDate: string;
  trust: string;
  origin: string;
  metric: EmbedMetric;
  ranked: boolean;
  rankingNote: string | null;
  displayNote: string | null;
  href: string;
  corpusLabels?: readonly string[];
}

export interface WithdrawnEmbedResult {
  state: "withdrawn";
  resultId: string;
  cause: "absent" | "not-public";
}

export type EmbedResult = PublishedEmbedResult | WithdrawnEmbedResult;

export type EmbedFacts = Pick<PublishedEmbedResult, "platform" | "benchmark" | "scale" | "runDate"> & { metric: EmbedMetric };

export function embedFacts(result: PublishedEmbedResult): EmbedFacts {
  const { platform, benchmark, scale, runDate, metric } = result;
  return { platform, benchmark, scale, runDate, metric };
}

export function presentEmbedResult(
  resultId: string,
  row: ResultDetailMetricsRow | null,
  primaryMetric: PrimaryMetric,
  corpusLabels?: CorpusLabels,
  tpcDiRps: number | null = null,
  producer?: string | null,
): EmbedResult {
  if (row === null) return { state: "withdrawn", resultId, cause: "absent" };
  if (!isPublishedVisibility(row.visibility)) return { state: "withdrawn", resultId, cause: "not-public" };
  const detail = { ...detailResultFromWideRow(row, [], []), tpc_di_rps: tpcDiRps };
  const labelTexts = corpusLabelTexts(corpusLabels);
  const ranked = isRankable(detail);
  return {
    state: "published",
    resultId,
    platform: platformWithTables(row),
    benchmark: humanizeBenchmark(detail.benchmark),
    scale: formatScaleFactor(detail.scale_factor),
    runDate: formatRunDate(detail.run_date),
    trust: formatTrustLabel(detail.trust_label),
    origin: originLabel(producer, detail.trust_label),
    metric: {
      id: primaryMetric,
      label: primaryMetricLabel(primaryMetric),
      direction: primaryMetricHigherIsBetter(primaryMetric) ? "higher is better" : "lower is better",
      text: formatPrimaryMetric({ ...row, tpc_di_rps: tpcDiRps }, primaryMetric),
    },
    ranked,
    rankingNote: ranked ? null : formatTimingExclusion(detail.ranking_exclusion_reason, "This result is not included in rankings."),
    displayNote: isTimingDisplayable(detail) ? null : formatTimingExclusion(detail.display_exclusion_reason, "Display timing is unavailable."),
    href: resultDetailHref(resultId),
    ...(labelTexts.length > 0 ? { corpusLabels: labelTexts } : {}),
  };
}

export async function loadEmbedResult(resultId: string): Promise<EmbedResult> {
  const row = await getResultDetailMetrics(resultId);
  if (row === null) return presentEmbedResult(resultId, null, "display_geomean_ms");
  const primaryMetric = await getPrimaryMetricForBenchmark(row.benchmark, canonicalPhase(row.test_type));
  const labels = (await loadCorpusLabels()).get(resultId);
  const tpcDiRps = isTpcDiBenchmark(row.benchmark) ? ((await getTpcDiScores()).get(resultId) ?? null) : null;
  const tables = await getResultTables(resultId);
  return presentEmbedResult(resultId, { ...row, ...tables }, primaryMetric, labels, tpcDiRps, await getResultProducer(resultId));
}

export async function loadEmbedResults(resultIds: readonly string[]): Promise<EmbedResult[]> {
  const results: EmbedResult[] = [];
  for (const resultId of resultIds) results.push(await loadEmbedResult(resultId));
  return results;
}
