import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { formatPrimaryMetric, primaryMetricLabel } from "@/lib/displayEligibility";
import { canonicalPhase } from "@/lib/displayLabels";
import { getBenchmarkRanking, getDetailResult, getPrimaryMetricForBenchmark, getResultDetailMetrics, listResults } from "@/lib/duckdbQueries";
import { buildReceipt } from "../src/lib/result-receipts.ts";
import { loadEmbedResult, loadEmbedResults, presentEmbedResult } from "@/lib/resultEmbed";
import { closeResultsSnapshot, openResultsSnapshot, queryRows } from "../src/lib/results-db.ts";
import { siteInputsPath } from "../src/lib/site-inputs.ts";

let resultIds: string[] = [];

beforeAll(async () => {
  await openResultsSnapshot(siteInputsPath("explorer", "results.duckdb"));
  resultIds = (await queryRows<{ result_id: string }>("SELECT result_id FROM bench.results ORDER BY result_id")).map((row) => row.result_id);
});

afterAll(() => closeResultsSnapshot());

describe("embed metric values match the Explorer for the same snapshot", () => {
  it("shows the primary metric exactly as the result detail page formats it, for every published result", async () => {
    expect(resultIds.length).toBeGreaterThan(0);
    for (const resultId of resultIds) {
      const detail = await getDetailResult(resultId);
      const metric = await getPrimaryMetricForBenchmark(detail!.benchmark, canonicalPhase(detail!.test_type));
      const embedded = await loadEmbedResult(resultId);
      expect(embedded.state).toBe("published");
      if (embedded.state !== "published") continue;
      expect(embedded.metric.id).toBe(metric);
      expect(embedded.metric.label).toBe(primaryMetricLabel(metric));
      expect(embedded.metric.text).toBe(formatPrimaryMetric(detail!, metric));
      expect(embedded.platform).toBe(detail!.platform);
      expect(embedded.ranked).toBe(detail!.ranking_exclusion_reason === null);
    }
  }, 120_000);

  it("shows the same metric text as the benchmark ranking table for ranked rows", async () => {
    const cohorts = await queryRows<{ benchmark: string; scale_factor: number; phase: string }>(
      "SELECT benchmark, scale_factor, phase FROM bench.benchmark_rankings GROUP BY ALL ORDER BY count(*) DESC LIMIT 1",
    );
    const cohort = cohorts[0]!;
    const rows = await getBenchmarkRanking(cohort.benchmark, cohort.scale_factor, cohort.phase);
    expect(rows.length).toBeGreaterThan(1);
    const tpcDiScores = new Map((await listResults()).map((result) => [result.result_id, result.tpc_di_rps ?? null]));
    for (const row of rows) {
      const embedded = await loadEmbedResult(row.result_id);
      if (embedded.state !== "published") throw new Error(`${row.result_id} was not published`);
      expect(embedded.metric.text).toBe(formatPrimaryMetric({ ...row, tpc_di_rps: tpcDiScores.get(row.result_id) ?? null }, embedded.metric.id));
    }
  });

  it("loads several results in the order requested", async () => {
    const wanted = [resultIds[3]!, resultIds[1]!];
    expect((await loadEmbedResults(wanted)).map((result) => result.resultId)).toEqual(wanted);
  });
});

describe("TPC-DI results", () => {
  it("shows the recorded TPC-DI score from the lane scores, which the wide metrics row does not carry", async () => {
    const row = await getResultDetailMetrics(resultIds[0]!);
    const embedded = presentEmbedResult(row!.result_id, { ...row!, benchmark: "tpcdi", power_score: null }, "tpc_di_rps", undefined, 4280);
    if (embedded.state !== "published") throw new Error("expected a published result");
    expect(embedded.metric.text).toBe("4,280");
  });
});

describe("withdrawn results", () => {
  it("renders an id that the published snapshot does not contain as withdrawn", async () => {
    expect(await loadEmbedResult("tpch-duckdb-sf1.0-20200101-00000000")).toEqual({
      state: "withdrawn",
      resultId: "tpch-duckdb-sf1.0-20200101-00000000",
      cause: "absent",
    });
  });

  it("renders a result whose visibility is not public as withdrawn, and never as published", async () => {
    const row = await getResultDetailMetrics(resultIds[0]!);
    for (const visibility of ["internal", "local-preview"]) {
      expect(presentEmbedResult(row!.result_id, { ...row!, visibility }, "power_score")).toEqual({
        state: "withdrawn",
        resultId: row!.result_id,
        cause: "not-public",
      });
    }
    expect(presentEmbedResult(row!.result_id, row!, "power_score").state).toBe("published");
  });
});

describe("origin label", () => {
  const cases: [string | undefined, string, string][] = [
    [undefined, "community-submission", "Origin not recorded"],
    ["ci", "maintainer-run", "Produced by CI"],
    ["manual", "community-submission", "Community submission"],
    ["manual", "vendor-supplied", "Vendor submission"],
    ["manual", "maintainer-run", "Submitted by maintainer"],
  ];

  it.each(cases)("shows the same label on the embed and the result page for producer %s with trust label %s", async (producer, trustLabel, expected) => {
    const row = { ...(await getResultDetailMetrics(resultIds[0]!))!, trust_label: trustLabel };
    const embedded = presentEmbedResult(row.result_id, row, "power_score", undefined, null, producer);
    if (embedded.state !== "published") throw new Error("expected a published result");
    const receipt = buildReceipt(row, "power_score", { snapshotSha256: "0".repeat(64), snapshotDate: "2026-12-11", accessedOn: "2026-12-11" }, {}, undefined, producer);
    const origin = receipt.sections.flatMap((section) => section.rows).find((entry) => entry.label === "Origin");
    expect(embedded.origin).toBe(expected);
    expect(origin?.value).toBe(expected);
  });
});
