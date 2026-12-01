export function isDerivedPowerScore(source: string | null | undefined): boolean {
  return source === "derived_from_timings";
}

export const DERIVED_POWER_NOTE =
  "Derived: this run stored no Power@Size, so it is computed from the exported query timings with the same formula.";
