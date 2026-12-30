// @vitest-environment node
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import {
  STARTER_QUERIES,
  STARTER_QUERY_CATEGORIES,
  starterQueriesByCategory,
  type StarterQueryCategory,
} from "@/lib/starterQueries";
import { siteInputsPath } from "@/test/siteInputs";

interface NodeDuckDb {
  instantiate(): Promise<unknown>;
  registerFileBuffer(name: string, buffer: Uint8Array): void;
  connect(): { query(sql: string): unknown };
}

interface NodeDuckDbModule {
  createDuckDB(bundles: unknown, logger: unknown, runtime: unknown): Promise<NodeDuckDb>;
  ConsoleLogger: new (level: number) => unknown;
  LogLevel: { ERROR: number };
  NODE_RUNTIME: unknown;
}

describe("starter queries against the core bundle snapshot", () => {
  const require = createRequire(import.meta.url);
  let run: (sql: string) => unknown;

  beforeAll(async () => {
    const { ConsoleLogger, LogLevel, NODE_RUNTIME, createDuckDB } = require(
      "@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs",
    ) as NodeDuckDbModule;
    const bundle = (name: "mvp" | "eh") => ({
      mainModule: require.resolve(`@duckdb/duckdb-wasm/dist/duckdb-${name}.wasm`),
      mainWorker: "",
    });
    const db = await createDuckDB(
      { mvp: bundle("mvp"), eh: bundle("eh") },
      new ConsoleLogger(LogLevel.ERROR),
      NODE_RUNTIME,
    );
    await db.instantiate();
    db.registerFileBuffer("results.duckdb", readFileSync(siteInputsPath("explorer", "results.duckdb")));
    const conn = db.connect();
    conn.query("ATTACH 'results.duckdb' AS bench (READ_ONLY)");
    run = (sql) => conn.query(sql);
  }, 30_000);

  it.each(STARTER_QUERIES)("$id runs", ({ sql }) => {
    expect(() => run(sql)).not.toThrow();
  });
});

describe("starterQueries", () => {
  it("covers every required analyst category", () => {
    const required: StarterQueryCategory[] = [
      "results",
      "cost_and_deployment",
      "per_query_timings",
      "cohort_comparisons",
      "trust_and_tuning",
      "detail_drilldown",
    ];
    const grouped = starterQueriesByCategory();
    for (const category of required) {
      expect(grouped[category].length, `category ${category}`).toBeGreaterThan(0);
    }
  });

  it("has unique ids across the registry", () => {
    const ids = STARTER_QUERIES.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("only references the canonical bench schema", () => {
    for (const query of STARTER_QUERIES) {
      const tableReferences = query.sql.match(/\bFROM\s+([\w.]+)/gi) ?? [];
      const joinReferences = query.sql.match(/\bJOIN\s+([\w.]+)/gi) ?? [];
      const all = [...tableReferences, ...joinReferences];
      for (const ref of all) {
        const target = ref.split(/\s+/)[1]!;
        if (target.toLowerCase() === "latest") continue;
        expect(target, `query ${query.id}`).toMatch(/^bench\./);
      }
    }
  });

  it("contains no DDL/DML keywords so read-only attach stays honoured", () => {
    const forbidden = /\b(CREATE|INSERT|UPDATE|DELETE|DROP|ALTER|ATTACH|COPY\s+TO|INSTALL|LOAD)\b/i;
    for (const query of STARTER_QUERIES) {
      expect(query.sql, `query ${query.id}`).not.toMatch(forbidden);
    }
  });

  it("labels every category exposed by the registry", () => {
    for (const category of Object.keys(STARTER_QUERY_CATEGORIES) as StarterQueryCategory[]) {
      expect(STARTER_QUERY_CATEGORIES[category]).toBeTruthy();
    }
  });

  it("includes starter templates for normalized cost deployment analysis", () => {
    const costQueries = starterQueriesByCategory().cost_and_deployment;

    expect(costQueries.length).toBeGreaterThan(0);
    expect(costQueries.some((query) => query.sql.includes("normalized_cost_usd"))).toBe(true);
    expect(costQueries.some((query) => query.sql.includes("cost_status"))).toBe(true);
    expect(costQueries.some((query) => query.sql.includes("cloud_provider"))).toBe(true);
  });
});
