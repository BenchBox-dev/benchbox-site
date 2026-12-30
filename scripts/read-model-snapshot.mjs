import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const WORK = path.join(tmpdir(), `read-model-snapshot-${randomUUID()}.duckdb`);
const DEFAULT_COMPARISON_VERSION = "version not recorded";

function quote(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "number") return String(value);
  return `'${String(value).replace(/'/g, "''")}'`;
}

function definition(column) {
  return `${column.name} ${column.type}${column.nullable ? "" : " NOT NULL"}`;
}

function tableSql(name, spec) {
  const key = spec.primary_key ? `, PRIMARY KEY (${spec.primary_key.join(", ")})` : "";
  return `CREATE TABLE ${name} (${spec.columns.map(definition).join(", ")}${key})`;
}

function insertSql(name, columns, row) {
  return `INSERT INTO ${name} (${columns.join(", ")}) VALUES (${columns.map((column) => quote(row[column])).join(", ")})`;
}

async function openBindings() {
  const duckdb = require("@duckdb/duckdb-wasm/blocking");
  const dist = path.dirname(require.resolve("@duckdb/duckdb-wasm"));
  const db = await duckdb.createDuckDB(
    {
      mvp: { mainModule: path.join(dist, "duckdb-mvp.wasm"), mainWorker: "" },
      eh: { mainModule: path.join(dist, "duckdb-eh.wasm"), mainWorker: "" },
    },
    new duckdb.VoidLogger(),
    duckdb.NODE_RUNTIME,
  );
  await db.instantiate(() => {});
  return db;
}

export function readContract(contractFile) {
  const contract = JSON.parse(readFileSync(contractFile, "utf8"));
  if (!Number.isInteger(contract.read_model_version)) throw new Error(`${contractFile} has no integer read_model_version`);
  if (!contract.tables?.results?.added_columns) throw new Error(`${contractFile} adds no columns to results`);
  if (!contract.tables?.benchmark_rankings?.added_columns) throw new Error(`${contractFile} adds no columns to benchmark_rankings`);
  return contract;
}

export function exampleRowIds(contract) {
  return contract.rows.results.map((row) => row.result_id);
}

