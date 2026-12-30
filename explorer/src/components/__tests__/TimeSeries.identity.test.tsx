import { render, waitFor } from "@testing-library/preact";
import { describe, expect, it, vi } from "vitest";
import type { ChartHistoricalEntry } from "@/lib/chartRegistry";
import type { CorpusLabels } from "@/lib/corpusLabels";

const IDENTITIES: Record<string, string> = {
  "a-1": "engine v1.0.0",
  "a-2": "engine v1.0.0",
  "b-1": "engine v1.1.0",
  "b-2": "engine v1.1.0",
  "c-1": "engine^streaming v1.1.0",
  "c-2": "engine^streaming v1.1.0",
  "d-1": "engine v1.1.0",
  "d-2": "engine v1.1.0",
  "float-1": "engine v1.1.0",
  "float-2": "engine v1.1.0",
  "unknown-1": "engine v1.1.0",
  "unknown-2": "engine v1.1.0",
};

vi.mock("@/lib/corpusLabelQueries", () => ({
  loadCorpusLabels: vi.fn(async () =>
    new Map<string, CorpusLabels>(
      Object.entries(IDENTITIES).map(([resultId, identity]) => [
        resultId,
        {
          lanes: [],
          laneScores: [],
          sentences: [],
          comparisonIdentity: identity,
          comparisonVersion: identity.split(" v")[1]!,
          observedEngine: null,
          rowCounts: null,
          iteration: null,
        },
      ]),
    ),
  ),
}));

import { TimeSeries } from "@/components/TimeSeries";

function entry(resultId: string, runDate: string, ms: number): ChartHistoricalEntry {
  return {
    result_id: resultId,
    benchmark: "tpch",
    scale_factor: 1,
    platform: "Engine",
    platform_id: "engine",
    run_date: runDate,
    power_score: null,
    display_geomean_ms: ms,
  };
}

describe("TimeSeries keyed by comparison identity", () => {
  it("keeps otherwise identical same-day runs in their own money storage series", async () => {
    const { container } = render(
      <TimeSeries entries={[
        ...(["exact", "float", "unknown"] as const).flatMap((money_arithmetic) => {
          const id = money_arithmetic === "exact" ? "b" : money_arithmetic;
          return [
            { ...entry(`${id}-1`, "2026-04-01", 10), money_arithmetic },
            { ...entry(`${id}-2`, "2026-04-01", 11), money_arithmetic },
          ];
        }),
      ]} />,
    );
    await waitFor(() => {
      const series = [...container.querySelectorAll('[data-testid="time-series-series"]')];
      expect(series.map((node) => node.getAttribute("data-series"))).toEqual([
        "engine v1.1.0 · Exact money storage",
        "engine v1.1.0 · Floating-point money storage",
        "engine v1.1.0 · Unverified money storage",
      ]);
      expect(series.map((node) => node.querySelector("circle")?.getAttribute("data-run-count"))).toEqual(["2", "2", "2"]);
    });
  });

  it("draws one series per version and engine setting of a single platform", async () => {
    const { container } = render(
      <TimeSeries
        entries={[
          entry("a-1", "2026-03-01", 20),
          entry("a-2", "2026-03-02", 21),
          entry("b-1", "2026-04-01", 15),
          entry("b-2", "2026-04-01", 16),
          entry("c-1", "2026-04-01", 9),
          entry("c-2", "2026-04-02", 10),
          { ...entry("d-1", "2026-04-01", 5), tuning_mode: "tuned" },
          { ...entry("d-2", "2026-04-02", 6), tuning_mode: "tuned" },
        ]}
      />,
    );

    await waitFor(() => expect(container.querySelectorAll('[data-testid="time-series-series"]')).toHaveLength(4));
    const series = [...container.querySelectorAll('[data-testid="time-series-series"]')].map((node) => ({
      label: node.getAttribute("data-series"),
      counts: [...node.querySelectorAll("circle")].map((circle) => Number(circle.getAttribute("data-run-count"))),
    }));
    expect(series).toEqual([
      { label: "engine v1.0.0", counts: [1, 1] },
      { label: "engine v1.1.0", counts: [2] },
      { label: "engine^streaming v1.1.0", counts: [1, 1] },
      { label: "engine v1.1.0 · Tuned", counts: [1, 1] },
    ]);
  });
});
