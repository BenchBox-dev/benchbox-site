const DERIVED_TPC_NAMES: Record<string, string> = { tpch: "TPC-H", tpcds: "TPC-DS" };

export function derivedTpcName(benchmark: string | null | undefined): string | null {
  return DERIVED_TPC_NAMES[(benchmark ?? "").toLowerCase().replace(/[^a-z0-9]/g, "")] ?? null;
}

export function derivedResultsDisclaimer(benchmarkName: string): string {
  return (
    `Derived from ${benchmarkName}. These results do not comply with the ${benchmarkName} Specification ` +
    `and must not be compared with official ${benchmarkName} results.`
  );
}
