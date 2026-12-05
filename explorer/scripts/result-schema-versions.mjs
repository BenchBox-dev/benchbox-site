const SCHEMA_VERSION = /^2\.(0|[1-9]\d*)$/;

export function resultSchemaVersionRange(current) {
  const match = SCHEMA_VERSION.exec(String(current));
  if (typeof current !== "string" || !match) {
    throw new Error(`The core bundle's result schema version ${JSON.stringify(current)} is not a 2.x version.`);
  }
  return Array.from({ length: Number(match[1]) + 1 }, (_, minor) => `2.${minor}`);
}

export function resultSchemaVersionsFromContract(docContracts, resultSchema = null) {
  const range = resultSchemaVersionRange(docContracts.result_schema_version);
  const declared = resultSchema?.properties?.result_schema_version?.enum;
  if (declared !== undefined && JSON.stringify(declared) !== JSON.stringify(range)) {
    throw new Error(
      `The core bundle declares result schema ${docContracts.result_schema_version} but its result-bundle.schema.json lists ${JSON.stringify(declared)}.`,
    );
  }
  return range;
}