export async function buildSnapshot({ sourceFile, outputFile, contractFile, assignments, extend }) {
  const contract = readContract(contractFile);
  const columns = contract.tables.results.added_columns;
  const names = columns.map((column) => column.name);
  const examples = new Map(contract.rows.results.map((row) => [row.result_id, row]));
  const rankingExamples = new Map(contract.rows.benchmark_rankings.map((row) => [row.result_id, row]));
  const db = await openBindings();
  db.registerFileBuffer(WORK, new Uint8Array(readFileSync(sourceFile)));
  const conn = db.connect();
  try {
    conn.query(`ATTACH '${WORK}' AS target`);
    conn.query("USE target");
    const widenedAlready =
      Number(
        conn
          .query("SELECT count(*) AS n FROM duckdb_columns() WHERE table_name = 'results' AND column_name = 'corpus_class'")
          .toArray()[0]
          .toJSON().n,
      ) > 0;
    if (!widenedAlready) {
      for (const column of columns) conn.query(`ALTER TABLE results ADD COLUMN ${column.name} ${column.type}`);
      conn.query(
        "UPDATE results SET corpus_class = 'none', corpus_lanes = '[]', corpus_labels = '[]'," +
          ` comparison_identity = variant_id || ' (${DEFAULT_COMPARISON_VERSION})',` +
          ` comparison_version = '${DEFAULT_COMPARISON_VERSION}', version_is_release = FALSE`,
      );
      for (const column of contract.tables.benchmark_rankings.added_columns) {
        conn.query(`ALTER TABLE benchmark_rankings ADD COLUMN ${column.name} ${column.type}`);
      }
      conn.query(
        "UPDATE benchmark_rankings SET cohort_key = benchmark || '/sf' || regexp_replace(CAST(scale_factor AS VARCHAR), '\\.0$', '')" +
          " || '/' || phase || coalesce('/streams=' || stream_count, ''), lane = NULL," +
          ` comparison_version = '${DEFAULT_COMPARISON_VERSION}'`,
      );
    } else {
      conn.query("UPDATE results SET corpus_labels = '[]', row_count_evidence_label = NULL, iteration_label = NULL");
    }
    const chosen = typeof assignments === "function" ? assignments(conn) : assignments;
    for (const [resultId, exampleId] of Object.entries(chosen)) {
      const example = examples.get(exampleId);
      if (!example) throw new Error(`the contract has no example row ${exampleId}`);
      const sets = names.map((name) => `${name} = ${quote(example[name])}`).join(", ");
      conn.query(`UPDATE results SET ${sets} WHERE result_id = ${quote(resultId)}`);
      const updated = conn.query(`SELECT count(*) AS n FROM results WHERE result_id = ${quote(resultId)}`).toArray()[0].toJSON().n;
      if (Number(updated) !== 1) throw new Error(`result ${resultId} is not in the source snapshot`);
      conn.query(
        `UPDATE benchmark_rankings SET lane = ${quote(rankingExamples.get(exampleId)?.lane ?? null)},` +
          ` comparison_version = ${quote(example.comparison_version)} WHERE result_id = ${quote(resultId)}`,
      );
    }
    if (!widenedAlready) {
      const detail = conn.query("SELECT sql FROM duckdb_views() WHERE view_name = 'result_detail_metrics'").toArray()[0].toJSON().sql;
      const widened = detail.replace(", e.os,", `, ${names.map((name) => `r.${name}`).join(", ")}, e.os,`);
      if (widened === detail) throw new Error("result_detail_metrics has no environment columns to widen before");
      conn.query("DROP VIEW result_detail_metrics");
      conn.query(widened);
      for (const table of ["result_lane_scores", "identity_medians"]) {
        conn.query(tableSql(table, contract.tables[table]));
      }
      for (const row of contract.rows.identity_medians) conn.query(insertSql("identity_medians", Object.keys(row), row));
      conn.query(`UPDATE metadata SET read_model_version = ${contract.read_model_version}`);
    }
    const exampleTarget = new Map(Object.entries(chosen).map(([resultId, exampleId]) => [exampleId, resultId]));
    for (const resultId of exampleTarget.values()) conn.query(`DELETE FROM result_lane_scores WHERE result_id = ${quote(resultId)}`);
    for (const row of contract.rows.result_lane_scores) {
      const resultId = exampleTarget.get(row.result_id);
      if (resultId !== undefined) conn.query(insertSql("result_lane_scores", Object.keys(row), { ...row, result_id: resultId }));
    }
    const platforms = Object.fromEntries(
      Object.keys(chosen).map((resultId) => [
        resultId,
        conn.query(`SELECT platform_id FROM results WHERE result_id = ${quote(resultId)}`).toArray()[0].toJSON().platform_id,
      ]),
    );
    const extended = extend ? extend(conn, chosen) : undefined;
    conn.query("CHECKPOINT target");
    conn.query("USE memory");
    conn.query("DETACH target");
    writeFileSync(outputFile, db.copyFileToBuffer(WORK));
    return { readModelVersion: contract.read_model_version, assigned: chosen, platforms, extended };
  } finally {
    conn.close();
    rmSync(`${WORK}.wal`, { force: true });
  }
}

export function pickRankedSingles(conn, { benchmark, scaleFactor, testType, count }) {
  const rows = conn
    .query(
      "SELECT min(result_id) AS result_id FROM results" +
        ` WHERE benchmark = ${quote(benchmark)} AND scale_factor = ${quote(scaleFactor)} AND test_type = ${quote(testType)}` +
        " AND ranking_exclusion_reason IS NULL AND visibility = 'public-curated'" +
        " GROUP BY platform_id HAVING count(*) = 1" +
        " AND min(result_id) IN (SELECT result_id FROM cohort_metadata WHERE platform_count >= 2) ORDER BY 1",
    )
    .toArray()
    .map((row) => row.toJSON().result_id);
  if (rows.length < count) throw new Error(`the source snapshot has ${rows.length} single-run platforms in the cohort, ${count} needed`);
  return rows.slice(0, count);
}

