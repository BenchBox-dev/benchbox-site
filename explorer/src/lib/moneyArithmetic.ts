export interface MoneyArithmeticFields {
  money_arithmetic?: "none" | "exact" | "float" | "unknown" | null;
  money_float_exceptions?: string | null;
}

export type MoneyRankingClass = "exact" | "float" | "unknown";

const MONEY_RANKING_CLASSES: readonly MoneyRankingClass[] = ["exact", "float", "unknown"];

export function moneyRankingClass(state: MoneyArithmeticFields["money_arithmetic"]): MoneyRankingClass | null {
  if (!state) return null;
  return state === "none" ? "exact" : state;
}

export function moneyRankingClasses(rows: readonly MoneyArithmeticFields[]): MoneyRankingClass[] {
  const present = new Set(rows.map((row) => moneyRankingClass(row.money_arithmetic)));
  return MONEY_RANKING_CLASSES.filter((candidate) => present.has(candidate));
}

export function moneyStorageLabel(state: MoneyArithmeticFields["money_arithmetic"]): string | null {
  switch (state) {
    case "exact": return "Exact money storage";
    case "float": return "Floating-point money storage";
    case "unknown": return "Unverified money storage";
    case "none": return "No money columns";
    default: return null;
  }
}

const PRICE_SKETCH_OPERATIONS: Record<string, true> = {
  sketch_insert_kll_per_partition: true,
  sketch_query_kll_quantiles_merge: true,
  sketch_query_kll_quantiles_merge_k100: true,
  sketch_query_kll_quantiles_merge_k1000: true,
  sketch_req_insert_per_partition: true,
  sketch_req_query_quantile_merge: true,
};

export function hasMoneyFloatException(queryId: string, exceptions: string | null | undefined): boolean {
  if (!exceptions) return false;
  const canonical = (id: string) => id.trim().toLowerCase().replace(/^q(?=\d)/, "");
  const query = canonical(queryId);
  return exceptions.split(",").some((name) => {
    const exception = canonical(name);
    return exception === query ||
      (exception === "kll and req price quantile sketches" && Object.prototype.hasOwnProperty.call(PRICE_SKETCH_OPERATIONS, query));
  });
}
