import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { buildSectionEntries, indexedResults, sectionEntryHref, type SectionEntry } from "@/lib/corpusSummary";
import { formatScaleFactor, formatScoreMetric } from "@/lib/metricFormatters";
import { canonicalBenchmarkSlug, canonicalPhase, formatBenchmarkLabel, formatCohortPhaseLabel } from "@/lib/displayLabels";
import { formatTimingExclusion, normalizePrimaryMetric, phaseScoreValue, primaryMetricLabel, primaryMetricValue, type PrimaryMetric } from "@/lib/displayEligibility";
import { getBenchmarkRanking, listResults, listSpecSequenceResultIds, type BenchmarkRankingRow, type ResultRow } from "@/lib/duckdbQueries";
import { SPEC_SEQUENCE, withSpecSequenceLabel, type PowerSequence } from "@/lib/powerSequence";
import { isTpcDiBenchmark } from "@/lib/tpcDi";
import { EXTERNAL_TABLES } from "@/lib/tableMode";
import { loadCorpusLabels } from "@/lib/corpusLabelQueries";
import { corpusLabelTexts, type CorpusLabels } from "@/lib/corpusLabels";
import { resultReceiptHref } from "@/lib/resultLinks";
import { buildReceipts, citationLineFor, type ResultReceipt } from "./result-receipts.ts";
import { platformVersionDisplay } from "@/lib/versionLabel";
import { fmtGeomean } from "@/utils";
import { closeResultsSnapshot, openResultsSnapshot, queryRows } from "./results-db.ts";
import { runContext, scoreDefinitions, type RunContext, type ScoreDefinition } from "./result-context.ts";
import { bundleManifest, siteInputsPath } from "./site-inputs.ts";

export const SUMMARY_ROOT = "/result-summaries";

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]*$/i;

export interface SnapshotIdentity {
  coreSha: string;
  corpusSha: string;
  packageVersion: string;
  producedAt: string | null;
  snapshotSha256: string;
  readModelVersion: number;
  resultCount: number;
  accessedOn: string;
}

export interface RunLine extends RunContext {
  metric: PrimaryMetric;
  resultId: string;
  benchmarkId: string;
  benchmarkLabel: string;
  scale: string;
  phase: string;
  version: string | null;
  runDate: string;
  metricLabel: string;
  score: string;
  geomean: string;
  ranked: boolean;
  rankingStatus: string;
  receiptHref: string;
  citation: string | null;
  corpusLabels?: readonly string[];
}

export interface RankingLine extends RunContext {
  metric: PrimaryMetric;
  rank: number | null;
  platformId: string;
  platformLabel: string;
  version: string | null;
  resultId: string;
  runDate: string;
  score: string;
  geomean: string;
  exclusion: string | null;
  receiptHref: string;
  citation: string | null;
  corpusLabels?: readonly string[];
}

export interface BenchmarkCohort {
  scale: string;
  phase: string;
  metricLabel: string;
  ranked: RankingLine[];
}

export interface ExcludedRankingLine extends RankingLine {
  scale: string;
  phase: string;
}

export interface Neighbor {
  id: string;
  label: string;
  runCount: number;
  summaryHref: string;
}

export interface PlatformPage {
  id: string;
  label: string;
  summaryHref: string;
  explorerHref: string;
  resultCount: number;
  latestRun: string;
  benchmarks: Neighbor[];
  ranked: RunLine[];
  excluded: RunLine[];
  scoreDefinitions: ScoreDefinition[];
}

export interface BenchmarkPage {
  id: string;
  label: string;
  summaryHref: string;
  explorerHref: string;
  resultCount: number;
  latestRun: string;
  platforms: Neighbor[];
  cohorts: BenchmarkCohort[];
  excluded: ExcludedRankingLine[];
  scoreDefinitions: ScoreDefinition[];
}

export interface ResultsSummary {
  snapshot: SnapshotIdentity;
  platforms: PlatformPage[];
  benchmarks: BenchmarkPage[];
}

export interface PublishedResults extends ResultsSummary {
  receipts: ResultReceipt[];
}

interface RankingCohort {
  scaleFactor: number;
  phase: string;
  streamCount: number | null;
  workloadRevision: string | null;
  sequence: PowerSequence;
}

export function reasonCounts(reasons: readonly string[]): { reason: string; count: number }[] {
  const counts: Record<string, number> = {};
  for (const reason of reasons) counts[reason] = (counts[reason] ?? 0) + 1;
  return Object.entries(counts).map(([reason, count]) => ({ reason, count }));
}

export function summaryHref(kind: "platforms" | "benchmarks", id: string): string {
  if (!ID_PATTERN.test(id)) throw new Error(`result summary id is not a safe path segment: ${JSON.stringify(id)}`);
  return `${SUMMARY_ROOT}/${kind}/${id}.html`;
}

function labelFields(labels: CorpusLabels | undefined): { corpusLabels?: readonly string[] } {
  const texts = corpusLabelTexts(labels);
  return texts.length > 0 ? { corpusLabels: texts } : {};
}

