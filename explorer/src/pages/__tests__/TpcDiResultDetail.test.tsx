import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, waitFor, within } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalResultPreview } from "@/lib/localResult";

type Row = Record<string, unknown>;

interface ReadModelFixture {
  result_id: string;
  bundle_file: string;
  tables: Record<string, Row[]>;
}

const fixtureDir = resolve(import.meta.dirname, "../../../test-fixtures");
const readModel: ReadModelFixture = JSON.parse(readFileSync(resolve(fixtureDir, "tpcdi/read-model.json"), "utf8"));
const bundleText = readFileSync(resolve(fixtureDir, "local-preview/result-schema-2.10.json"), "utf8");
const bundle = JSON.parse(bundleText);

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  preview: null as LocalResultPreview | null,
}));

vi.mock("@/db", () => ({
  queryRows: vi.fn(async (sql: string) => {
    const table = /bench\.(\w+)/.exec(sql)?.[1];
    if (table === "result_resource_settings" && state.tables[table] === undefined) {
      throw new Error("Catalog Error: Table with name result_resource_settings does not exist!");
    }
    if (table === undefined || state.tables[table] === undefined) throw new Error(`unexpected query ${sql}`);
    return state.tables[table];
  }),
}));

vi.mock("@/lib/localResultState", () => ({
  useLocalResultState: () => ({ preview: state.preview, importFile: vi.fn(), clear: vi.fn() }),
}));

import { clearDuckdbQueryCachesForTests } from "@/lib/duckdbQueries";
import { parseLocalResultText } from "@/lib/localResult";
import { ResultDetail } from "@/pages/ResultDetail";
import { TPC_DI_RESULT_LABEL, SUBSCALE_LABEL } from "@/lib/tpcDi";
import { fmtScoreCompact } from "@/utils";

const recorded = bundle.summary.tpc_metrics;

function hostedTables(scaleFactor?: number): Record<string, Row[]> {
  const tables = structuredClone(readModel.tables);
  if (scaleFactor !== undefined) {
    for (const row of tables.result_detail_metrics!) row.scale_factor = scaleFactor;
  }
  return tables;
}

function stubBundleFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(bundleText, { status: 200, headers: { "content-type": "application/json" } })),
  );
}

async function renderHosted(scaleFactor?: number) {
  state.tables = hostedTables(scaleFactor);
  render(<ResultDetail resultId={readModel.result_id} />);
  await waitFor(() => expect(screen.queryByText("Loading result...")).toBeNull());
}

async function renderLocal(text: string) {
  state.preview = await parseLocalResultText(text, "tpcdi.json");
  render(<ResultDetail resultId={state.preview.detail.result_id} source="local" />);
  await waitFor(() => expect(screen.queryByText("Loading result...")).toBeNull());
}

function withScale(scale: number): string {
  return JSON.stringify({ ...bundle, benchmark: { ...bundle.benchmark, scale_factor: scale } });
}

function metricValue(key: string): string {
  return screen.getByTestId(`tpcdi-value-${key}`).textContent ?? "";
}

beforeEach(() => {
  clearDuckdbQueryCachesForTests();
  state.preview = null;
  stubBundleFetch();
  window.history.replaceState(null, "", "/results/r/tpcdi");
});

afterEach(() => vi.unstubAllGlobals());

