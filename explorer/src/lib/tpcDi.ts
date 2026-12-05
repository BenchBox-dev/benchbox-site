export const TPC_DI_RESULT_LABEL =
  "Derived from TPC-DI. Not an audited TPC result; not comparable to TPC Benchmark Results.";
export const SCALE_BELOW_TPC_MINIMUM_LABEL = "Scale below the TPC minimum";
export const TPC_DI_MINIMUM_SCALE = 3;
export const TPC_DI_METRIC_NAME = "TPC_DI_RPS";

export interface TpcDiPhaseRates {
  th: number | null;
  ti1: number | null;
  ti2: number | null;
}

export interface TpcDiMetrics extends TpcDiPhaseRates {
  tpc_di_rps: number | null;
}

export const TPC_DI_PHASE_ROWS: ReadonlyArray<{ key: keyof TpcDiPhaseRates; name: string; description: string }> = [
  { key: "th", name: "TH", description: "Historical load throughput" },
  { key: "ti1", name: "TI1", description: "First incremental update throughput" },
  { key: "ti2", name: "TI2", description: "Second incremental update throughput" },
];

export function isTpcDiBenchmark(benchmark: string | null | undefined): boolean {
  return (benchmark ?? "").replace(/[^A-Za-z0-9]/g, "").toLowerCase() === "tpcdi";
}

function positiveFinite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

export function tpcDiMetricsFromSummary(tpcMetrics: unknown): TpcDiMetrics | null {
  if (typeof tpcMetrics !== "object" || tpcMetrics === null || Array.isArray(tpcMetrics)) return null;
  const record = tpcMetrics as Record<string, unknown>;
  const metrics: TpcDiMetrics = {
    tpc_di_rps: positiveFinite(record.tpc_di_rps),
    th: positiveFinite(record.th),
    ti1: positiveFinite(record.ti1),
    ti2: positiveFinite(record.ti2),
  };
  return Object.values(metrics).every((value) => value === null) ? null : metrics;
}

export function tpcDiMetricsFromBundle(bundle: unknown): TpcDiMetrics | null {
  if (typeof bundle !== "object" || bundle === null) return null;
  const summary = (bundle as Record<string, unknown>).summary;
  if (typeof summary !== "object" || summary === null) return null;
  return tpcDiMetricsFromSummary((summary as Record<string, unknown>).tpc_metrics);
}

export function scaleBelowTpcMinimumLabels(benchmark: string | null | undefined, scaleFactor: number): string[] {
  return isTpcDiBenchmark(benchmark) && scaleFactor < TPC_DI_MINIMUM_SCALE ? [SCALE_BELOW_TPC_MINIMUM_LABEL] : [];
}