function runLine(row: ResultRow, accessedOn: string, corpusLabels: CorpusLabels | undefined): RunLine {
  const phase = canonicalPhase(row.test_type);
  const metric: PrimaryMetric = isTpcDiBenchmark(row.benchmark) ? "tpc_di_rps" : phase === "throughput" ? "throughput_at_size" : "power_score";
  const benchmarkId = canonicalBenchmarkSlug(row.benchmark);
  return {
    ...runContext(row),
    metric,
    resultId: row.result_id,
    benchmarkId,
    benchmarkLabel: formatBenchmarkLabel(benchmarkId),
    scale: formatScaleFactor(row.scale_factor),
    phase: formatCohortPhaseLabel(phase, row.stream_count, row.workload_revision),
    version: platformVersionDisplay(row).text,
    runDate: row.run_date,
    metricLabel: primaryMetricLabel(metric),
    score: formatScoreMetric(metric, phaseScoreValue(row)),
    geomean: fmtGeomean(row.display_geomean_ms),
    ranked: row.ranking_exclusion_reason === null,
    rankingStatus: row.ranking_exclusion_reason === null ? "Ranked" : formatTimingExclusion(row.ranking_exclusion_reason),
    receiptHref: resultReceiptHref(row),
    citation: citationLineFor(row, accessedOn),
    ...labelFields(corpusLabels),
  };
}

function rankingLine(row: BenchmarkRankingRow, context: ResultRow | undefined, accessedOn: string, corpusLabels: CorpusLabels | undefined): RankingLine {
  const metric = normalizePrimaryMetric(row.primary_metric);
  const value = primaryMetricValue({ ...row, tpc_di_rps: context?.tpc_di_rps ?? null }, metric);
  return {
    ...runContext({ ...row, ...context, trust_label: row.trust_label, tuning_mode: context ? context.tuning_mode : row.tuning_mode }),
    metric,
    rank: row.rank,
    platformId: row.platform_id,
    platformLabel: row.platform,
    version: platformVersionDisplay(row).text,
    resultId: row.result_id,
    runDate: row.run_date,
    score: metric === "display_geomean_ms" ? fmtGeomean(value) : formatScoreMetric(metric, value),
    geomean: fmtGeomean(row.display_geomean_ms),
    exclusion: row.ranking_exclusion_reason === null ? null : formatTimingExclusion(row.ranking_exclusion_reason),
    receiptHref: resultReceiptHref(row),
    citation: context === undefined ? null : citationLineFor(context, accessedOn),
    ...labelFields(corpusLabels),
  };
}

function neighbors(rows: readonly ResultRow[], kind: "platforms" | "benchmarks", idOf: (row: ResultRow) => string, labelOf: (row: ResultRow) => string): Neighbor[] {
  const counts = new Map<string, { label: string; runCount: number }>();
  for (const row of rows) {
    const id = idOf(row);
    const entry = counts.get(id) ?? { label: labelOf(row), runCount: 0 };
    entry.runCount += 1;
    counts.set(id, entry);
  }
  return [...counts]
    .map(([id, entry]) => ({ id, label: entry.label, runCount: entry.runCount, summaryHref: summaryHref(kind, id) }))
    .sort((left, right) => left.label.localeCompare(right.label));
}

function byRunOrder(left: RunLine, right: RunLine): number {
  return left.benchmarkLabel.localeCompare(right.benchmarkLabel) || left.scale.localeCompare(right.scale, "en", { numeric: true }) || right.runDate.localeCompare(left.runDate);
}

function cohortsOf(rows: readonly ResultRow[], specSequenceIds: ReadonlySet<string>): RankingCohort[] {
  const seen = new Map<string, RankingCohort>();
  for (const row of rows) {
    const workloadRevision = (row.workload_revision ?? "").trim() || null;
    const cohort: RankingCohort = {
      scaleFactor: row.scale_factor,
      phase: canonicalPhase(row.test_type),
      streamCount: row.stream_count ?? null,
      workloadRevision,
      sequence: null,
    };
    seen.set(JSON.stringify(cohort), cohort);
    if (specSequenceIds.has(row.result_id)) {
      const sequenced: RankingCohort = { ...cohort, sequence: SPEC_SEQUENCE };
      seen.set(JSON.stringify(sequenced), sequenced);
    }
  }
  return [...seen.values()].sort(
    (left, right) =>
      left.scaleFactor - right.scaleFactor ||
      left.phase.localeCompare(right.phase) ||
      (left.streamCount ?? 0) - (right.streamCount ?? 0) ||
      (left.workloadRevision ?? "").localeCompare(right.workloadRevision ?? ""),
  );
}

