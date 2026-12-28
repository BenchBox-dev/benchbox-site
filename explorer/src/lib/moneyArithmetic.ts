export interface MoneyArithmeticFields {
  money_arithmetic?: "none" | "exact" | "float" | "unknown" | null;
  money_float_exceptions?: string | null;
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

export function hasMoneyFloatException(queryId: string, exceptions: string | null | undefined): boolean {
  if (!exceptions) return false;
  const canonical = (id: string) => id.trim().toLowerCase().replace(/^q(?=\d)/, "");
  const query = canonical(queryId);
  return exceptions.split(",").some((name) => canonical(name) === query);
}
