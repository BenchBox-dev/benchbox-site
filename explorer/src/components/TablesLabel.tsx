import type { CohortFilterFieldSpec } from "@/components/CohortFilterPanel";
import { EXTERNAL_TABLES, NATIVE_TABLES, tableModeOf, tablesValue, type TableModeFields } from "@/lib/tableMode";
import type { TableModeState } from "@/lib/useTableMode";

export function TablesLabel({ row, class: className }: { row: TableModeFields; class?: string }) {
  if (tableModeOf(row) === NATIVE_TABLES) return null;
  return (
    <span class={className} data-testid="tables-label">
      Tables: {tablesValue(row)}
    </span>
  );
}

export function tablesFilterFields(
  id: string,
  { tableMode, hasExternalRanking, setTableMode }: TableModeState,
): CohortFilterFieldSpec[] {
  if (!hasExternalRanking) return [];
  return [
    {
      id,
      testId: id,
      label: "Tables",
      value: tableMode ?? NATIVE_TABLES,
      options: [
        { value: NATIVE_TABLES, label: "Native" },
        { value: EXTERNAL_TABLES, label: "External" },
      ],
      onChange: setTableMode,
    },
  ];
}