export async function buildResultsSummary(
  allRows: readonly ResultRow[],
  snapshot: Omit<SnapshotIdentity, "resultCount">,
  labels: ReadonlyMap<string, CorpusLabels> = new Map(),
): Promise<ResultsSummary> {
  const rows = indexedResults(allRows);
  const platformEntries = buildSectionEntries(rows, "platforms");
  const benchmarkEntries = buildSectionEntries(rows, "benchmarks");

  const platforms = platformEntries.map((entry: SectionEntry): PlatformPage => {
    const own = rows.filter((row) => row.platform_id === entry.id);
    const runs = own.map((row) => runLine(row, snapshot.accessedOn, labels.get(row.result_id))).sort(byRunOrder);
    return {
      id: entry.id,
      label: entry.label,
      summaryHref: summaryHref("platforms", entry.id),
      explorerHref: sectionEntryHref("platforms", entry.id),
      resultCount: entry.resultCount,
      latestRun: entry.latestRun,
      benchmarks: neighbors(own, "benchmarks", (row) => canonicalBenchmarkSlug(row.benchmark), (row) => formatBenchmarkLabel(canonicalBenchmarkSlug(row.benchmark))),
      ranked: runs.filter((run) => run.ranked),
      excluded: runs.filter((run) => !run.ranked),
      scoreDefinitions: scoreDefinitions(runs.map((run) => run.metric)),
    };
  });

  const benchmarks: BenchmarkPage[] = [];
  for (const entry of benchmarkEntries) {
    const own = rows.filter((row) => canonicalBenchmarkSlug(row.benchmark) === entry.id);
    const admitted = new Map(own.map((row) => [row.result_id, row]));
    const cohorts: BenchmarkCohort[] = [];
    const excluded: ExcludedRankingLine[] = [];
    const specSequenceIds = new Set(await listSpecSequenceResultIds(entry.id));
    for (const cohort of cohortsOf(own, specSequenceIds)) {
      const lines = (
        await getBenchmarkRanking(
          entry.id, cohort.scaleFactor, cohort.phase, cohort.streamCount, cohort.sequence, cohort.workloadRevision,
        )
      ).filter((row) => admitted.has(row.result_id));
      if (lines.length === 0) continue;
      const scale = formatScaleFactor(cohort.scaleFactor);
      const phaseLabel = formatCohortPhaseLabel(cohort.phase, cohort.streamCount, cohort.workloadRevision);
      const phase = cohort.sequence === SPEC_SEQUENCE ? withSpecSequenceLabel(phaseLabel) : phaseLabel;
      const rendered = lines.map((line) => rankingLine(line, admitted.get(line.result_id), snapshot.accessedOn, labels.get(line.result_id)));
      excluded.push(...rendered.filter((line) => line.exclusion !== null).map((line) => ({ ...line, scale, phase })));
      const ranked = rendered.filter((line) => line.exclusion === null);
      if (ranked.length === 0) continue;
      const metric = normalizePrimaryMetric(lines[0]!.primary_metric);
      cohorts.push({ scale, phase, metricLabel: primaryMetricLabel(metric), ranked });
    }
    benchmarks.push({
      id: entry.id,
      label: entry.label,
      summaryHref: summaryHref("benchmarks", entry.id),
      explorerHref: sectionEntryHref("benchmarks", entry.id),
      resultCount: entry.resultCount,
      latestRun: entry.latestRun,
      platforms: neighbors(own, "platforms", (row) => row.platform_id, (row) => row.platform),
      cohorts,
      excluded,
      scoreDefinitions: scoreDefinitions([...cohorts.flatMap((cohort) => cohort.ranked), ...excluded].map((line) => line.metric)),
    });
  }

  return {
    snapshot: { ...snapshot, resultCount: rows.length },
    platforms: platforms.sort((left, right) => left.label.localeCompare(right.label)),
    benchmarks: benchmarks.sort((left, right) => left.label.localeCompare(right.label)),
  };
}

export function snapshotFile(): string {
  return siteInputsPath("explorer", "results.duckdb");
}

export function fileSha256(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

let loaded: Promise<PublishedResults> | undefined;

export function loadResultsSummary(): Promise<PublishedResults> {
  loaded ??= (async () => {
    const file = snapshotFile();
    await openResultsSnapshot(file);
    try {
      const manifest = bundleManifest();
      const [{ read_model_version: readModelVersion }] = await queryRows<{ read_model_version: number }>("SELECT read_model_version FROM bench.metadata");
      const snapshotSha256 = fileSha256(file);
      if (!manifest.produced_at) throw new Error("The core bundle manifest has no produced_at, so the result pages cannot state a snapshot date.");
      const results = await listResults(undefined, { includeHardware: true });
      const accessedOn = new Date().toISOString().slice(0, 10);
      const labels = await loadCorpusLabels();
      const summary = await buildResultsSummary(
        results,
        {
          accessedOn,
          coreSha: manifest.core_sha,
          corpusSha: manifest.corpus_sha,
          packageVersion: manifest.package_version,
          producedAt: manifest.produced_at,
          snapshotSha256,
          readModelVersion,
        },
        labels,
      );
      const externalResults = await listResults(undefined, { includeHardware: true, tableMode: EXTERNAL_TABLES });
      const receipts = await buildReceipts(
        indexedResults([...results, ...externalResults]),
        { snapshotSha256, snapshotDate: manifest.produced_at.slice(0, 10), accessedOn },
        labels,
      );
      return { ...summary, receipts };
    } finally {
      closeResultsSnapshot();
    }
  })();
  return loaded;
}
