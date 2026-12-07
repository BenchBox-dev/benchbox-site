import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import type * as duckdbBlocking from "@duckdb/duckdb-wasm/blocking";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  clearDuckdbQueryCachesForTests,
  getBenchmarkMatrixCells,
  getBenchmarkRanking,
  getBenchmarkSummaryFromDuckDB,
  listResults,
} from "@/lib/duckdbQueries";
import { buildResultsSummary, type ResultsSummary } from "../src/lib/results-summary.ts";

type Blocking = typeof duckdbBlocking;
const require = createRequire(import.meta.url);
const wasmDist = path.dirname(require.resolve("@duckdb/duckdb-wasm"));

let connection: duckdbBlocking.DuckDBConnection | undefined;
let scratchDir = "";
let summary: ResultsSummary;

function plain<T>(row: Record<string, unknown>): T {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key, typeof value === "bigint" ? Number(value) : value]),
  ) as T;
}

vi.mock("@/db", () => ({
  queryRows: async <T,>(sql: string, params: unknown[] = []): Promise<T[]> => {
    if (!connection) throw new Error("test DuckDB connection not initialized");
    if (params.length === 0) return connection.query(sql).toArray().map((row) => plain<T>(row.toJSON()));
    const statement = connection.prepare(sql);
    try {
      return statement.query(...params).toArray().map((row) => plain<T>(row.toJSON()));
    } finally {
      statement.close();
    }
  },
}));

