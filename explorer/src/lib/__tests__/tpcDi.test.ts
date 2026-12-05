import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SCALE_BELOW_TPC_MINIMUM_LABEL,
  TPC_DI_RESULT_LABEL,
  isTpcDiBenchmark,
  scaleBelowTpcMinimumLabels,
  tpcDiMetricsFromBundle,
  tpcDiMetricsFromSummary,
} from "@/lib/tpcDi";
import { importLocalResultFile, parseLocalResultText } from "@/lib/localResult";

const fixturePath = resolve(import.meta.dirname, "../../../test-fixtures/local-preview/result-schema-2.10.json");
const fixtureText = readFileSync(fixturePath, "utf8");
const fixture = JSON.parse(fixtureText);

function withScale(scale: number): string {
  return JSON.stringify({ ...fixture, benchmark: { ...fixture.benchmark, scale_factor: scale } });
}

describe("TPC-DI metrics from the reopened SF3 bundle", () => {
  it("reads TPC_DI_RPS and the three phase throughputs from summary.tpc_metrics", () => {
    const recorded = fixture.summary.tpc_metrics;
    expect(tpcDiMetricsFromBundle(fixture)).toEqual({
      tpc_di_rps: recorded.tpc_di_rps,
      th: recorded.th,
      ti1: recorded.ti1,
      ti2: recorded.ti2,
    });
    expect(recorded.tpc_di_rps).toBeGreaterThan(0);
  });

  it("carries the derived-result label the display repeats", () => {
    expect(fixture.benchmark.tpcdi.label).toBe(TPC_DI_RESULT_LABEL);
  });

  it("keeps a metric that is missing or not a positive number unavailable", () => {
    expect(tpcDiMetricsFromSummary({ tpc_di_rps: 0, th: -1, ti1: Number.NaN, ti2: "5" })).toBeNull();
    expect(tpcDiMetricsFromSummary({ th: 12.5 })).toEqual({ tpc_di_rps: null, th: 12.5, ti1: null, ti2: null });
    expect(tpcDiMetricsFromSummary(null)).toBeNull();
    expect(tpcDiMetricsFromSummary([1, 2])).toBeNull();
    expect(tpcDiMetricsFromBundle({ summary: "none" })).toBeNull();
  });
});

describe("TPC-DI benchmark detection and the subscale label", () => {
  it.each(["tpcdi", "TPC-DI", "tpc_di", "TPCDI"])("recognises %s", (id) => {
    expect(isTpcDiBenchmark(id)).toBe(true);
  });

  it.each(["tpch", "tpcds", "tpcds_obt", "", null, undefined])("does not treat %j as TPC-DI", (id) => {
    expect(isTpcDiBenchmark(id)).toBe(false);
  });

  it.each([0.01, 0.1, 1, 2.9])("labels scale %s as below the TPC minimum", (scale) => {
    expect(scaleBelowTpcMinimumLabels("tpcdi", scale)).toEqual([SCALE_BELOW_TPC_MINIMUM_LABEL]);
  });

  it.each([3, 5, 10, 100])("does not label scale %s", (scale) => {
    expect(scaleBelowTpcMinimumLabels("tpcdi", scale)).toEqual([]);
  });

  it("leaves other benchmarks to the read model", () => {
    expect(scaleBelowTpcMinimumLabels("tpch", 0.01)).toEqual([]);
  });
});

describe("TPC-DI local preview", () => {
  it("previews the SF3 bundle with TPC_DI_RPS as the primary metric", async () => {
    const preview = await parseLocalResultText(fixtureText, "result-schema-2.10.json");
    const recorded = fixture.summary.tpc_metrics;

    expect(preview.primaryMetric).toBe("tpc_di_rps");
    expect(preview.detail).toMatchObject({
      benchmark: "tpcdi",
      scale_factor: 3,
      tpc_di_rps: recorded.tpc_di_rps,
      tpc_di_phase_rates: { th: recorded.th, ti1: recorded.ti1, ti2: recorded.ti2 },
      power_score: null,
    });
  });

  it("previews a constructed subscale bundle at its recorded scale", async () => {
    const preview = await parseLocalResultText(withScale(1));
    expect(preview.detail.scale_factor).toBe(1);
    expect(preview.primaryMetric).toBe("tpc_di_rps");
  });

  it("falls back to timings when the bundle records no metric", async () => {
    const withoutMetric = { ...fixture, summary: { ...fixture.summary, tpc_metrics: {} } };
    const preview = await parseLocalResultText(JSON.stringify(withoutMetric));
    expect(preview.primaryMetric).toBe("display_geomean_ms");
    expect(preview.detail.tpc_di_rps).toBeNull();
    expect(preview.detail.tpc_di_phase_rates).toBeNull();
  });

  it("opens the bundle from a file", async () => {
    const preview = await importLocalResultFile(new File([fixtureText], "tpcdi.json", { type: "application/json" }));
    expect(preview.detail.tpc_di_rps).toBe(fixture.summary.tpc_metrics.tpc_di_rps);
  });
});
