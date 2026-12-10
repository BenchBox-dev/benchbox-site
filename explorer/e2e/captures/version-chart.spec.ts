import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { VERSION_CHART_HEIGHT, VERSION_CHART_WIDTH, versionChartLabelsRendered } from "../../src/lib/versionChartFrame";
import { waitForDataElement, waitForShell } from "../support/fixtures";

const OUTPUT = process.env.VERSION_CHART_CAPTURE ?? "";
const ROUTES = (process.env.VERSION_CHART_ROUTES ?? "").split(",").filter(Boolean);
const VIEWPORT = { width: 1440, height: 1100 };
const SCALE = 2;

function slugFor(route: string): string {
  return decodeURIComponent(route).replace(/^\/results\//, "").replace(/[^A-Za-z0-9.]+/g, "-").replace(/^-|-$/g, "");
}

test.describe("@version-chart-capture version chart blog image", () => {
  test.skip(OUTPUT === "" || ROUTES.length === 0, "set VERSION_CHART_CAPTURE to an output directory and VERSION_CHART_ROUTES to platform routes");

  for (const route of ROUTES) {
    test(`captures the version chart of ${route}`, async ({ browser }) => {
      mkdirSync(OUTPUT, { recursive: true });
      const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: SCALE });
      const page = await context.newPage();
      try {
        await page.goto(route);
        await waitForShell(page);
        const chart = page.getByTestId("version-chart");
        await waitForDataElement(page, chart);
        const cohort = new URL(route, "http://capture.invalid").searchParams.get("version_cohort");
        if (cohort) await expect(page.getByTestId("version-cohort-select")).toHaveValue(cohort);
        await expect(chart.getByTestId("version-chart-legend")).toBeVisible();
        await expect(chart.getByTestId("version-chart-point").first()).toBeVisible();
        const labelCount = Number(await chart.getAttribute("data-label-count"));
        const renderedLabels = (await chart.getByTestId("version-chart-labels").textContent()) ?? "";
        expect(versionChartLabelsRendered(labelCount, renderedLabels)).toBe(true);
        const box = await chart.boundingBox();
        expect(box?.width).toBe(VERSION_CHART_WIDTH);
        expect(box?.height).toBe(VERSION_CHART_HEIGHT);
        await chart.screenshot({ path: path.join(OUTPUT, `${slugFor(route)}-version-chart.png`), animations: "disabled" });
      } finally {
        await context.close();
      }
    });
  }
});
