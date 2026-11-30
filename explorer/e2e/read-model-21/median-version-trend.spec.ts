import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { openAnalysisCard, waitForDataElement, waitForShell } from "../support/fixtures";

const INPUTS = process.env.SITE_INPUTS ?? resolve(process.cwd(), "..", ".site-inputs");
const ASSIGNMENTS_FILE = resolve(INPUTS, "read-model-assignments.json");

interface VersionMatrix {
  platformId: string;
  cohortKey: string;
  leaderboardCohortKey: string;
  ranks: Record<string, number>;
  settings: string[];
  versions: string[];
  runs: { resultId: string; variantId: string; version: string; runDate: string }[];
}

interface BelowMinimum {
  variantId: string;
  label: string;
  leaderboardCohortKey: string;
  resultId: string;
}

interface Assignments {
  fixtureVersionMatrix?: VersionMatrix;
  fixtureBelowMinimum?: BelowMinimum;
}

const assignments: Assignments | null = existsSync(ASSIGNMENTS_FILE)
  ? (JSON.parse(readFileSync(ASSIGNMENTS_FILE, "utf8")) as Assignments)
  : null;
const matrix = assignments?.fixtureVersionMatrix ?? null;
const belowMinimum = assignments?.fixtureBelowMinimum ?? null;
const BELOW_MINIMUM_REASON = "Fewer than two engine settings have a median in this ranking, so none is ranked.";

function newestRuns(m: VersionMatrix, variantId: string): string[] {
  const newest = m.versions.at(-1);
  return m.runs.filter((run) => run.variantId === variantId && run.version === newest).map((run) => run.resultId);
}

function sameDayRuns(m: VersionMatrix): string[] {
  const byIdentityDay = new Map<string, string[]>();
  for (const run of m.runs) {
    const key = `${run.variantId} ${run.version} ${run.runDate}`;
    byIdentityDay.set(key, [...(byIdentityDay.get(key) ?? []), run.resultId]);
  }
  return [...byIdentityDay.values()].find((ids) => ids.length > 1) ?? [];
}

test.describe("median rows, version view and trend by identity", () => {
  test.skip(matrix === null, "needs the read-model 21 inputs from scripts/stage-read-model-inputs.mjs");

  test("the leaderboard gives each engine setting one median row with its run count, spread and every run", async ({ page }) => {
    const m = matrix!;
    await page.goto("/results/compare/?benchmark=tpch&sf=0.01&phase=power");
    await waitForShell(page);
    await page.getByRole("radio", { name: "Ranks" }).click();
    const variants = [...new Set(m.runs.map((run) => run.variantId))];
    expect(variants).toHaveLength(3);
    for (const variant of variants) {
      const summary = page.getByTestId(`meta-median-${variant}-${m.leaderboardCohortKey}`);
      await waitForDataElement(page, summary);
      const runs = newestRuns(m, variant);
      await expect(summary).toHaveText(
        runs.length === 1 ? "1 ranked run" : new RegExp(`^median of ${runs.length} ranked runs · spread \\d+%$`),
      );
      await expect(page.getByRole("gridcell").filter({ has: summary })).toContainText(`${m.ranks[variant]}/${variants.length}`);
    }
    for (const label of m.settings) {
      await expect(page.getByRole("link", { name: label, exact: true })).toHaveCount(1);
    }
    const multiRun = variants.find((variant) => newestRuns(m, variant).length > 1)!;
    const list = page.getByTestId(`meta-median-runs-${multiRun}-${m.leaderboardCohortKey}`);
    await list.locator("summary").click();
    await expect(list.locator("a")).toHaveCount(newestRuns(m, multiRun).length);
    for (const resultId of newestRuns(m, multiRun)) {
      await expect(list.locator(`a[href="/results/r/${resultId}#run-receipt"]`)).toBeVisible();
    }
  });

  test("a median below the ranking's minimum states the reason and shows no rank", async ({ page }) => {
    test.skip(belowMinimum === null, "needs the below-minimum fixture from scripts/stage-read-model-inputs.mjs");
    const solo = belowMinimum!;
    await page.goto("/results/compare/?benchmark=tpch&sf=0.01&phase=power");
    await waitForShell(page);
    await page.getByRole("radio", { name: "Ranks" }).click();
    await page.getByRole("button", { name: /published results but nothing ranked — Show them/ }).click();
    const reason = page.getByTestId(`meta-median-exclusion-${solo.variantId}-${solo.leaderboardCohortKey}`);
    await waitForDataElement(page, reason);
    await expect(reason).toHaveText(BELOW_MINIMUM_REASON);
    const cell = page.getByRole("gridcell").filter({ has: reason });
    await expect(cell).toContainText("Excluded");
    await expect(cell).not.toContainText(/\d+\/\d+/);
    await expect(cell.locator(`a[href="/results/r/${solo.resultId}#run-receipt"]`)).toBeVisible();
  });

  test("the version view draws one line per engine setting across every version", async ({ page }) => {
    const m = matrix!;
    await page.goto(`/results/p/${m.platformId}/`);
    await waitForShell(page);
    const chart = page.getByTestId("version-chart");
    await waitForDataElement(page, chart);
    await expect(chart.getByTestId("version-chart-series")).toHaveCount(m.settings.length);
    for (const label of m.settings) {
      const series = chart.locator(`[data-testid="version-chart-series"][data-series="${label}"]`);
      await expect(series.getByTestId("version-chart-point")).toHaveCount(m.versions.length);
      await expect(chart.getByTestId("version-chart-legend")).toContainText(label);
    }
    await expect(chart.getByTestId("version-chart-version")).toHaveText(m.versions);
    await expect(chart.getByTestId("version-chart-labels")).not.toBeEmpty();
    await expect(page.getByTestId("version-row")).toHaveCount(m.settings.length * m.versions.length);
  });

  test("every run behind a version row opens its receipt", async ({ page }) => {
    const m = matrix!;
    await page.goto(`/results/p/${m.platformId}/`);
    await waitForShell(page);
    await waitForDataElement(page, page.getByTestId("version-chart"));
    const [first, second] = sameDayRuns(m);
    const runs = page.getByTestId("version-row-runs");
    await runs.locator("summary").click();
    await expect(runs.locator(`a[href="/results/r/${second}#run-receipt"]`)).toBeVisible();
    await runs.locator(`a[href="/results/r/${first}#run-receipt"]`).click();
    await expect(page).toHaveURL(new RegExp(`/results/r/${first}`));
    await waitForDataElement(page, page.getByRole("region", { name: "Run receipt" }));
  });

  test("the trend view aggregates same-day runs and links each receipt", async ({ page }) => {
    const m = matrix!;
    await page.goto(`/results/p/${m.platformId}/`);
    await waitForShell(page);
    const card = await openAnalysisCard(page, "trends");
    const ids = sameDayRuns(m);
    expect(ids).toHaveLength(2);
    await expect(card.locator(`circle[data-run-count="${ids.length}"]`)).toHaveCount(1);
    const dayRuns = card.getByTestId("time-series-day-runs");
    await dayRuns.locator("summary").click();
    for (const resultId of ids) {
      await expect(dayRuns.locator(`a[href="/results/r/${resultId}#run-receipt"]`)).toBeVisible();
    }
    await expect(card.getByTestId("time-series-same-day-note")).toBeVisible();
  });
});
