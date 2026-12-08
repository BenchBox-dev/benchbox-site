import { readFileSync } from "node:fs";
import { openBindings } from "../../scripts/read-model-snapshot.mjs";
import { siteInputsPath } from "./site-inputs.mjs";

const EXPECTED_CONTRACT_VERSION = "6";
export const MINIMUM_READ_MODEL_VERSION = 17;
const DATA_LAYOUT_READ_MODEL_VERSION = 24;
export const LATEST_READ_MODEL_VERSION = DATA_LAYOUT_READ_MODEL_VERSION;
const SUPPORTED_RANGE = `${MINIMUM_READ_MODEL_VERSION} through ${LATEST_READ_MODEL_VERSION}`;
const DATA_LAYOUT_RELATIONS = [
  "results",
  "result_detail_metrics",
  "benchmark_rankings",
  "benchmark_matrix_cells",
  "cohort_metadata",
];

export function isSupportedReadModelVersion(version) {
  return Number.isInteger(version) && version >= MINIMUM_READ_MODEL_VERSION && version <= LATEST_READ_MODEL_VERSION;
}
const EXPECTED_NEWER_READ_MODEL_POLICY = "warn-and-continue";
const REQUIRED_FLAGS = ["--data-dir", "--output", "--trust-label", "--visibility"];
const REQUIRED_OUTPUTS = ["results.duckdb", "bundles/{result_id}.json"];
const REMOVED_LEGACY_OUTPUTS = [
  "manifest.json",
  "benchmarks/",
  "details/",
  "compare/",
  "meta_leaderboard.json",
  "short_ids.json",
  "results_schema.json",
];
export const EXPECTED_COMMAND = "uv run -- python _project/scripts/explorer_publish.py build";
const ALIGNMENT_HINT =
  "The core bundle's explorer/contract.json no longer matches explorer/scripts/explorer-build-contract.mjs; " +
  "update the Explorer for the new contract before taking this bundle.";

export function readExplorerBuildContract(file = siteInputsPath("explorer", "contract.json")) {
  let contract;
  try {
    contract = JSON.parse(readFileSync(file, "utf8")).build_contract;
  } catch (error) {
    throw new Error(`Explorer build contract was not readable from ${file}. ${ALIGNMENT_HINT}\n${String(error)}`);
  }
  if (!contract) throw new Error(`Explorer build contract is missing from ${file}. ${ALIGNMENT_HINT}`);

  if (contract.version !== EXPECTED_CONTRACT_VERSION) {
    throw new Error(`Explorer build contract version ${EXPECTED_CONTRACT_VERSION} expected, got ${contract.version}. ${ALIGNMENT_HINT}`);
  }
  if (contract.command !== EXPECTED_COMMAND) {
    throw new Error(`Explorer build contract command ${EXPECTED_COMMAND} expected, got ${contract.command}. ${ALIGNMENT_HINT}`);
  }
  if (!isSupportedReadModelVersion(contract.read_model_version)) {
    throw new Error(`Explorer read-model version ${SUPPORTED_RANGE} expected, got ${contract.read_model_version}. ${ALIGNMENT_HINT}`);
  }
  const compatibility = contract.read_model_compatibility ?? {};
  if (!isSupportedReadModelVersion(compatibility.minimum_supported)) {
    throw new Error(
      `Explorer minimum supported read-model version ${SUPPORTED_RANGE} expected, got ${compatibility.minimum_supported}. ${ALIGNMENT_HINT}`,
    );
  }
  if (compatibility.newer_policy !== EXPECTED_NEWER_READ_MODEL_POLICY) {
    throw new Error(
      `Explorer newer read-model policy ${EXPECTED_NEWER_READ_MODEL_POLICY} expected, got ${compatibility.newer_policy}. ${ALIGNMENT_HINT}`,
    );
  }
  const actualFlags = new Set(contract.flags ?? []);
  for (const flag of REQUIRED_FLAGS) {
    if (!actualFlags.has(flag)) throw new Error(`Explorer build contract missing required flag ${flag}. ${ALIGNMENT_HINT}`);
  }
  const outputs = contract.outputs ?? {};
  assertIncludesAll(outputs.required, REQUIRED_OUTPUTS, "required");
  assertIncludesAll(outputs.removed_legacy, REMOVED_LEGACY_OUTPUTS, "removed_legacy");
  return contract;
}

export async function validateExplorerSnapshot(contract, file = siteInputsPath("explorer", "results.duckdb")) {
  if (contract.read_model_version < DATA_LAYOUT_READ_MODEL_VERSION) return;
  const db = await openBindings();
  const filename = "results.duckdb";
  db.registerFileBuffer(filename, new Uint8Array(readFileSync(file)));
  const conn = db.connect();
  try {
    conn.query(`ATTACH '${filename}' AS bench (READ_ONLY)`);
    assertDataLayoutSnapshot(conn, contract.read_model_version);
  } finally {
    conn.close();
  }
}

export function assertDataLayoutSnapshot(conn, version) {
  const actualVersion = Number(conn.query("SELECT read_model_version FROM bench.metadata LIMIT 1").toArray()[0]?.toJSON().read_model_version);
  if (actualVersion !== version) {
    throw new Error(`Explorer snapshot read-model version ${version} expected, got ${actualVersion}. ${ALIGNMENT_HINT}`);
  }
  const columns = conn.query(
    "SELECT table_name, data_type, is_nullable FROM information_schema.columns" +
      " WHERE table_catalog = 'bench' AND table_schema = 'main' AND column_name = 'data_layout'",
  ).toArray().map((row) => row.toJSON());
  const nullableVarchars = new Set(columns.filter((column) => column.data_type === "VARCHAR" && column.is_nullable === "YES")
    .map((column) => column.table_name));
  for (const relation of DATA_LAYOUT_RELATIONS) {
    if (!nullableVarchars.has(relation)) {
      throw new Error(`Explorer snapshot v${version} requires nullable VARCHAR ${relation}.data_layout. ${ALIGNMENT_HINT}`);
    }
  }
}

function assertIncludesAll(actual, expected, fieldName) {
  if (!Array.isArray(actual)) throw new Error(`Explorer build contract outputs.${fieldName} must be an array. ${ALIGNMENT_HINT}`);
  const actualSet = new Set(actual);
  for (const value of expected) {
    if (!actualSet.has(value)) throw new Error(`Explorer build contract outputs.${fieldName} missing ${value}. ${ALIGNMENT_HINT}`);
  }
}
