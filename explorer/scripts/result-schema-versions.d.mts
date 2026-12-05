export function resultSchemaVersionRange(current: unknown): string[];
export function resultSchemaVersionsFromContract(
  docContracts: { result_schema_version: unknown },
  resultSchema?: { properties?: { result_schema_version?: { enum?: unknown } } } | null,
): string[];