beforeAll(async () => {
  scratchDir = mkdtempSync(path.join(tmpdir(), "workload-v23-"));
  const duckdb = require("@duckdb/duckdb-wasm/blocking") as Blocking;
  const db = await duckdb.createDuckDB(
    {
      mvp: { mainModule: path.join(wasmDist, "duckdb-mvp.wasm"), mainWorker: "" },
      eh: { mainModule: path.join(wasmDist, "duckdb-eh.wasm"), mainWorker: "" },
    },
    new duckdb.VoidLogger(),
    duckdb.NODE_RUNTIME,
  );
  await db.instantiate(() => {});
  connection = db.connect();
  connection.query("ATTACH ':memory:' AS bench");
  connection.query(`
    CREATE TABLE bench.results (
      result_id VARCHAR, benchmark VARCHAR, scale_factor DOUBLE, platform VARCHAR, platform_id VARCHAR,
      variant_id VARCHAR, variant_label VARCHAR, requested_execution_engine VARCHAR, gateway_name VARCHAR,
      gateway_routed BOOLEAN, driver_version VARCHAR, run_date VARCHAR, power_score DOUBLE,
      throughput_at_size DOUBLE, stream_count INTEGER, total_duration_s DOUBLE, geomean_ms DOUBLE,
      display_geomean_ms DOUBLE, query_count INTEGER, logical_query_count INTEGER,
      has_display_timing BOOLEAN, valid_query_count INTEGER, missing_query_count INTEGER,
      zero_timing_count INTEGER, display_exclusion_reason VARCHAR, comparison_exclusion_reason VARCHAR,
      ranking_exclusion_reason VARCHAR, trust_label VARCHAR, funding VARCHAR, visibility VARCHAR,
      platform_version VARCHAR, execution_mode VARCHAR, tuning_mode VARCHAR, tuning_hash VARCHAR,
      override_rules VARCHAR, requested_config_hash VARCHAR, applied_ledger_hash VARCHAR,
      tuning_validation_status VARCHAR, tuning_policy_generation VARCHAR, template_evidence VARCHAR,
      test_type VARCHAR, validation_status VARCHAR, cost_usd DOUBLE, normalized_cost_usd DOUBLE,
      cost_model_version VARCHAR, cost_model_source VARCHAR, cost_scope VARCHAR, cost_status VARCHAR,
      billing_unit VARCHAR, pricing_region VARCHAR, estimated_cost_usd DOUBLE,
      cost_estimate_method VARCHAR, cost_estimate_source VARCHAR, cost_estimate_pricing_date VARCHAR,
      cost_estimate_assumptions VARCHAR, deployment_class VARCHAR, cloud_provider VARCHAR,
      cloud_region VARCHAR, instance_or_warehouse VARCHAR, instance_type VARCHAR, warehouse_size VARCHAR,
      node_count INTEGER, cluster_size VARCHAR, storage_format VARCHAR, storage_tier VARCHAR,
      is_ranking_eligible BOOLEAN, has_plans BOOLEAN, plans_published BOOLEAN, has_tuning BOOLEAN,
      bundle_download_url VARCHAR, physical_rendering_id VARCHAR, benchmark_support_status VARCHAR,
      power_score_source VARCHAR, qphh_at_size DOUBLE, qphds_at_size DOUBLE, load_scope VARCHAR,
      transactional_steps VARCHAR, workload_revision VARCHAR
    );
    CREATE TABLE bench.result_detail_metrics (
      result_id VARCHAR, arch VARCHAR, cpu_family VARCHAR, memory_gb DOUBLE
    );
    CREATE TABLE bench.benchmark_rankings (
      benchmark VARCHAR, scale_factor DOUBLE, phase VARCHAR, result_id VARCHAR, platform_id VARCHAR,
      variant_id VARCHAR, variant_label VARCHAR, platform VARCHAR, short_id VARCHAR, trust_label VARCHAR,
      funding VARCHAR, tuning_mode VARCHAR, tuning_hash VARCHAR, execution_mode VARCHAR, run_date VARCHAR,
      is_ranking_eligible BOOLEAN, has_display_timing BOOLEAN, logical_query_count INTEGER,
      valid_query_count INTEGER, missing_query_count INTEGER, zero_timing_count INTEGER,
      display_exclusion_reason VARCHAR, comparison_exclusion_reason VARCHAR, ranking_exclusion_reason VARCHAR,
      power_score DOUBLE, power_score_source VARCHAR, throughput_at_size DOUBLE, stream_count INTEGER,
      display_geomean_ms DOUBLE, sample_geomean_ms DOUBLE, cost_usd DOUBLE, primary_metric VARCHAR,
      primary_order VARCHAR, rank INTEGER, total_in_cohort INTEGER, cohort_ranked_count INTEGER,
      cohort_ranking_exclusion_reason VARCHAR, percentile_p50 DOUBLE, percentile_p90 DOUBLE,
      percentile_p95 DOUBLE, percentile_p99 DOUBLE, speedup_vs_best DOUBLE,
      speedup_vs_slowest_in_cohort DOUBLE, qphh_at_size DOUBLE, qphds_at_size DOUBLE,
      load_scope VARCHAR, transactional_steps VARCHAR, power_sequence VARCHAR, workload_revision VARCHAR
    );
    CREATE TABLE bench.benchmark_matrix_cells (
      benchmark VARCHAR, scale_factor DOUBLE, phase VARCHAR, result_id VARCHAR, platform_id VARCHAR,
      query_id VARCHAR, display_ms DOUBLE, is_valid_display_timing BOOLEAN,
      timing_exclusion_reason VARCHAR, stream_count INTEGER, power_sequence VARCHAR, workload_revision VARCHAR
    );
    CREATE TABLE bench.result_phase_durations (
      result_id VARCHAR, phase VARCHAR, duration_s DOUBLE
    );
  `);

  connection.query(`
    INSERT INTO bench.results (
      result_id, benchmark, scale_factor, platform, platform_id, run_date, total_duration_s,
      geomean_ms, display_geomean_ms, query_count, logical_query_count, has_display_timing,
      valid_query_count, missing_query_count, zero_timing_count, trust_label, funding, visibility,
      platform_version, execution_mode, tuning_mode, test_type, validation_status,
      is_ranking_eligible, has_plans, plans_published, has_tuning, bundle_download_url,
      deployment_class, workload_revision, ranking_exclusion_reason
    ) VALUES
      ('cb-legacy-1', 'clickbench', 1.0, 'DuckDB', 'duckdb', '2026-11-01', 100.0, 20.0, 20.0, 43, 43, true, 43, 0, 0, 'maintainer-run', 'unspecified', 'public-curated', '2.0.0', 'sql', 'notuning', 'power', 'passed', true, false, false, false, '', 'local', NULL, NULL),
      ('cb-q43-1', 'clickbench', 1.0, 'DuckDB', 'duckdb', '2026-12-03', 140.0, 35.0, 35.0, 43, 43, true, 43, 0, 0, 'maintainer-run', 'unspecified', 'public-curated', '2.0.0', 'sql', 'notuning', 'power', 'passed', true, false, false, false, '', 'local', 'q43-limit-10-offset-1000', NULL),
      ('tpch-warm-1', 'tpch', 1.0, 'DuckDB', 'duckdb', '2026-12-03', 100.0, 20.0, 20.0, 22, 22, true, 22, 0, 0, 'maintainer-run', 'unspecified', 'public-curated', '2.0.0', 'sql', 'notuning', 'combined', 'passed', true, false, false, false, '', 'local', NULL, NULL),
      ('tpch-spec-1', 'tpch', 1.0, 'DuckDB', 'duckdb', '2026-12-03', 120.0, 30.0, 30.0, 22, 22, true, 22, 0, 0, 'maintainer-run', 'unspecified', 'public-curated', '2.0.0', 'sql', 'notuning', 'combined', 'passed', true, false, false, false, '', 'local', NULL, NULL),
      ('tpch-spec-excluded', 'tpch', 1.0, 'CedarDB', 'cedardb', '2026-12-03', 120.0, NULL, NULL, 22, 22, false, 0, 22, 0, 'maintainer-run', 'unspecified', 'public-curated', NULL, 'sql', 'notuning', 'combined', 'passed', false, false, false, false, '', 'local', NULL, 'missing_timing');

    INSERT INTO bench.result_detail_metrics VALUES
      ('cb-legacy-1', 'arm64', 'apple_silicon', 64),
      ('cb-q43-1', 'arm64', 'apple_silicon', 64);

    INSERT INTO bench.benchmark_rankings (
      benchmark, scale_factor, phase, result_id, platform_id, platform, short_id, trust_label, funding,
      tuning_mode, execution_mode, run_date, is_ranking_eligible, has_display_timing,
      logical_query_count, valid_query_count, missing_query_count, zero_timing_count,
      display_geomean_ms, sample_geomean_ms, primary_metric, primary_order, rank, total_in_cohort,
      cohort_ranked_count, speedup_vs_best, speedup_vs_slowest_in_cohort, workload_revision,
      power_sequence, ranking_exclusion_reason, qphh_at_size
    ) VALUES
      ('clickbench', 1.0, 'power', 'cb-legacy-1', 'duckdb', 'DuckDB', '11111111', 'maintainer-run', 'unspecified', 'notuning', 'sql', '2026-11-01', true, true, 43, 43, 0, 0, 20.0, 20.0, 'display_geomean_ms', 'asc', 1, 1, 1, 1.0, 1.0, NULL, NULL, NULL, NULL),
      ('clickbench', 1.0, 'power', 'cb-q43-1', 'duckdb', 'DuckDB', '22222222', 'maintainer-run', 'unspecified', 'notuning', 'sql', '2026-12-03', true, true, 43, 43, 0, 0, 35.0, 35.0, 'display_geomean_ms', 'asc', 1, 1, 1, 1.0, 1.0, 'q43-limit-10-offset-1000', NULL, NULL, NULL),
      ('tpch', 1.0, 'combined', 'tpch-warm-1', 'duckdb', 'DuckDB', '33333333', 'maintainer-run', 'unspecified', 'notuning', 'sql', '2026-12-03', true, true, 22, 22, 0, 0, 20.0, 20.0, 'qphh_at_size', 'desc', 1, 1, 1, 1.0, 1.0, NULL, NULL, NULL, 180.0),
      ('tpch', 1.0, 'combined', 'tpch-spec-1', 'duckdb', 'DuckDB', '44444444', 'maintainer-run', 'unspecified', 'notuning', 'sql', '2026-12-03', true, true, 22, 22, 0, 0, 30.0, 30.0, 'qphh_at_size', 'desc', 1, 2, 1, 1.0, 1.0, NULL, 'spec-sequence', NULL, 160.0),
      ('tpch', 1.0, 'combined', 'tpch-spec-excluded', 'cedardb', 'CedarDB', '55555555', 'maintainer-run', 'unspecified', 'notuning', 'sql', '2026-12-03', false, false, 22, 0, 22, 0, NULL, NULL, 'qphh_at_size', 'desc', NULL, 2, 1, NULL, NULL, NULL, 'spec-sequence', 'missing_timing', NULL);

    INSERT INTO bench.benchmark_matrix_cells VALUES
      ('clickbench', 1.0, 'power', 'cb-legacy-1', 'duckdb', 'Q43', 10.0, true, NULL, NULL, NULL, NULL),
      ('clickbench', 1.0, 'power', 'cb-q43-1', 'duckdb', 'Q43', 85.0, true, NULL, NULL, NULL, 'q43-limit-10-offset-1000');
  `);
  clearDuckdbQueryCachesForTests();
  summary = await buildResultsSummary(await listResults(undefined, { includeHardware: true }), {
    coreSha: "a".repeat(40),
    corpusSha: "b".repeat(40),
    packageVersion: "0.0.0",
    producedAt: "2026-12-03T00:00:00Z",
    snapshotSha256: "c".repeat(64),
    readModelVersion: 23,
  });
});

