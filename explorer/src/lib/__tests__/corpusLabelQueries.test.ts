import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({
  queryRows: vi.fn(),
}));

import { queryRows } from "@/db";
import { loadCorpusLabels } from "@/lib/corpusLabelQueries";
import { clearDuckdbQueryCachesForTests } from "@/lib/duckdbQueries";

const mockedQueryRows = vi.mocked(queryRows);

const LABELLED_ROW = {
  result_id: "r-1",
  corpus_class: "power_only",
  corpus_lanes: '["power_only"]',
  corpus_labels: '["Derived from TPC-H, not an official TPC result", "Power test only"]',
  comparison_identity: "example-engine v1.2.0",
  comparison_version: "1.2.0",
  observed_engine: null,
  row_count_evidence_label: "row counts not checked",
  iteration_label: "single iteration",
};

function answer(byTable: { metadata: unknown[]; results?: unknown[]; scores?: unknown[] }) {
  mockedQueryRows.mockImplementation(async (sql: string) => {
    if (sql.includes("bench.metadata")) return byTable.metadata;
    if (sql.includes("bench.result_lane_scores")) return byTable.scores ?? [];
    if (sql.includes("bench.results")) return byTable.results ?? [];
    throw new Error(`unexpected query ${sql}`);
  });
}

beforeEach(() => {
  mockedQueryRows.mockReset();
  clearDuckdbQueryCachesForTests();
});

describe("loadCorpusLabels", () => {
  it("reads nothing more from a snapshot older than read-model 21", async () => {
    answer({ metadata: [{ read_model_version: 20 }] });
    expect((await loadCorpusLabels()).size).toBe(0);
    expect(mockedQueryRows).toHaveBeenCalledTimes(1);
  });

  it("parses the labels and lane scores of every result", async () => {
    answer({
      metadata: [{ read_model_version: 21 }],
      results: [LABELLED_ROW],
      scores: [{ result_id: "r-1", lane: "power_only", score: 1520.5 }],
    });
    const labels = await loadCorpusLabels();
    expect(labels.get("r-1")?.laneScores).toEqual([{ lane: "power_only", score: 1520.5 }]);
    expect(labels.get("r-1")?.iteration).toBe("single iteration");
  });

  it("refuses a read-model 21 snapshot whose results table lacks the columns", async () => {
    mockedQueryRows.mockImplementation(async (sql: string) => {
      if (sql.includes("bench.metadata")) return [{ read_model_version: 21 }];
      throw new Error('Binder Error: Referenced column "corpus_lanes" not found');
    });
    await expect(loadCorpusLabels()).rejects.toThrow(/corpus_lanes/);
  });

  it("refuses a row the contract forbids", async () => {
    answer({ metadata: [{ read_model_version: 21 }], results: [{ ...LABELLED_ROW, corpus_lanes: "power_only" }] });
    await expect(loadCorpusLabels()).rejects.toThrow(/corpus_lanes/);
  });
});
