import { render, screen, fireEvent, waitFor, within } from "@testing-library/preact";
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

const definitionSelect = async () =>
  (await screen.findByRole("combobox", { name: "Definition" })) as HTMLSelectElement;
const selectedLabel = (select: HTMLSelectElement) => select.selectedOptions[0]?.textContent;
const choose = (select: HTMLSelectElement, name: string) => {
  const option = within(select).getByRole("option", { name }) as HTMLOptionElement;
  fireEvent.change(select, { target: { value: option.value } });
};

describe("BenchmarkIndex workload revision cohorts", () => {
  it("separates legacy and revised cohorts via the Definition selector and URL query parameter", async () => {
    render(<BenchmarkIndex benchmark="clickbench" />);

    const select = await definitionSelect();
    expect(selectedLabel(select)).toBe("Default");
    await waitFor(() => {
      expect(screen.getByTestId("cohort-counts").textContent).toContain("1 published runs");
    });

    choose(select, "q43-limit-10-offset-1000");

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

    expect(selectedLabel(await definitionSelect())).toBe("Default");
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

    const select = await definitionSelect();
    expect(selectedLabel(select)).toBe("q43-limit-10-offset-1000");

    choose(select, "Default");

    await waitFor(() => expect(window.location.search).toContain("workload=default"));
    expect(selectedLabel(select)).toBe("Default");
    expect(window.location.search).not.toContain("money=");
  });

  it("reads an explicit ?workload= query parameter on initial load", async () => {
    window.history.replaceState({}, "", "/results/clickbench/?sf=1&phase=power&workload=q43-limit-10-offset-1000");
    render(<BenchmarkIndex benchmark="clickbench" />);

    expect(selectedLabel(await definitionSelect())).toBe("q43-limit-10-offset-1000");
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

describe("BenchmarkIndex definitions from workload revision and money storage", () => {
  const Q43 = "q43-limit-10-offset-1000";
  const FLOAT = "Floating-point money storage";
  type Run = [id: string, platform: string, revision: string | null, money?: "none" | "exact" | "float", sf?: number];
  const FOUR_DEFINITIONS: Run[] = [
    ["oe-duckdb", "DuckDB", null, "exact"],
    ["oe-sqlite", "SQLite", null, "exact"],
    ["oe-clickhouse", "ClickHouse", null, "none"],
    ["oe-polars", "Polars", null, "exact"],
    ["of-duckdb", "DuckDB", null, "float"],
    ["of-sqlite", "SQLite", null, "float"],
    ["qe-duckdb", "DuckDB", Q43, "exact"],
    ["qf-duckdb", "DuckDB", Q43, "float"],
    ["qf-sqlite", "SQLite", Q43, "float"],
  ];

  const serve = (runs: Run[]) => {
    const results = runs.map(([result_id, platform, workload_revision, money_arithmetic, scale_factor = 1]) => ({
      ...BASE_RESULT,
      result_id,
      platform,
      platform_id: platform.toLowerCase(),
      workload_revision,
      scale_factor,
      money_arithmetic,
    }));
    mockedQueryRows.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes("FROM bench.benchmark_rankings")) {
        const revision = params?.includes(Q43) ? Q43 : null;
        return results
          .filter((row) => row.workload_revision === revision && params?.includes(row.scale_factor))
          .map((row) => ({ ...row, phase: "power", short_id: row.result_id, stream_count: null }));
      }
      if (sql.includes("FROM bench.benchmark_matrix_cells")) return [];
      if (sql.includes("FROM bench.results") || sql.includes("FROM (SELECT r.*, d.arch")) return results;
      return mockSnapshot(sql, params);
    });
  };

  const open = async (query: string, runs = FOUR_DEFINITIONS) => {
    serve(runs);
    window.history.replaceState({}, "", `/results/clickbench/${query}`);
    render(<BenchmarkIndex benchmark="clickbench" />);
    return definitionSelect();
  };

  const expectRuns = async (ids: string[]) => {
    await waitFor(() => {
      const shown = FOUR_DEFINITIONS.map(([id]) => id).filter((id) => screen.queryByTestId(`list-${id}`));
      expect(shown).toEqual(ids);
      expect(screen.getByTestId("cohort-counts")).toHaveTextContent(`${ids.length} published runs`);
    });
  };

  it("offers one selector naming only what differs from the original", async () => {
    const select = await open("");

    expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Default",
      FLOAT,
      Q43,
      `${Q43} · ${FLOAT}`,
    ]);
    expect(screen.queryByRole("combobox", { name: "Workload" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Money storage shown in charts" })).toBeNull();
  });

  it("opens a bare link on the newest definition with enough platforms", async () => {
    const select = await open("");

    expect(selectedLabel(select)).toBe(`${Q43} · ${FLOAT}`);
    await expectRuns(["qf-duckdb", "qf-sqlite"]);
    expect(window.location.search).not.toContain("money=");
    expect(window.location.search).not.toContain("workload=");
  });

  it("writes both parameters when a definition is chosen", async () => {
    const select = await open("");

    choose(select, "Default");

    await expectRuns(["oe-duckdb", "oe-sqlite", "oe-clickhouse", "oe-polars"]);
    expect(window.location.search).toContain("workload=default");
    expect(window.location.search).toContain("money=exact");
  });

  it.each([
    ["money only", "?money=exact", "Default", ["oe-duckdb", "oe-sqlite", "oe-clickhouse", "oe-polars"]],
    ["money=none", "?money=none", "Default", ["oe-duckdb", "oe-sqlite", "oe-clickhouse", "oe-polars"]],
    ["workload only", `?workload=${Q43}`, `${Q43} · ${FLOAT}`, ["qf-duckdb", "qf-sqlite"]],
    ["both", "?money=float&workload=default", FLOAT, ["of-duckdb", "of-sqlite"]],
  ])("reads a link with %s", async (_name, query, label, runs) => {
    const select = await open(query);

    expect(selectedLabel(select)).toBe(label);
    await expectRuns(runs);
    expect(window.location.search).toBe(query);
  });

  it("ignores a parameter that matches no definition", async () => {
    const select = await open("?money=unknown&workload=default");

    expect(selectedLabel(select)).toBe("Default");
    await expectRuns(["oe-duckdb", "oe-sqlite", "oe-clickhouse", "oe-polars"]);
    expect(window.location.search).toContain("workload=default");
    expect(window.location.search).not.toContain("money=unknown");
  });

  it("offers revisions alone for a snapshot without money columns", async () => {
    const select = await open(`?money=float&workload=${Q43}`, [
      ["oe-duckdb", "DuckDB", null],
      ["qe-duckdb", "DuckDB", Q43],
    ]);

    expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual(["Default", Q43]);
    expect(selectedLabel(select)).toBe(Q43);
    await expectRuns(["qe-duckdb"]);

    choose(select, "Default");

    await expectRuns(["oe-duckdb"]);
    expect(window.location.search).toBe("?workload=default");
  });

  it("opens a money link at a scale holding that money without narrowing the scale options", async () => {
    serve([
      ["oe-duckdb", "DuckDB", null, "exact", 0.1],
      ["of-duckdb", "DuckDB", null, "float", 1],
    ]);
    window.history.replaceState({}, "", "/results/clickbench/?money=float");
    render(<BenchmarkIndex benchmark="clickbench" />);

    await expectRuns(["of-duckdb"]);
    const scale = screen.getByRole("combobox", { name: "Scale" });
    expect(within(scale).getAllByRole("option")).toHaveLength(2);
  });
});
