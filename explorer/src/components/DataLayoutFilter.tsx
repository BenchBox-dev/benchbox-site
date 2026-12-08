import { useEffect, useState } from "preact/hooks";
import { listDataLayouts } from "@/lib/duckdbQueries";
import { useUrlState } from "@/lib/useUrlState";

export const DATA_LAYOUT_URL_KEY = "layout";

export interface DataLayoutSelection {
  value: string | null;
  layouts: string[] | null;
  discoveryFailed: boolean;
  onChange: (value: string) => void;
}

export function useDataLayoutFilter(benchmark?: string): DataLayoutSelection {
  const [value, setValue] = useUrlState(DATA_LAYOUT_URL_KEY, "");
  const [layouts, setLayouts] = useState<string[] | null>(null);
  const [discoveryFailed, setDiscoveryFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setLayouts(null);
    setDiscoveryFailed(false);
    listDataLayouts(benchmark).then(
      (rows) => { if (!cancelled) setLayouts(rows); },
      () => { if (!cancelled) setDiscoveryFailed(true); },
    );
    return () => { cancelled = true; };
  }, [benchmark]);
  return {
    value: value || null,
    layouts,
    discoveryFailed,
    onChange: (next) => {
      if (next === value) return;
      history.pushState(history.state, "");
      setValue(next);
    },
  };
}

export function DataLayoutFilter({ value, layouts, discoveryFailed, onChange }: DataLayoutSelection) {
  if (discoveryFailed) return <p role="status">Available data layouts could not be loaded.</p>;
  if (!value && !layouts?.length) return null;
  const missing = value !== null && !layouts?.includes(value);
  return (
    <div class="my-3 text-sm">
      <label class="inline-flex max-w-full flex-wrap items-center gap-2">
        <span class="font-medium">Data layout</span>
        <select
          class="min-w-0 max-w-full rounded-md border border-[var(--bb-border-default)] bg-[var(--bb-bg-primary)] px-3 py-1.5"
          value={value ?? ""}
          onChange={(event) => onChange(event.currentTarget.value)}
        >
          <option value="">Historical</option>
          {layouts?.map((layout) => (
            <option key={layout} value={layout}>Native Parquet · {layout.replace(/^native-parquet-/, "")}</option>
          ))}
          {missing && <option value={value}>Requested layout</option>}
        </select>
      </label>
      {missing && layouts !== null && <p role="status">The requested data layout is unavailable in this view.</p>}
    </div>
  );
}
