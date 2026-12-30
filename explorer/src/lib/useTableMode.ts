import { useEffect, useState } from "preact/hooks";
import { EXTERNAL_TABLES, NATIVE_TABLES, TABLES_URL_KEY, parseTableMode, type TableMode } from "@/lib/tableMode";
import { useUrlState } from "@/lib/useUrlState";

export interface TableModeState {
  tableMode: TableMode | null;
  hasExternalRanking: boolean;
  setTableMode: (value: string) => void;
}

export function useTableMode(hasRankedExternal: (subject: string) => Promise<boolean>, subject = ""): TableModeState {
  const [param, setParam] = useUrlState<string>(TABLES_URL_KEY, "");
  const [available, setAvailable] = useState<{ subject: string; ranked: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const settle = (ranked: boolean) => {
      if (!cancelled) setAvailable({ subject, ranked });
    };
    hasRankedExternal(subject).then(settle, () => settle(false));
    return () => {
      cancelled = true;
    };
  }, [hasRankedExternal, subject]);

  const settled = available !== null && available.subject === subject;
  const hasExternalRanking = settled && available.ranked;
  const requested = parseTableMode(param);
  const tableMode = requested === NATIVE_TABLES ? NATIVE_TABLES : settled ? (hasExternalRanking ? EXTERNAL_TABLES : NATIVE_TABLES) : null;

  return {
    tableMode,
    hasExternalRanking,
    setTableMode: (value) => setParam(parseTableMode(value) === EXTERNAL_TABLES ? EXTERNAL_TABLES : ""),
  };
}
