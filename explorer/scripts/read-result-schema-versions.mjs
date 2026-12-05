import { existsSync, readFileSync } from "node:fs";
import { resultSchemaVersionsFromContract } from "./result-schema-versions.mjs";
import { siteInputsPath } from "./site-inputs.mjs";

export function readResultSchemaVersions() {
  const docContracts = JSON.parse(readFileSync(siteInputsPath("doc-contracts.json"), "utf8"));
  const schemaPath = siteInputsPath("result-bundle.schema.json");
  const resultSchema = existsSync(schemaPath) ? JSON.parse(readFileSync(schemaPath, "utf8")) : null;
  return resultSchemaVersionsFromContract(docContracts, resultSchema);
}
