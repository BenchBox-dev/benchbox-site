import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({
  queryRows: vi.fn(),
}));

import { queryRows } from "@/db";
import {
  clearDuckdbQueryCachesForTests,
  getPlatformIndexRows,
  getPrimaryMetricForBenchmark,
  getTpcDiScores,
  listResults,
} from "@/lib/duckdbQueries";
import { formatPrimaryMetric, normalizePrimaryMetric, phaseScoreValue, primaryMetricLabel } from "@/lib/displayEligibility";

const mockedQueryRows = vi.mocked(queryRows);

const SCORES = [
  { result_id: "di-1", score: 3017 },
  { result_id: "di-2", score: 2500.5 },
];

function answer(rows: Record<string, unknown>[]) {
  mockedQueryRows.mockImplementation(async (sql: string) => {
    if (sql.includes("bench.result_lane_scores")) return SCORES;
    if (sql.includes("bench.results")) return rows;
    throw new Error(`unexpected query ${sql}`);
  });
}

beforeEach(() => {
  mockedQueryRows.mockReset();
  clearDuckdbQueryCachesForTests();
});

describe("TPC_DI_RPS from the lane scores", () => {
  it("maps each result to its score", async () => {
    answer([]);
    const scores = await getTpcDiScores();
    expect(scores.get("di-1")).toBe(3017);
    expect(scores.get("di-2")).toBe(2500.5);
    expect(mockedQueryRows.mock.calls[0]?.[0]).toContain("score_source = 'tpc_di_rps'");
  });

  it("has no scores in a snapshot without the lane score table", async () => {
    mockedQueryRows.mockRejectedValue(new Error("Catalog Error: Table with name result_lane_scores does not exist!"));
    expect((await getTpcDiScores()).size).toBe(0);
  });

  it("does not hide other failures", async () => {
    mockedQueryRows.mockRejectedValue(new Error("IO Error: snapshot unreadable"));
    await expect(getTpcDiScores()).rejects.toThrow("snapshot unreadable");
  });
});

describe("result lists", () => {
  it("add TPC_DI_RPS to TPC-DI rows and leave other rows alone", async () => {
    answer([
      { result_id: "di-1", benchmark: "tpcdi", power_score: null },
      { result_id: "h-1", benchmark: "tpch", power_score: 1200 },
    ]);
    const rows = await listResults();
    expect(rows[0]).toMatchObject({ result_id: "di-1", tpc_di_rps: 3017 });
    expect(rows[1]).not.toHaveProperty("tpc_di_rps");
  });

  it("do not read lane scores when no TPC-DI row is listed", async () => {
    answer([{ result_id: "h-1", benchmark: "tpch", power_score: 1200 }]);
    await listResults();
    expect(mockedQueryRows.mock.calls.some(([sql]) => sql.includes("result_lane_scores"))).toBe(false);
  });

  it("leave a TPC-DI row without a lane score unavailable", async () => {
    answer([{ result_id: "di-3", benchmark: "tpcdi", power_score: null }]);
    const [row] = await listResults();
    expect(row?.tpc_di_rps).toBeNull();
    expect(phaseScoreValue({ ...row!, power_score: null })).toBeNull();
  });
});

describe("platform index rows", () => {
  it("carry TPC_DI_RPS for TPC-DI rows", async () => {
    mockedQueryRows.mockImplementation(async (sql: string) => {
      if (sql.includes("bench.result_lane_scores")) return SCORES;
      return [
        { result_id: "di-1", benchmark: "tpcdi", phase: "power", power_score: null },
        { result_id: "h-1", benchmark: "tpch", phase: "power", power_score: 1200 },
      ];
    });
    const rows = await getPlatformIndexRows();
    expect(phaseScoreValue(rows[0]!)).toBe(3017);
    expect(phaseScoreValue(rows[1]!)).toBe(1200);
  });
});

describe("TPC_DI_RPS as the primary metric", () => {
  it("is what the ranking of a TPC-DI cohort names", async () => {
    mockedQueryRows.mockResolvedValue([{ phase: "power", primary_metric: "tpc_di_rps" }]);
    expect(await getPrimaryMetricForBenchmark("tpcdi", "power")).toBe("tpc_di_rps");
  });

  it("is named and formatted as TPC_DI_RPS", () => {
    expect(normalizePrimaryMetric("tpc_di_rps")).toBe("tpc_di_rps");
    expect(primaryMetricLabel("tpc_di_rps")).toBe("TPC_DI_RPS");
    expect(formatPrimaryMetric({ power_score: null, display_geomean_ms: 1300, tpc_di_rps: 3017 }, "tpc_di_rps")).toBe("3,017");
  });

  it("shows as the phase score of a TPC-DI list row", () => {
    expect(phaseScoreValue({ test_type: "power", power_score: null, tpc_di_rps: 3017 })).toBe(3017);
    expect(phaseScoreValue({ test_type: "power", power_score: 1200, tpc_di_rps: null })).toBe(1200);
  });
});
