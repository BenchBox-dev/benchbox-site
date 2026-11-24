import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CORPUS_COLUMNS, CorpusLabelError, corpusLabelTexts, parseCorpusLabels } from "@/lib/corpusLabels";

const FIXTURE_DIR = resolve(process.cwd(), "test-fixtures", "next-read-model");

interface Contract {
  read_model_version: number;
  tables: { results: { added_columns: { name: string }[] } };
  rows: {
    results: Record<string, unknown>[];
    result_lane_scores: { result_id: string; lane: string; score: number | null }[];
  };
}

const contract = JSON.parse(readFileSync(resolve(FIXTURE_DIR, "next_read_model_contract.json"), "utf8")) as Contract;

function exampleRow(resultId: string): Record<string, unknown> {
  const row = contract.rows.results.find((candidate) => candidate.result_id === resultId);
  if (!row) throw new Error(`the contract fixture has no row ${resultId}`);
  return row;
}

function exampleScores(resultId: string) {
  return contract.rows.result_lane_scores.filter((score) => score.result_id === resultId).map(({ lane, score }) => ({ lane, score }));
}

describe("next read-model contract fixture", () => {
  it("is the version this site accepts as its newest", () => {
    expect(contract.read_model_version).toBe(21);
  });

  it("is the copy its provenance hashes, with the amendment it names", () => {
    const provenance = JSON.parse(readFileSync(resolve(FIXTURE_DIR, "provenance.json"), "utf8")) as { sha256: string; core_commit: string };
    expect(createHash("sha256").update(readFileSync(resolve(FIXTURE_DIR, "next_read_model_contract.json"))).digest("hex")).toBe(
      provenance.sha256,
    );
    expect(provenance.core_commit).toMatch(/^[0-9a-f]{10,40}$/);
  });

  it("keys identity medians by tuning mode", () => {
    const fixture = JSON.parse(readFileSync(resolve(FIXTURE_DIR, "next_read_model_contract.json"), "utf8")) as {
      tables: { identity_medians: { primary_key: string[]; columns: (FixtureColumn & { type: string; nullable: boolean })[] } };
      rows: { identity_medians: Record<string, unknown>[]; benchmark_rankings: Record<string, unknown>[] };
    };
    const medians = fixture.tables.identity_medians;
    expect(medians.primary_key).toEqual(["cohort_key", "lane", "variant_id", "tuning_mode", "comparison_version"]);
    const names = medians.columns.map((column) => column.name);
    expect(names[names.indexOf("variant_id") + 1]).toBe("tuning_mode");
    expect(medians.columns.find((column) => column.name === "tuning_mode")).toMatchObject({ type: "VARCHAR", nullable: false });
    const key = (row: Record<string, unknown>) => medians.primary_key.map((column) => String(row[column])).join("|");
    const keys = fixture.rows.identity_medians.map(key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const row of fixture.rows.benchmark_rankings) {
      expect(typeof row.tuning_mode).toBe("string");
      expect(keys).toContain(key(row));
    }
  });

  it("adds every column the site reads", () => {
    const added = contract.tables.results.added_columns.map((column) => column.name);
    for (const column of CORPUS_COLUMNS) expect(added).toContain(column);
  });

  it("parses every example row with its lane scores", () => {
    for (const row of contract.rows.results) expect(() => parseCorpusLabels(row, exampleScores(String(row.result_id)))).not.toThrow();
  });
});

describe("parseCorpusLabels", () => {
  it("keeps the lanes and their scores in the order the rule lists them", () => {
    const labels = parseCorpusLabels(exampleRow("example-version-not-recorded"), exampleScores("example-version-not-recorded").reverse());
    expect(labels.lanes).toEqual(["power_only", "throughput"]);
    expect(labels.laneScores).toEqual([
      { lane: "power_only", score: 310.25 },
      { lane: "throughput", score: 2210.0 },
    ]);
  });

  it("carries the comparison version and the engine that ran as recorded", () => {
    expect(parseCorpusLabels(exampleRow("example-ranked-release"))).toMatchObject({ comparisonVersion: "1.2.0", observedEngine: "example-engine" });
    expect(parseCorpusLabels(exampleRow("example-version-not-recorded"))).toMatchObject({
      comparisonVersion: "version not recorded",
      observedEngine: null,
    });
  });
});

describe("corpusLabelTexts", () => {
  it("lists the derived wording, the class in words, the row-count label and the iteration label in order", () => {
    expect(corpusLabelTexts(parseCorpusLabels(exampleRow("example-pre-release")))).toEqual([
      "Derived from TPC-H. These results do not comply with the TPC-H Specification and must not be compared with official TPC-H results.",
      "Power test only",
      "Row counts not checked",
      "Single iteration",
    ]);
  });

  it("leaves out the labels a result does not carry", () => {
    expect(corpusLabelTexts(parseCorpusLabels(exampleRow("example-ranked-release")))).toEqual([
      "Derived from TPC-H. These results do not comply with the TPC-H Specification and must not be compared with official TPC-H results.",
      "Power test only",
    ]);
    expect(corpusLabelTexts(parseCorpusLabels(exampleRow("example-version-not-recorded")))).toEqual([
      "Derived from TPC-DS. These results do not comply with the TPC-DS Specification and must not be compared with official TPC-DS results.",
      "Partial run: not every required phase ran",
      "Row counts not checked",
    ]);
  });

  it("returns nothing for a result without labels", () => {
    expect(corpusLabelTexts(undefined)).toEqual([]);
  });

  it("does not repeat a sentence the rule already wrote", () => {
    const row = { ...exampleRow("example-pre-release"), corpus_labels: JSON.stringify(["Row counts not checked"]) };
    expect(corpusLabelTexts(parseCorpusLabels(row)).filter((text) => text === "Row counts not checked")).toHaveLength(1);
  });
});

describe("parseCorpusLabels refuses what the contract forbids", () => {
  const valid = exampleRow("example-pre-release");

  it.each([
    ["lanes that are not JSON", { corpus_lanes: "power_only" }],
    ["lanes that are not an array", { corpus_lanes: '{"a":1}' }],
    ["an empty lane", { corpus_lanes: '[""]' }],
    ["labels that are not an array", { corpus_labels: '"Power test only"' }],
    ["an empty label sentence", { corpus_labels: '[""]' }],
    ["a non-text label sentence", { corpus_labels: "[1]" }],
    ["a missing comparison version", { comparison_version: null }],
    ["a blank observed engine", { observed_engine: " " }],
    ["a blank row-count label", { row_count_evidence_label: " " }],
    ["a blank iteration label", { iteration_label: "" }],
  ])("%s", (_, override) => {
    expect(() => parseCorpusLabels({ ...valid, ...override })).toThrow(CorpusLabelError);
  });
});
