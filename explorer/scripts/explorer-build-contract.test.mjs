// @vitest-environment node
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { openBindings } from "../../scripts/read-model-snapshot.mjs";
import {
  assertDataLayoutSnapshot,
  LATEST_READ_MODEL_VERSION,
  MINIMUM_READ_MODEL_VERSION,
  readExplorerBuildContract,
  validateExplorerSnapshot,
} from "./explorer-build-contract.mjs";

function writeContract(overrides = {}) {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "build-contract-")), "contract.json");
  writeFileSync(
    file,
    JSON.stringify({
      build_contract: {
        version: "6",
        read_model_version: MINIMUM_READ_MODEL_VERSION,
        read_model_compatibility: { minimum_supported: MINIMUM_READ_MODEL_VERSION, newer_policy: "warn-and-continue" },
        command: "uv run -- python _project/scripts/explorer_publish.py build",
        flags: ["--data-dir", "--output", "--trust-label", "--visibility"],
        outputs: {
          required: ["results.duckdb", "bundles/{result_id}.json"],
          removed_legacy: [
            "manifest.json",
            "benchmarks/",
            "details/",
            "compare/",
            "meta_leaderboard.json",
            "short_ids.json",
            "results_schema.json",
          ],
        },
        ...overrides,
      },
    }),
  );
  return file;
}

describe("accepted read-model versions", () => {
  it.each([17, 22, 23, 24])("accepts read model %i", (version) => {
    expect(readExplorerBuildContract(writeContract({ read_model_version: version })).read_model_version).toBe(version);
  });
});

describe("layout snapshot schema", () => {
  it("leaves older already-supported snapshot shapes unchanged", async () => {
    await expect(validateExplorerSnapshot({ read_model_version: 23 }, "unused.duckdb")).resolves.toBeUndefined();
  });

  it("requires all v24 relations to expose a nullable string layout", async () => {
    const db = await openBindings();
    const conn = db.connect();
    try {
      conn.query("ATTACH ':memory:' AS bench");
      conn.query("CREATE TABLE bench.metadata AS SELECT 24 AS read_model_version");
      conn.query("CREATE TABLE bench.results (data_layout VARCHAR)");
      conn.query("CREATE VIEW bench.result_detail_metrics AS SELECT data_layout FROM bench.results");
      conn.query("CREATE TABLE bench.benchmark_rankings (data_layout VARCHAR)");
      conn.query("CREATE TABLE bench.benchmark_matrix_cells (data_layout VARCHAR)");
      expect(() => assertDataLayoutSnapshot(conn, 24)).toThrow(/cohort_metadata\.data_layout/);
      conn.query("CREATE TABLE bench.cohort_metadata (data_layout BIGINT)");
      expect(() => assertDataLayoutSnapshot(conn, 24)).toThrow(/nullable VARCHAR cohort_metadata\.data_layout/);
      conn.query("DROP TABLE bench.cohort_metadata");
      conn.query("CREATE TABLE bench.cohort_metadata (data_layout VARCHAR NOT NULL)");
      expect(() => assertDataLayoutSnapshot(conn, 24)).toThrow(/nullable VARCHAR cohort_metadata\.data_layout/);
      conn.query("ALTER TABLE bench.cohort_metadata ALTER COLUMN data_layout DROP NOT NULL");
      assertDataLayoutSnapshot(conn, 24);
      conn.query("UPDATE bench.metadata SET read_model_version = 23");
      expect(() => assertDataLayoutSnapshot(conn, 24)).toThrow(/version 24 expected, got 23/);
    } finally {
      conn.close();
    }
  });
});

describe("readExplorerBuildContract", () => {
  it("accepts a contract equal to the minimum pin", () => {
    expect(readExplorerBuildContract(writeContract()).read_model_version).toBe(MINIMUM_READ_MODEL_VERSION);
  });

  it("accepts the latest read model with its own minimum", () => {
    const contract = readExplorerBuildContract(
      writeContract({
        read_model_version: LATEST_READ_MODEL_VERSION,
        read_model_compatibility: { minimum_supported: LATEST_READ_MODEL_VERSION, newer_policy: "warn-and-continue" },
      }),
    );
    expect(contract.read_model_version).toBe(LATEST_READ_MODEL_VERSION);
  });

  it("accepts the latest read model while the minimum stays at the oldest supported", () => {
    expect(readExplorerBuildContract(writeContract({ read_model_version: LATEST_READ_MODEL_VERSION })).read_model_version).toBe(
      LATEST_READ_MODEL_VERSION,
    );
  });

  it("rejects a contract one version newer than the latest with the alignment hint", () => {
    expect(() => readExplorerBuildContract(writeContract({ read_model_version: LATEST_READ_MODEL_VERSION + 1 }))).toThrow(
      /update the Explorer for the new contract before taking this bundle/,
    );
  });

  it("rejects a contract older than the minimum with the alignment hint", () => {
    expect(() => readExplorerBuildContract(writeContract({ read_model_version: MINIMUM_READ_MODEL_VERSION - 1 }))).toThrow(
      /update the Explorer for the new contract before taking this bundle/,
    );
  });

  it("rejects a minimum_supported outside the supported range", () => {
    expect(() =>
      readExplorerBuildContract(
        writeContract({ read_model_compatibility: { minimum_supported: LATEST_READ_MODEL_VERSION + 1, newer_policy: "warn-and-continue" } }),
      ),
    ).toThrow(/minimum supported read-model version/);
  });

  it("keeps warn-and-continue as the newer-snapshot policy", () => {
    expect(() =>
      readExplorerBuildContract(
        writeContract({
          read_model_compatibility: { minimum_supported: MINIMUM_READ_MODEL_VERSION, newer_policy: "halt" },
        }),
      ),
    ).toThrow(/newer read-model policy warn-and-continue expected/);
  });
});
