import { render, screen, fireEvent, waitFor } from "@testing-library/preact";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({
  queryRows: vi.fn(),
}));

vi.mock("preact-router", async () => {
  const actual = await vi.importActual<typeof import("preact-router")>("preact-router");
  return {
    ...actual,
    route: vi.fn(),
  };
});

import { queryRows } from "@/db";
import { clearDuckdbQueryCachesForTests } from "@/lib/duckdbQueries";
import { BenchmarkIndex } from "@/pages/BenchmarkIndex";

const mockedQueryRows = vi.mocked(queryRows);

const BASE_RESULT = {
  benchmark: "clickbench",
  scale_factor: 1,
  driver_version: null,
  run_date: "2026-12-03",
  power_score: null,
  total_duration_s: 120,
  geomean_ms: 42,
  display_geomean_ms: 42,
  query_count: 43,
  has_display_timing: true,
  valid_query_count: 43,
  missing_query_count: 0,
  zero_timing_count: 0,
  display_exclusion_reason: null,
  comparison_exclusion_reason: null,
  ranking_exclusion_reason: null,
  trust_label: "maintainer-run",
  funding: "unspecified",
  visibility: "public-curated",
  platform_version: "2.0.0",
  execution_mode: "sql",
  tuning_mode: "notuning",
  tuning_hash: null,
  test_type: "power",
  validation_status: "passed",
  cost_usd: null,
  is_ranking_eligible: true,
  has_plans: false,
  plans_published: false,
  has_tuning: false,
  bundle_download_url: "",
  arch: "arm64",
  cpu_family: "apple_silicon",
  memory_gb: 64,
};

const MIXED_RESULTS = [
  {
    ...BASE_RESULT,
    result_id: "cb-legacy-duckdb",
    platform: "DuckDB",
    platform_id: "duckdb",
    workload_revision: null,
  },
  {
    ...BASE_RESULT,
    result_id: "cb-legacy-clickhouse",
    platform: "ClickHouse",
    platform_id: "clickhouse",
    workload_revision: null,
  },
  {
    ...BASE_RESULT,
    result_id: "cb-q43-duckdb",
    platform: "DuckDB",
    platform_id: "duckdb",
    display_geomean_ms: 55,
    workload_revision: "q43-limit-10-offset-1000",
  },
];

let extraResults: Record<string, unknown>[] = [];

function mockSnapshot(sql: string, params?: unknown[]): unknown[] {
  if (sql.includes("SELECT DISTINCT CASE WHEN benchmark")) return [{ benchmark: "clickbench" }];
  if (sql.includes("AND power_sequence IS NOT NULL")) return [];
  if (sql.includes("FROM bench.corpus_labels") || sql.includes("SELECT read_model_version FROM bench.metadata")) {
    return [{ read_model_version: 23 }];
  }
  if (sql.includes("FROM bench.benchmark_rankings")) {
    const isQ43 = params?.includes("q43-limit-10-offset-1000");
    return isQ43
      ? [
          {
            benchmark: "clickbench",
            scale_factor: 1,
            phase: "power",
            result_id: "cb-q43-duckdb",
            platform_id: "duckdb",
            platform: "DuckDB",
            short_id: "22222222",
            trust_label: "maintainer-run",
            funding: "unspecified",
            tuning_mode: "notuning",
            tuning_hash: null,
            execution_mode: "sql",
            run_date: "2026-12-03",
            is_ranking_eligible: true,
            has_display_timing: true,
            valid_query_count: 43,
            missing_query_count: 0,
            zero_timing_count: 0,
            display_exclusion_reason: null,
            comparison_exclusion_reason: null,
            ranking_exclusion_reason: null,
            power_score: null,
            throughput_at_size: null,
            stream_count: null,
            workload_revision: "q43-limit-10-offset-1000",
            display_geomean_ms: 55,
            sample_geomean_ms: 55,
            cost_usd: null,
            primary_metric: "display_geomean_ms",
            primary_order: "asc",
            rank: 1,
            total_in_cohort: 1,
            cohort_ranked_count: 1,
            cohort_ranking_exclusion_reason: null,
            percentile_p50: 55,
            percentile_p90: 90,
            percentile_p95: 95,
            percentile_p99: 99,
            speedup_vs_best: 1,
            speedup_vs_slowest_in_cohort: 1,
          },
        ]
      : [
          {
            benchmark: "clickbench",
            scale_factor: 1,
            phase: "power",
            result_id: "cb-legacy-duckdb",
            platform_id: "duckdb",
            platform: "DuckDB",
            short_id: "11111111",
            trust_label: "maintainer-run",
            funding: "unspecified",
            tuning_mode: "notuning",
            tuning_hash: null,
            execution_mode: "sql",
            run_date: "2026-12-03",
            is_ranking_eligible: true,
            has_display_timing: true,
            valid_query_count: 43,
            missing_query_count: 0,
            zero_timing_count: 0,
            display_exclusion_reason: null,
            comparison_exclusion_reason: null,
            ranking_exclusion_reason: null,
            power_score: null,
            throughput_at_size: null,
            stream_count: null,
            workload_revision: null,
            display_geomean_ms: 42,
            sample_geomean_ms: 42,
            cost_usd: null,
            primary_metric: "display_geomean_ms",
            primary_order: "asc",
            rank: 1,
            total_in_cohort: 2,
            cohort_ranked_count: 2,
            cohort_ranking_exclusion_reason: null,
            percentile_p50: 42,
            percentile_p90: 80,
            percentile_p95: 85,
            percentile_p99: 90,
            speedup_vs_best: 1,
            speedup_vs_slowest_in_cohort: 1.5,
          },
        ];
  }
  if (sql.includes("FROM bench.benchmark_matrix_cells")) {
    const isQ43 = params?.includes("q43-limit-10-offset-1000");
    return [
      {
        benchmark: "clickbench",
        scale_factor: 1,
        phase: "power",
        result_id: isQ43 ? "cb-q43-duckdb" : "cb-legacy-duckdb",
        platform_id: "duckdb",
        query_id: "Q43",
        display_ms: isQ43 ? 95 : 12,
        is_valid_display_timing: true,
        timing_exclusion_reason: null,
        stream_count: null,
        workload_revision: isQ43 ? "q43-limit-10-offset-1000" : null,
      },
    ];
  }
  if (sql.includes("FROM bench.result_phase_durations")) return [];
  if (sql.includes("FROM (SELECT r.*, d.arch") || sql.includes("FROM bench.results")) return [...MIXED_RESULTS, ...extraResults];
  return [];
}