describe("TPC-DI result in the hosted Explorer", () => {
  it("shows TPC_DI_RPS, the three phase throughputs and the derived-result label", async () => {
    await renderHosted();

    const summary = screen.getByTestId("tpcdi-summary");
    expect(within(summary).getByRole("heading", { name: "TPC_DI_RPS" })).toBeTruthy();
    expect(metricValue("tpc_di_rps")).toBe(fmtScoreCompact(recorded.tpc_di_rps));
    await waitFor(() => expect(metricValue("th")).toBe(fmtScoreCompact(recorded.th)));
    expect(metricValue("ti1")).toBe(fmtScoreCompact(recorded.ti1));
    expect(metricValue("ti2")).toBe(fmtScoreCompact(recorded.ti2));
    expect(within(screen.getByTestId("detail-corpus-labels")).getByText(TPC_DI_RESULT_LABEL)).toBeTruthy();
    expect(screen.queryByTestId("tpcdi-derived-label")).toBeNull();
    expect(screen.getByText("Primary metric · higher is better")).toBeTruthy();
  });

  it("takes TPC_DI_RPS from the lane score and not from a Power@Size column", async () => {
    await renderHosted();
    expect(readModel.tables.results![0]!.power_score).toBeNull();
    expect(metricValue("tpc_di_rps")).toBe(fmtScoreCompact(readModel.tables.result_lane_scores![0]!.score as number));
  });

  it("shows the recorded throughput when a nonstandard scale has no ranking lane", async () => {
    state.tables = hostedTables(4);
    state.tables.result_lane_scores = [];
    render(<ResultDetail resultId={readModel.result_id} />);
    await waitFor(() => expect(metricValue("tpc_di_rps")).toBe(fmtScoreCompact(recorded.tpc_di_rps)));
  });

  it("does not label a standard scale as below the TPC minimum", async () => {
    await renderHosted();
    expect(screen.queryByText(SUBSCALE_LABEL)).toBeNull();
  });

  it("labels a constructed subscale result", async () => {
    await renderHosted(1);
    expect(screen.getByTestId("tpcdi-subscale-label")).toHaveTextContent(SUBSCALE_LABEL);
    expect(within(screen.getByTestId("detail-corpus-labels")).getByText(TPC_DI_RESULT_LABEL)).toBeTruthy();
  });

  it("keeps the label when the snapshot carries no corpus labels", async () => {
    const tables = hostedTables();
    tables.metadata = [{ ...tables.metadata![0]!, read_model_version: 20 }];
    state.tables = tables;
    render(<ResultDetail resultId={readModel.result_id} />);
    await waitFor(() => expect(screen.queryByText("Loading result...")).toBeNull());
    expect(screen.getByTestId("tpcdi-derived-label")).toHaveTextContent(TPC_DI_RESULT_LABEL);
  });

  it("says so when the phase throughputs cannot be read from the bundle", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    await renderHosted();
    expect(await screen.findByTestId("tpcdi-phase-rates-failed")).toBeTruthy();
    expect(metricValue("th")).toBe("Not recorded");
    expect(metricValue("tpc_di_rps")).toBe(fmtScoreCompact(recorded.tpc_di_rps));
  });
});

describe("TPC-DI result in local preview", () => {
  it("shows TPC_DI_RPS, the three phase throughputs and the derived-result label", async () => {
    await renderLocal(bundleText);

    expect(screen.getByTestId("local-result-banner")).toBeTruthy();
    expect(metricValue("tpc_di_rps")).toBe(fmtScoreCompact(recorded.tpc_di_rps));
    expect(metricValue("th")).toBe(fmtScoreCompact(recorded.th));
    expect(metricValue("ti1")).toBe(fmtScoreCompact(recorded.ti1));
    expect(metricValue("ti2")).toBe(fmtScoreCompact(recorded.ti2));
    expect(screen.getByTestId("tpcdi-derived-label")).toHaveTextContent(TPC_DI_RESULT_LABEL);
    expect(screen.getAllByText(TPC_DI_RESULT_LABEL)).toHaveLength(1);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("labels a constructed subscale bundle", async () => {
    await renderLocal(withScale(1));
    expect(screen.getByTestId("tpcdi-subscale-label")).toHaveTextContent(SUBSCALE_LABEL);
  });

  it("does not label the standard scale", async () => {
    await renderLocal(bundleText);
    expect(screen.queryByTestId("tpcdi-subscale-label")).toBeNull();
  });

  it("reports a bundle that records no metric as not recorded", async () => {
    await renderLocal(JSON.stringify({ ...bundle, summary: { ...bundle.summary, tpc_metrics: {} } }));
    expect(metricValue("tpc_di_rps")).toBe("Not recorded");
    expect(metricValue("th")).toBe("Not recorded");
  });
});
