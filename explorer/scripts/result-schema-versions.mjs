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

const FIXTURE_NAME = /^result-schema-(2\.(?:0|[1-9]\d*))\.json$/;

export function fixtureSchemaVersions(fileNames) {
  return fileNames.flatMap((name) => FIXTURE_NAME.exec(name)?.[1] ?? []);
}

export function staleBundleMessage(supported, fixtureVersions, coreSha) {
  const missing = fixtureVersions.filter((version) => !supported.includes(version));
  if (missing.length === 0) {
    return null;
  }
  const needed = missing.reduce((latest, version) => (Number(version.slice(2)) > Number(latest.slice(2)) ? version : latest));
  return `The core bundle (core commit ${coreSha}) lists result schemas up to ${supported.at(-1)}, but the test fixtures need ${needed}. Run npm run bundle:fetch at the repository root.`;
}