const VERSION_MATRIX = {
  platformId: "fixture-engine",
  platform: "Fixture Engine",
  lane: "power_only",
  settings: [
    { variantId: "fixture-engine", label: "Fixture Engine", medians: [1000, 1300], leaderboardRank: 2 },
    { variantId: "fixture-engine^setting-b", label: "Fixture Engine (setting B)", medians: [900, 1500], leaderboardRank: 1 },
    { variantId: "fixture-engine^setting-c", label: "Fixture Engine (setting C)", medians: [1100, 1200], leaderboardRank: 3 },
  ],
  versions: [
    { version: "1.0.0", runDate: "2026-08-20" },
    { version: "1.1.0", runDate: "2026-08-28" },
  ],
};

const BELOW_MINIMUM = {
  platformId: "fixture-solo-engine",
  platform: "Fixture Solo Engine",
  lane: "subscale",
  version: "2.0.0",
  runDate: "2026-08-28",
  median: 800,
  token: "fe100000",
};

function cloneResult(conn, sourceId, values) {
  const tables = conn
    .query(
      "SELECT table_name, list(column_name) AS columns FROM duckdb_columns()" +
        " WHERE database_name = current_database() AND table_name <> 'result_lane_scores'" +
        " AND table_name IN (SELECT table_name FROM duckdb_tables() WHERE database_name = current_database())" +
        " GROUP BY table_name HAVING list_contains(list(column_name), 'result_id')",
    )
    .toArray()
    .map((row) => row.toJSON());
  for (const { table_name: table, columns } of tables) {
    const present = new Set(columns.toArray());
    const replace = Object.entries(values)
      .filter(([column]) => present.has(column))
      .map(([column, value]) => `${quote(value)} AS ${column}`);
    conn.query(`INSERT INTO ${table} SELECT * REPLACE (${replace.join(", ")}) FROM ${table} WHERE result_id = ${quote(sourceId)}`);
  }
}

function fixtureSource(conn, sourceId) {
  const source = conn
    .query(
      "SELECT br.cohort_key, cm.cohort_key AS leaderboard_cohort_key, br.benchmark, br.scale_factor" +
        ` FROM benchmark_rankings br LEFT JOIN cohort_metadata cm USING (result_id) WHERE br.result_id = ${quote(sourceId)}`,
    )
    .toArray()[0]
    ?.toJSON();
  if (!source) throw new Error(`result ${sourceId} is in no ranking`);
  return { ...source, id: sourceId };
}

function addFixtureRun(conn, source, { token, platformId, platform, variantId, label, runDate, version, lane, score }) {
  const resultId = `${source.benchmark}-${platformId}-sf${Number(source.scale_factor)}-${runDate.replace(/-/g, "")}-${token}`;
  cloneResult(conn, source.id, {
    result_id: resultId,
    short_id: token,
    platform_id: platformId,
    platform,
    variant_id: variantId,
    variant_label: label,
    run_date: runDate,
    platform_version: version,
    comparison_version: version,
    comparison_identity: `${variantId} v${version}`,
    version_is_release: true,
    tuning_mode: "notuning",
    lane,
    power_score: score,
    metric_value: score,
  });
  conn.query(insertSql("result_lane_scores", ["result_id", "lane", "score", "score_source"], {
    result_id: resultId,
    lane,
    score,
    score_source: "power_at_size_from_timings",
  }));
  return resultId;
}

function addMedian(conn, row) {
  conn.query(insertSql("identity_medians", Object.keys(row), row));
}

