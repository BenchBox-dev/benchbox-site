import { canonicalBenchmarkSlug } from "@/lib/displayLabels";
import { getMetaLeaderboardData, memoizedSnapshotQueryRows, withTableMode } from "@/lib/duckdbQueries";
import { EXTERNAL_TABLES } from "@/lib/tableMode";

const TABLE_MODE_READ_MODEL_VERSION = 27;

export async function hasTableModeColumns(): Promise<boolean> {
  const [metadata] = await memoizedSnapshotQueryRows<{ read_model_version: number }>("corpus-read-model", {
    sql: "SELECT read_model_version FROM bench.metadata LIMIT 1",
  });
  return Number(metadata?.read_model_version ?? 0) >= TABLE_MODE_READ_MODEL_VERSION;
}

async function hasRankedExternalRow(condition: string, params: string[]): Promise<boolean> {
  if (!(await hasTableModeColumns())) return false;
  const rows = await withTableMode(EXTERNAL_TABLES, (tables) =>
    memoizedSnapshotQueryRows<{ result_id: string }>("ranked-external", {
      sql: `SELECT br.result_id FROM bench.benchmark_rankings br WHERE br.rank IS NOT NULL${tables.and("br.")}${condition} LIMIT 1`,
      params,
    }),
  );
  return rows.length > 0;
}

export async function hasExternalLeaderboard(): Promise<boolean> {
  return (await hasTableModeColumns()) && (await getMetaLeaderboardData(EXTERNAL_TABLES)) !== null;
}

export function benchmarkHasRankedExternalResults(benchmark: string): Promise<boolean> {
  return hasRankedExternalRow(" AND br.benchmark = ?", [canonicalBenchmarkSlug(benchmark)]);
}

export function platformHasRankedExternalResults(platform: string): Promise<boolean> {
  const requested = platform.trim().toLowerCase();
  return hasRankedExternalRow(
    " AND (lower(br.platform_id) = ? OR lower(br.variant_id) = ? OR lower(br.platform) = ?)",
    [requested, requested, requested],
  );
}
