export const NATIVE_TABLES = "native";
export const EXTERNAL_TABLES = "external";
export const TABLES_URL_KEY = "tables";

export type TableMode = typeof NATIVE_TABLES | typeof EXTERNAL_TABLES;

export interface TableModeFields {
  table_mode?: string | null;
  external_format?: string | null;
}

const EXTERNAL_FORMAT_LABELS: Readonly<Record<string, string>> = {
  csv: "CSV",
  dat: "DAT",
  delta: "Delta Lake",
  ducklake: "DuckLake",
  mixed: "mixed formats",
  orc: "ORC",
  tbl: "TBL",
};

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function normalized(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

export function tableModeOf(row: TableModeFields): string {
  return normalized(row.table_mode) || NATIVE_TABLES;
}

export function fileFormatLabel(value: string | null | undefined): string | null {
  const format = normalized(value);
  return format === "" ? null : (EXTERNAL_FORMAT_LABELS[format] ?? capitalize(format));
}

export function tablesValue(row: TableModeFields): string {
  const mode = tableModeOf(row);
  const format = fileFormatLabel(row.external_format);
  return mode === NATIVE_TABLES || format === null ? capitalize(mode) : `${capitalize(mode)} (${format})`;
}

export function platformWithTables(row: TableModeFields & { platform: string }): string {
  const mode = tableModeOf(row);
  if (mode === NATIVE_TABLES) return row.platform;
  return `${row.platform} (${[mode, fileFormatLabel(row.external_format)].filter(Boolean).join(" ")})`;
}

export function tableModeFields(row: TableModeFields): TableModeFields {
  return tableModeOf(row) === NATIVE_TABLES
    ? {}
    : { table_mode: row.table_mode, external_format: row.external_format ?? null };
}

export function parseTableMode(value: string): TableMode {
  return normalized(value) === EXTERNAL_TABLES ? EXTERNAL_TABLES : NATIVE_TABLES;
}
