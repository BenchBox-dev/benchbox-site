import { randomUUID } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const FIXTURE_PATH = fileURLToPath(new URL("../../test-fixtures/.generated/data/results.duckdb", import.meta.url));

export async function snapshotWithExactMoneyOnly(benchmark: "tpch"): Promise<Buffer> {
  const duckdb = require("@duckdb/duckdb-wasm/blocking");
  const dist = dirname(require.resolve("@duckdb/duckdb-wasm"));
  const db = await duckdb.createDuckDB(
    {
      mvp: { mainModule: join(dist, "duckdb-mvp.wasm"), mainWorker: "" },
      eh: { mainModule: join(dist, "duckdb-eh.wasm"), mainWorker: "" },
    },
    new duckdb.VoidLogger(),
    duckdb.NODE_RUNTIME,
  );
  await db.instantiate();
  const work = join(tmpdir(), `one-definition-${randomUUID()}.duckdb`);
  db.registerFileBuffer(work, new Uint8Array(readFileSync(FIXTURE_PATH)));
  const connection = db.connect();
  try {
    connection.query(`ATTACH '${work}' AS target`);
    for (const table of ["results", "benchmark_rankings"]) {
      connection.query(`UPDATE target.${table} SET money_arithmetic = 'exact' WHERE benchmark = '${benchmark}'`);
    }
    connection.query("CHECKPOINT target");
    connection.query("DETACH target");
    return Buffer.from(db.copyFileToBuffer(work));
  } finally {
    connection.close();
    rmSync(work, { force: true });
    rmSync(`${work}.wal`, { force: true });
  }
}
