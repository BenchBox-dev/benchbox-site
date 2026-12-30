import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { platformWithTables, type TableMode } from "@/lib/tableMode";
import { buildTableModeSnapshot } from "../../scripts/read-model-snapshot.mjs";
import { siteInputsPath } from "../src/lib/site-inputs.ts";

const LISTED = "tpch";
const IDENTITY = {
  coreSha: "c".repeat(40),
  corpusSha: "d".repeat(40),
  packageVersion: "0.0.0",
  producedAt: null,
  snapshotSha256: "e".repeat(64),
  readModelVersion: 26,
  accessedOn: "2027-01-02",
};

interface Fixture {
  nativeId: string;
  externalIds: string[];
  benchmark: string;
  scaleFactor: number;
  platformId: string;
}

let directory: string;
let fixture: Fixture;
let currentFile: string;
let widenedFile: string;

async function openSnapshot(file: string) {
  vi.resetModules();
  const database = await import("../src/lib/results-db.ts");
  await database.openResultsSnapshot(file);
  return {
    queries: await import("@/lib/duckdbQueries"),
    medians: await import("@/lib/identityMedians"),
    modes: await import("@/lib/tableModeQueries"),
    embeds: await import("@/lib/resultEmbed"),
    starters: await import("@/lib/starterQueries"),
    queryRows: (await import("@/db")).queryRows,
    summary: await import("../src/lib/results-summary.ts"),
    receipts: await import("../src/lib/result-receipts.ts"),
    close: () => database.closeResultsSnapshot(),
  };
}

type Snapshot = Awaited<ReturnType<typeof openSnapshot>>;

async function everyRanking({ queries, medians, summary }: Snapshot, mode?: TableMode) {
  const options = mode === undefined ? { includeHardware: true } : { includeHardware: true, tableMode: mode };
  const rows = await queries.listResults(undefined, options);
  return {
    results: rows,
    faceted: await queries.listResults({ sql: "WHERE platform_id = ?", params: [fixture.platformId] }, options),
    platformRows: await queries.getPlatformIndexRows(undefined, mode),
    onePlatformRows: await queries.getPlatformIndexRows(fixture.platformId, mode),
    ranking: await queries.getBenchmarkRanking(LISTED, fixture.scaleFactor, "power", null, null, null, mode),
    cells: await queries.getBenchmarkMatrixCells(LISTED, fixture.scaleFactor, "power", null, null, null, mode),
    benchmarkSummary: await queries.getBenchmarkSummaryFromDuckDB(LISTED, fixture.scaleFactor, "power", null, null, null, mode),
    leaderboardRows: await queries.getMetaLeaderboard(mode),
    leaderboardData: await queries.getMetaLeaderboardData(mode),
    leaderboard: await medians.getLeaderboardData(mode),
    medians: await medians.loadIdentityMedians(mode),
    staticSummary: await summary.buildResultsSummary(rows, IDENTITY),
  };
}

function withoutTableColumns(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value, (key, entry) => (key === "table_mode" || key === "external_format" ? undefined : entry)));
}

beforeAll(async () => {
  directory = mkdtempSync(path.join(tmpdir(), "table-mode-"));
  currentFile = siteInputsPath("explorer", "results.duckdb");
  widenedFile = path.join(directory, "external.duckdb");
  fixture = await buildTableModeSnapshot({ sourceFile: currentFile, outputFile: widenedFile });
}, 120000);

afterAll(() => rmSync(directory, { recursive: true, force: true }));

