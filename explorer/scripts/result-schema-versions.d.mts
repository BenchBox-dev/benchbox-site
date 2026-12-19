export function resultSchemaVersionRange(current: unknown): string[];
export function resultSchemaVersionsFromContract(
  docContracts: { result_schema_version: unknown },
  resultSchema?: { properties?: { result_schema_version?: { enum?: unknown } } } | null,
): string[];
export function fixtureSchemaVersions(fileNames: readonly string[]): string[];
export function staleBundleMessage(supported: readonly string[], fixtureVersions: readonly string[], coreSha: string): string | null;
