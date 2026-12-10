import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({
  queryRows: vi.fn(),
}));

import { queryRows } from "@/db";
import {
  clearDuckdbQueryCachesForTests,
  getBenchmarkMatrixCells,
  getBenchmarkRanking,
  getBenchmarkSummaryFromDuckDB,
  listSpecSequenceResultIds,
} from "@/lib/duckdbQueries";
import { isSpecSequenceCohortKey, parsePowerSequence, withSpecSequenceLabel } from "@/lib/powerSequence";

const mockedQueryRows = vi.mocked(queryRows);

type Row = { result_id: string; platform_id: string; query_id: string; power_sequence?: string | null };

const ROWS: Row[] = [
  { result_id: "warm-1", platform_id: "duckdb", query_id: "Q1", power_sequence: null },
  { result_id: "spec-1", platform_id: "duckdb", query_id: "Q1", power_sequence: "spec-sequence" },
];

function readModel(version: 21 | 22) {
  mockedQueryRows.mockImplementation(async (sql: string, params?: unknown[]) => {
    const hasColumn = version >= 22;
    if (sql.includes("power_sequence") && !hasColumn) {
      throw new Error('Binder Error: Referenced column "power_sequence" not found in FROM clause!');
    }
    if (!sql.includes("bench.benchmark_rankings") && !sql.includes("bench.benchmark_matrix_cells")) return [];
    const bound = (params ?? []).filter((value) => value === "spec-sequence");
    return ROWS.filter((row) => {
      if (sql.includes("power_sequence IS NOT NULL")) return row.power_sequence != null;
      if (sql.includes("power_sequence IS NULL")) return row.power_sequence == null;
      if (sql.includes("power_sequence = ?")) return row.power_sequence === bound[0];
      return true;
    }).map((row) => ({ ...row }));
  });
}

beforeEach(() => {
  mockedQueryRows.mockReset();
  clearDuckdbQueryCachesForTests();
});

describe("spec-sequence cohorts in the benchmark queries", () => {
  it("keeps spec-sequence rows out of the default ranking and matrix", async () => {
    readModel(22);
    const ranking = await getBenchmarkRanking("tpch", 1, "power");
    const cells = await getBenchmarkMatrixCells("tpch", 1, "power");
    expect(ranking.map((row) => row.result_id)).toEqual(["warm-1"]);
    expect(cells.map((row) => row.result_id)).toEqual(["warm-1"]);
  });

  it("returns only spec-sequence rows when the sequence is requested", async () => {
    readModel(22);
    const ranking = await getBenchmarkRanking("tpch", 1, "power", null, "spec-sequence");
    const cells = await getBenchmarkMatrixCells("tpch", 1, "power", null, "spec-sequence");
    expect(ranking.map((row) => row.result_id)).toEqual(["spec-1"]);
    expect(cells.map((row) => row.result_id)).toEqual(["spec-1"]);
  });

  it("caches warm and spec-sequence summaries separately", async () => {
    readModel(22);
    const summary = async (sequence: "spec-sequence" | null) =>
      getBenchmarkSummaryFromDuckDB("tpch", 1, "power", null, sequence);
    await summary(null);
    await summary("spec-sequence");
    const rankingCalls = mockedQueryRows.mock.calls.filter(([sql]) => sql.includes("FROM bench.benchmark_rankings"));
    expect(rankingCalls).toHaveLength(2);
  });

  it("still returns warm rows from a read model 21 snapshot without the column", async () => {
    readModel(21);
    const ranking = await getBenchmarkRanking("tpch", 1, "power");
    const cells = await getBenchmarkMatrixCells("tpch", 1, "power");
    expect(ranking.map((row) => row.result_id)).toEqual(["warm-1", "spec-1"]);
    expect(cells.map((row) => row.result_id)).toEqual(["warm-1", "spec-1"]);
    expect(await getBenchmarkRanking("tpch", 1, "power", null, "spec-sequence")).toEqual([]);
    expect(await listSpecSequenceResultIds("tpch")).toEqual([]);
  });

  it("lists the spec-sequence result ids of a benchmark", async () => {
    readModel(22);
    expect(await listSpecSequenceResultIds("tpch")).toEqual(["spec-1"]);
  });

  it("guards spec-sequence id lookup with the warm snapshot CTE and filters sentinel null rows", async () => {
    mockedQueryRows.mockResolvedValueOnce([{ result_id: null }]);
    expect(await listSpecSequenceResultIds("ssb")).toEqual([]);
    const [sql] = mockedQueryRows.mock.calls[0] ?? [];
    expect(sql).toContain("LEFT JOIN matches ON TRUE");
    expect(sql).toContain("snapshot.metrics_count = snapshot.results_count");
  });
});

describe("power sequence helpers", () => {
  it("recognizes the spec-sequence cohort key suffixes of both cohort kinds", () => {
    expect(isSpecSequenceCohortKey("tpch/sf1/power/spec-sequence")).toBe(true);
    expect(isSpecSequenceCohortKey("tpch-sf1-power-spec-sequence")).toBe(true);
    expect(isSpecSequenceCohortKey("tpch/sf1/power")).toBe(false);
  });

  it("only accepts the spec-sequence URL value", () => {
    expect(parsePowerSequence("spec-sequence")).toBe("spec-sequence");
    expect(parsePowerSequence("warm")).toBeNull();
    expect(parsePowerSequence(null)).toBeNull();
  });

  it("labels a cohort once", () => {
    expect(withSpecSequenceLabel("TPC-H SF1 Power")).toBe("TPC-H SF1 Power (spec sequence)");
    expect(withSpecSequenceLabel("TPC-H SF1 Power (spec sequence)")).toBe("TPC-H SF1 Power (spec sequence)");
  });
});