describe("external results in a read model with table modes", () => {
  it("appear in no native list, ranking, median or static page, and leave every native row unchanged", async () => {
    const before = await openSnapshot(currentFile);
    const expected = await everyRanking(before);
    before.close();
    const after = await openSnapshot(widenedFile);
    const actual = await everyRanking(after);
    after.close();

    for (const [name, value] of Object.entries(actual)) {
      const text = JSON.stringify(value);
      for (const id of fixture.externalIds) expect(text, name).not.toContain(id);
      expect(text, name).not.toContain("!external");
      expect(withoutTableColumns(value), name).toEqual(withoutTableColumns(expected[name as keyof typeof expected]));
    }
    expect(expected.ranking.length).toBeGreaterThan(1);
  }, 120000);

  it("rank only against each other when external tables are requested", async () => {
    const snapshot = await openSnapshot(widenedFile);
    const external = await everyRanking(snapshot, "external");
    const labels = [`${external.ranking[0]!.platform} (external Parquet)`, `${external.ranking[0]!.platform} (external Iceberg)`];
    snapshot.close();

    expect(external.results.map((row) => row.result_id).sort()).toEqual([...fixture.externalIds].sort());
    expect(external.platformRows.map((row) => row.result_id).sort()).toEqual([...fixture.externalIds].sort());
    expect(external.ranking.map((row) => [platformWithTables(row), row.rank, row.total_in_cohort])).toEqual([
      [labels[0], 1, 2],
      [labels[1], 2, 2],
    ]);
    expect(external.benchmarkSummary!.platforms.map((row) => row.result_id)).toEqual(fixture.externalIds);
    expect(new Set(external.cells.map((cell) => cell.result_id))).toEqual(new Set(fixture.externalIds));
    expect(external.leaderboard!.platforms.map((row) => row.variant_label).sort()).toEqual([...labels].sort());
    expect(external.leaderboard!.cohorts.map((cohort) => cohort.key.endsWith("-external"))).toEqual([true]);
    expect(external.medians!.map((median) => median.run_count)).toEqual([1, 1]);
  }, 120000);

  it("offer the external ranking only where one exists", async () => {
    const snapshot = await openSnapshot(widenedFile);
    const { modes } = snapshot;

    expect(await modes.hasExternalLeaderboard()).toBe(true);
    expect(await modes.benchmarkHasRankedExternalResults(LISTED)).toBe(true);
    expect(await modes.benchmarkHasRankedExternalResults("clickbench")).toBe(false);
    expect(await modes.platformHasRankedExternalResults(fixture.platformId)).toBe(true);
    expect(await modes.platformHasRankedExternalResults("no-such-platform")).toBe(false);
    snapshot.close();
  }, 120000);

  it("stay out of the starter queries that rank or summarise native results", async () => {
    const snapshot = await openSnapshot(widenedFile);
    const scoped = Object.values(snapshot.starters.starterQueriesByCategory(true))
      .flat()
      .filter((query) => query.nativeTablesAlias !== undefined);
    const runnable = scoped.filter((query) => query.id !== "cohort_leaderboard");
    const outputs = await Promise.all(runnable.map(async (query) => [query.id, JSON.stringify(await snapshot.queryRows(query.sql))] as const));
    snapshot.close();

    for (const query of scoped) expect(query.sql, query.id).toContain("table_mode = 'native'");
    expect(outputs.length).toBeGreaterThan(0);
    for (const [id, output] of outputs) {
      for (const externalId of fixture.externalIds) expect(output, id).not.toContain(externalId);
      expect(output, id).not.toContain("(external");
    }
  }, 120000);

  it("are labelled on the detail record, embeds and static receipts, with no cost shown as zero", async () => {
    const snapshot = await openSnapshot(widenedFile);
    const [parquet] = fixture.externalIds;
    const detail = await snapshot.queries.getDetailResult(parquet!);
    const embed = await snapshot.embeds.loadEmbedResult(parquet!);
    const rows = await snapshot.queries.listResults(undefined, { includeHardware: true, tableMode: "external" });
    const receipts = await snapshot.receipts.buildReceipts(rows, { snapshotSha256: "e".repeat(64), snapshotDate: "2027-01-02", accessedOn: "2027-01-02" });
    const html = snapshot.receipts.renderReceiptMain(receipts.find((receipt) => receipt.resultId === parquet)!);
    snapshot.close();

    expect(detail).toMatchObject({ table_mode: "external", external_format: "parquet", cost_usd: null, normalized_cost_usd: null });
    expect(embed).toMatchObject({ state: "published", platform: `${detail!.platform} (external Parquet)` });
    expect(html).toContain("External (Parquet)");
    expect(html).not.toContain("$0");
    expect(html).not.toContain("/result-summaries/platforms/");
  }, 120000);
});

describe("read models with no external results", () => {
  it.each(["current", "table modes"])("hide the external ranking with %s", async (kind) => {
    const file = kind === "current" ? currentFile : path.join(directory, "native-only.duckdb");
    if (kind !== "current") await buildTableModeSnapshot({ sourceFile: currentFile, outputFile: file, withExternalRuns: false });
    const snapshot = await openSnapshot(file);
    const { modes, queries, medians } = snapshot;

    expect(await modes.hasExternalLeaderboard()).toBe(false);
    expect(await modes.benchmarkHasRankedExternalResults(LISTED)).toBe(false);
    expect(await modes.platformHasRankedExternalResults(fixture.platformId)).toBe(false);
    expect(await queries.listResults(undefined, { tableMode: "external" })).toEqual([]);
    expect(await queries.getMetaLeaderboardData("external")).toBeNull();
    expect(await medians.getLeaderboardData("external")).toBeNull();
    expect((await queries.getDetailResult(fixture.nativeId))!.table_mode).toBeUndefined();
    snapshot.close();
  }, 120000);
});