beforeEach(() => {
  mockedQueryRows.mockReset();
  extraResults = [];
  clearDuckdbQueryCachesForTests();
  window.history.replaceState({}, "", "/results/clickbench/");
  mockedQueryRows.mockImplementation(async (sql: string, params?: unknown[]) => mockSnapshot(sql, params));
});

describe("BenchmarkIndex workload revision cohorts", () => {
  it("separates legacy and revised cohorts via the Workload selector and URL query parameter", async () => {
    render(<BenchmarkIndex benchmark="clickbench" />);

    const workloadSelect = await screen.findByTestId("benchmark-workload-filter");
    expect((workloadSelect as HTMLSelectElement).value).toBe("");
    await waitFor(() => {
      expect(screen.getByTestId("cohort-counts").textContent).toContain("1 published runs");
    });

    fireEvent.change(workloadSelect, { target: { value: "q43-limit-10-offset-1000" } });

    await waitFor(() => {
      expect(window.location.search).toContain("workload=q43-limit-10-offset-1000");
      expect(
        mockedQueryRows.mock.calls.some(
          ([sql, params]) =>
            String(sql).includes("FROM bench.benchmark_rankings") &&
            String(sql).includes("br.workload_revision = ?") &&
            Array.isArray(params) &&
            params.includes("q43-limit-10-offset-1000"),
        ),
      ).toBe(true);
    });
  });

  it("opens on the group with more platforms when a newer group has more runs of one platform", async () => {
    extraResults = ["in-memory", "streaming"].map((setting) => ({
      ...BASE_RESULT,
      result_id: `cb-q43-duckdb-${setting}`,
      platform: "DuckDB",
      platform_id: "duckdb",
      workload_revision: "q43-limit-10-offset-1000",
    }));
    render(<BenchmarkIndex benchmark="clickbench" />);

    const workloadSelect = await screen.findByTestId("benchmark-workload-filter");
    expect((workloadSelect as HTMLSelectElement).value).toBe("");
  });

  it("opens on the newer group once it has two platforms", async () => {
    extraResults = [
      {
        ...BASE_RESULT,
        result_id: "cb-q43-clickhouse",
        platform: "ClickHouse",
        platform_id: "clickhouse",
        workload_revision: "q43-limit-10-offset-1000",
      },
    ];
    render(<BenchmarkIndex benchmark="clickbench" />);

    const workloadSelect = await screen.findByTestId("benchmark-workload-filter");
    expect((workloadSelect as HTMLSelectElement).value).toBe("q43-limit-10-offset-1000");

    fireEvent.change(workloadSelect, { target: { value: "" } });

    await waitFor(() => expect(window.location.search).toContain("workload=default"));
    expect((workloadSelect as HTMLSelectElement).value).toBe("");
  });

  it("reads an explicit ?workload= query parameter on initial load", async () => {
    window.history.replaceState({}, "", "/results/clickbench/?sf=1&phase=power&workload=q43-limit-10-offset-1000");
    render(<BenchmarkIndex benchmark="clickbench" />);

    const workloadSelect = await screen.findByTestId("benchmark-workload-filter");
    expect((workloadSelect as HTMLSelectElement).value).toBe("q43-limit-10-offset-1000");
    await waitFor(() => {
      const rankingCalls = mockedQueryRows.mock.calls.filter(([sql]) =>
        String(sql).includes("FROM bench.benchmark_rankings br"),
      );
      expect(rankingCalls.length).toBeGreaterThan(0);
      expect(rankingCalls.every(([, params]) => Array.isArray(params) && params.includes("q43-limit-10-offset-1000"))).toBe(
        true,
      );
    });
  });
});