export function addVersionMatrixFixture(conn, sourceId) {
  const source = fixtureSource(conn, sourceId);
  const newest = VERSION_MATRIX.versions.length - 1;
  const runs = [];
  VERSION_MATRIX.settings.forEach((setting, settingIndex) => {
    VERSION_MATRIX.versions.forEach(({ version, runDate }, versionIndex) => {
      const median = setting.medians[versionIndex];
      const runCount = settingIndex === 0 && versionIndex === newest ? 2 : 1;
      const scores = runCount === 1 ? [median] : [median * 0.95, median * 1.05];
      scores.forEach((score, runIndex) => {
        const resultId = addFixtureRun(conn, source, {
          token: `fe00${settingIndex}${versionIndex}${runIndex}0`,
          platformId: VERSION_MATRIX.platformId,
          platform: VERSION_MATRIX.platform,
          variantId: setting.variantId,
          label: setting.label,
          runDate,
          version,
          lane: VERSION_MATRIX.lane,
          score,
        });
        runs.push({ resultId, variantId: setting.variantId, version, runDate });
      });
      addMedian(conn, {
        cohort_key: source.cohort_key,
        lane: VERSION_MATRIX.lane,
        platform_id: VERSION_MATRIX.platformId,
        variant_id: setting.variantId,
        tuning_mode: "notuning",
        comparison_version: version,
        version_is_release: true,
        run_count: runCount,
        median_score: median,
        spread: runCount === 1 ? 0 : 0.1,
        is_leaderboard_version: versionIndex === newest,
        rank: versionIndex === newest ? setting.leaderboardRank : null,
        total_in_cohort: VERSION_MATRIX.settings.length,
        ranking_exclusion_reason: versionIndex === newest ? null : "not_leaderboard_version",
      });
    });
  });
  return {
    platformId: VERSION_MATRIX.platformId,
    cohortKey: source.cohort_key,
    leaderboardCohortKey: source.leaderboard_cohort_key,
    ranks: Object.fromEntries(VERSION_MATRIX.settings.map((setting) => [setting.variantId, setting.leaderboardRank])),
    settings: VERSION_MATRIX.settings.map((setting) => setting.label),
    versions: VERSION_MATRIX.versions.map((entry) => entry.version),
    runs,
  };
}

export function addBelowMinimumFixture(conn, sourceId) {
  const source = fixtureSource(conn, sourceId);
  const resultId = addFixtureRun(conn, source, {
    token: BELOW_MINIMUM.token,
    platformId: BELOW_MINIMUM.platformId,
    platform: BELOW_MINIMUM.platform,
    variantId: BELOW_MINIMUM.platformId,
    label: BELOW_MINIMUM.platform,
    runDate: BELOW_MINIMUM.runDate,
    version: BELOW_MINIMUM.version,
    lane: BELOW_MINIMUM.lane,
    score: BELOW_MINIMUM.median,
  });
  addMedian(conn, {
    cohort_key: source.cohort_key,
    lane: BELOW_MINIMUM.lane,
    platform_id: BELOW_MINIMUM.platformId,
    variant_id: BELOW_MINIMUM.platformId,
    tuning_mode: "notuning",
    comparison_version: BELOW_MINIMUM.version,
    version_is_release: true,
    run_count: 1,
    median_score: BELOW_MINIMUM.median,
    spread: 0,
    is_leaderboard_version: true,
    rank: null,
    total_in_cohort: 1,
    ranking_exclusion_reason: "below_cohort_minimum",
  });
  return {
    variantId: BELOW_MINIMUM.platformId,
    label: BELOW_MINIMUM.platform,
    leaderboardCohortKey: source.leaderboard_cohort_key,
    reason: "below_cohort_minimum",
    resultId,
  };
}

const TABLE_MODE_READ_MODEL_VERSION = 27;
const TABLE_MODE_TABLES = ["results", "benchmark_rankings", "benchmark_matrix_cells", "cohort_metadata", "meta_leaderboard"];
const EXTERNAL_RUNS = [
  { token: "fe26a001", format: "parquet", formatLabel: "Parquet", score: 600, rank: 1 },
  { token: "fe26b001", format: "iceberg", formatLabel: "Iceberg", score: 300, rank: 2 },
];

function hasColumn(conn, table, column) {
  return conn.query(`SELECT 1 FROM duckdb_columns() WHERE table_name = '${table}' AND column_name = '${column}'`).numRows > 0;
}

