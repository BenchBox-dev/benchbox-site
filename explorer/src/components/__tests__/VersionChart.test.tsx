import { render, within } from "@testing-library/preact";
import { describe, expect, it } from "vitest";
import { VersionChart } from "@/components/VersionChart";
import { VERSION_CHART_HEIGHT, VERSION_CHART_WIDTH, versionChartLabelsRendered } from "@/lib/versionChartFrame";
import type { IdentityMedian } from "@/lib/identityMedians";

function median(variantId: string, variantLabel: string, version: string, score: number | null, overrides: Partial<IdentityMedian> = {}): IdentityMedian {
  return {
    cohort_key: "ssb/sf10/power",
    leaderboard_cohort_key: "ssb-sf10-power",
    benchmark: "ssb",
    scale_factor: 10,
    phase: "power",
    stream_count: null,
    lane: "own",
    platform_id: "engine",
    platform: "Engine",
    variant_id: variantId,
    variant_label: variantLabel,
    tuning_mode: "notuning",
    comparison_version: version,
    version_is_release: true,
    run_count: score === null ? 0 : 3,
    median_score: score,
    spread: score === null ? null : 0.05,
    is_leaderboard_version: version === "1.1.0",
    rank: null,
    total_in_cohort: 3,
    ranking_exclusion_reason: version === "1.1.0" ? null : "not_leaderboard_version",
    primary_metric: "display_geomean_ms",
    runs: [],
    ...overrides,
  };
}

const MATRIX = [
  median("engine", "Engine", "1.1.0", 40),
  median("engine", "Engine", "1.0.0", 50),
  median("engine^streaming", "Engine (streaming)", "1.0.0", 30),
  median("engine^streaming", "Engine (streaming)", "1.1.0", 25),
  median("engine^gpu", "Engine (GPU)", "1.0.0", 20),
  median("engine^gpu", "Engine (GPU)", "1.1.0", 15),
];

const LABELS = ["Row counts not checked", "Single iteration"];

function renderChart(medians: IdentityMedian[]) {
  return render(<VersionChart title="Engine by version" subtitle="SSB · SF 10 · power" labels={LABELS} metric="display_geomean_ms" medians={medians} />);
}

describe("VersionChart", () => {
  it("draws one line per engine setting across the versions in version order", () => {
    const { getByTestId } = renderChart(MATRIX);
    const chart = getByTestId("version-chart");
    const series = within(chart).getAllByTestId("version-chart-series");

    expect(series.map((node) => node.getAttribute("data-series"))).toEqual(["Engine", "Engine (streaming)", "Engine (GPU)"]);
    for (const line of series) {
      expect(line.querySelector("path")).not.toBeNull();
      expect([...line.querySelectorAll("circle")].map((point) => point.getAttribute("data-version"))).toEqual(["1.0.0", "1.1.0"]);
    }
    expect(within(chart).getAllByTestId("version-chart-version").map((node) => node.textContent)).toEqual(["1.0.0", "1.1.0"]);
  });

  it("does not join the tuned and untuned scores into one version line", () => {
    const rows = MATRIX.slice(0, 2);
    const { getByTestId } = renderChart([...rows, ...rows.map((row) => ({ ...row, tuning_mode: "tuned" }))]);
    const series = within(getByTestId("version-chart")).getAllByTestId("version-chart-series");
    expect(series.map((line) => [line.getAttribute("data-series"), line.querySelectorAll("circle").length])).toEqual([
      ["Engine", 2],
      ["Engine · Tuned", 2],
    ]);
  });

  it("keeps the title, the class labels and the legend inside the fixed-size figure", () => {
    const { getByTestId } = renderChart(MATRIX);
    const chart = getByTestId("version-chart");

    expect(chart.style.width).toBe(`${VERSION_CHART_WIDTH}px`);
    expect(chart.style.height).toBe(`${VERSION_CHART_HEIGHT}px`);
    expect(within(chart).getByTestId("version-chart-labels").textContent).toBe("Row counts not checked · Single iteration");
    expect(within(chart).getAllByTestId("version-chart-legend-item").map((item) => item.textContent)).toEqual([
      "Engine",
      "Engine (streaming)",
      "Engine (GPU)",
    ]);
    expect(within(chart).getByText("Engine by version")).toBeTruthy();
  });

  it("reports how many class labels the chart was given", () => {
    expect(renderChart(MATRIX).getByTestId("version-chart").getAttribute("data-label-count")).toBe(String(LABELS.length));
  });

  it("accepts an empty label group only for a chart without class labels", () => {
    expect(versionChartLabelsRendered(0, "")).toBe(true);
    expect(versionChartLabelsRendered(2, "Row counts not checked · Single iteration")).toBe(true);
    expect(versionChartLabelsRendered(2, "")).toBe(false);
  });

  it("marks pre-release builds and leaves out a version without a ranked run", () => {
    const { getByTestId } = renderChart([
      median("engine", "Engine", "1.0.0", 50),
      median("engine", "Engine", "1.1.0", null),
      median("engine", "Engine", "1.2.0.dev3", 35, { version_is_release: false }),
    ]);
    const chart = getByTestId("version-chart");
    const points = within(chart).getAllByTestId("version-chart-point");

    expect(points.map((point) => point.getAttribute("data-version"))).toEqual(["1.0.0", "1.2.0.dev3"]);
    expect(points[1]?.getAttribute("fill")).toBe("var(--bb-surface-data)");
    expect(within(chart).getByText("Hollow point: pre-release build")).toBeTruthy();
  });
});