afterAll(() => {
  connection?.close();
  connection = undefined;
  if (scratchDir) rmSync(scratchDir, { recursive: true, force: true });
});

describe("read-model cohort separation in DuckDB", () => {
  it("separates legacy and revised ClickBench cohorts across rankings, matrix cells, summaries, and static summary pages", async () => {
    const legacyRankings = await getBenchmarkRanking("clickbench", 1, "power", null, null, null);
    const revisedRankings = await getBenchmarkRanking("clickbench", 1, "power", null, null, "q43-limit-10-offset-1000");

    expect(legacyRankings.map((row) => row.result_id)).toEqual(["cb-legacy-1"]);
    expect(revisedRankings.map((row) => row.result_id)).toEqual(["cb-q43-1"]);

    const legacyCells = await getBenchmarkMatrixCells("clickbench", 1, "power", null, null, null);
    const revisedCells = await getBenchmarkMatrixCells("clickbench", 1, "power", null, null, "q43-limit-10-offset-1000");

    expect(legacyCells.map((cell) => [cell.result_id, cell.display_ms])).toEqual([["cb-legacy-1", 10]]);
    expect(revisedCells.map((cell) => [cell.result_id, cell.display_ms])).toEqual([["cb-q43-1", 85]]);

    const legacySummary = await getBenchmarkSummaryFromDuckDB("clickbench", 1, "power", null, null, null);
    const revisedSummary = await getBenchmarkSummaryFromDuckDB("clickbench", 1, "power", null, null, "q43-limit-10-offset-1000");

    expect(legacySummary?.workload_revision).toBeNull();
    expect(legacySummary?.platforms.map((platform) => platform.result_id)).toEqual(["cb-legacy-1"]);
    expect(revisedSummary?.workload_revision).toBe("q43-limit-10-offset-1000");
    expect(revisedSummary?.platforms.map((platform) => platform.result_id)).toEqual(["cb-q43-1"]);

    const clickbench = summary.benchmarks.find((page) => page.id === "clickbench");
    expect(clickbench?.cohorts.map((cohort) => [cohort.phase, cohort.ranked.map((line) => line.resultId)])).toEqual([
      ["power", ["cb-legacy-1"]],
      ["power · q43-limit-10-offset-1000", ["cb-q43-1"]],
    ]);
  });

  it("keeps warm and spec-sequence runs at the same scale in separate rankings", () => {
    const tpch = summary.benchmarks.find((page) => page.id === "tpch");
    expect(tpch?.cohorts.map((cohort) => [cohort.phase, cohort.ranked.map((line) => [line.resultId, line.rank])])).toEqual([
      ["combined", [["tpch-warm-1", 1]]],
      ["combined (spec sequence)", [["tpch-spec-1", 1]]],
    ]);
    expect(tpch?.excluded.map((line) => [line.phase, line.resultId, line.exclusion])).toEqual([
      ["combined (spec sequence)", "tpch-spec-excluded", "Timing is missing."],
    ]);
  });
});