function widenToTableModes(conn) {
  if (hasColumn(conn, "results", "table_mode")) return;
  for (const table of TABLE_MODE_TABLES) {
    conn.query(`ALTER TABLE ${table} ADD COLUMN table_mode VARCHAR`);
    conn.query(`UPDATE ${table} SET table_mode = 'native'`);
  }
  conn.query("ALTER TABLE results ADD COLUMN external_format VARCHAR");
  const detail = conn.query("SELECT sql FROM duckdb_views() WHERE view_name = 'result_detail_metrics'").toArray()[0].toJSON().sql;
  const widened = detail.replace(", e.os,", ", r.table_mode, r.external_format, e.os,");
  if (widened === detail) throw new Error("result_detail_metrics has no environment columns to widen before");
  conn.query("DROP VIEW result_detail_metrics");
  conn.query(widened);
  conn.query(`UPDATE metadata SET read_model_version = ${TABLE_MODE_READ_MODEL_VERSION}`);
}

function addExternalRun(conn, source, platform, { token, format, formatLabel, score, rank }) {
  const variantId = `${platform.platform_id}!external-${format}`;
  const label = `${platform.platform} (external ${formatLabel})`;
  const lane = "power_only";
  const version = "1.0.0";
  const resultId = addFixtureRun(conn, source, {
    token,
    platformId: platform.platform_id,
    platform: platform.platform,
    variantId,
    label,
    runDate: "2027-01-01",
    version,
    lane,
    score,
  });
  const where = `WHERE result_id = ${quote(resultId)}`;
  for (const table of TABLE_MODE_TABLES.filter((name) => name !== "meta_leaderboard")) {
    conn.query(`UPDATE ${table} SET table_mode = 'external' ${where}`);
  }
  conn.query(`UPDATE results SET external_format = ${quote(format)}, cost_usd = NULL, normalized_cost_usd = NULL, cost_status = 'unavailable' ${where}`);
  conn.query(
    `UPDATE benchmark_rankings SET cohort_key = cohort_key || '/external', rank = ${rank}, total_in_cohort = 2,` +
      ` cohort_ranked_count = 2, cost_usd = NULL ${where}`,
  );
  conn.query(
    "UPDATE cohort_metadata SET cohort_key = cohort_key || '-external', cohort_label = cohort_label || ' (external tables)'," +
      ` cohort_href = cohort_href || '&tables=external', platform_count = 2, cohort_ranked_count = 2, rank = ${rank} ${where}`,
  );
  addMedian(conn, {
    cohort_key: `${source.cohort_key}/external`,
    lane,
    platform_id: platform.platform_id,
    variant_id: variantId,
    tuning_mode: "notuning",
    comparison_version: version,
    version_is_release: true,
    run_count: 1,
    median_score: score,
    spread: 0,
    is_leaderboard_version: true,
    rank,
    total_in_cohort: 2,
    ranking_exclusion_reason: null,
  });
  conn.query(
    insertSql("meta_leaderboard", ["variant_id", "variant_label", "platform_id", "platform", "avg_rank", "n_cohorts", "table_mode"], {
      variant_id: variantId,
      variant_label: label,
      platform_id: platform.platform_id,
      platform: platform.platform,
      avg_rank: rank,
      n_cohorts: 1,
      table_mode: "external",
    }),
  );
  return resultId;
}

export async function buildTableModeSnapshot({ sourceFile, outputFile, withExternalRuns = true }) {
  const db = await openBindings();
  db.registerFileBuffer(WORK, new Uint8Array(readFileSync(sourceFile)));
  const conn = db.connect();
  try {
    conn.query(`ATTACH '${WORK}' AS target`);
    conn.query("USE target");
    widenToTableModes(conn);
    const [sourceId] = pickRankedSingles(conn, { benchmark: "tpch", scaleFactor: 1, testType: "power", count: 1 });
    const source = fixtureSource(conn, sourceId);
    const platform = conn.query(`SELECT platform_id, platform FROM results WHERE result_id = ${quote(sourceId)}`).toArray()[0].toJSON();
    const externalIds = withExternalRuns ? EXTERNAL_RUNS.map((run) => addExternalRun(conn, source, platform, run)) : [];
    conn.query("CHECKPOINT target");
    conn.query("USE memory");
    conn.query("DETACH target");
    writeFileSync(outputFile, db.copyFileToBuffer(WORK));
    return { nativeId: sourceId, externalIds, benchmark: source.benchmark, scaleFactor: Number(source.scale_factor), platformId: platform.platform_id };
  } finally {
    conn.close();
    rmSync(`${WORK}.wal`, { force: true });
  }
}
