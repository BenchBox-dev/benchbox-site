import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fixtureSchemaVersions, resultSchemaVersionsFromContract, staleBundleMessage } from "./result-schema-versions.mjs";
import { explorerRoot, siteInputsPath } from "./site-inputs.mjs";

const PREVIEW_FIXTURES = `${explorerRoot}/test-fixtures/local-preview`;

export function readResultSchemaVersions() {
  const docContracts = JSON.parse(readFileSync(siteInputsPath("doc-contracts.json"), "utf8"));
  const schemaPath = siteInputsPath("result-bundle.schema.json");
  const resultSchema = existsSync(schemaPath) ? JSON.parse(readFileSync(schemaPath, "utf8")) : null;
  return resultSchemaVersionsFromContract(docContracts, resultSchema);
}

export function assertBundleCoversPreviewFixtures(supported) {
  const { core_sha: coreSha } = JSON.parse(readFileSync(siteInputsPath("manifest.json"), "utf8"));
  const message = staleBundleMessage(supported, fixtureSchemaVersions(readdirSync(PREVIEW_FIXTURES)), coreSha);
  if (message) {
    throw new Error(message);
  }
}
