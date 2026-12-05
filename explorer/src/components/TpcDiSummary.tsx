import { useEffect, useState } from "preact/hooks";
import type { DetailResult } from "@/types";
import { fmtScoreCompact, fmtScoreExact } from "@/utils";
import {
  SCALE_BELOW_TPC_MINIMUM_LABEL,
  TPC_DI_METRIC_NAME,
  TPC_DI_PHASE_ROWS,
  TPC_DI_RESULT_LABEL,
  TPC_DI_MINIMUM_SCALE,
  tpcDiMetricsFromBundle,
  type TpcDiPhaseRates,
} from "@/lib/tpcDi";

type PhaseRatesState =
  | { status: "loading" }
  | { status: "ready"; rates: TpcDiPhaseRates | null }
  | { status: "failed" };

function usePhaseRates(detail: DetailResult): PhaseRatesState {
  const recorded = detail.tpc_di_phase_rates;
  const bundleUrl = detail.bundle_download_url;
  const [state, setState] = useState<PhaseRatesState>(
    recorded !== undefined ? { status: "ready", rates: recorded } : { status: "loading" },
  );
  useEffect(() => {
    if (recorded !== undefined) {
      setState({ status: "ready", rates: recorded });
      return undefined;
    }
    if (!bundleUrl) {
      setState({ status: "ready", rates: null });
      return undefined;
    }
    const controller = new AbortController();
    setState({ status: "loading" });
    fetch(bundleUrl, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<unknown>;
      })
      .then((bundle) => {
        if (controller.signal.aborted) return;
        const metrics = tpcDiMetricsFromBundle(bundle);
        setState({
          status: "ready",
          rates: metrics === null ? null : { th: metrics.th, ti1: metrics.ti1, ti2: metrics.ti2 },
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || (error instanceof DOMException && error.name === "AbortError")) return;
        setState({ status: "failed" });
      });
    return () => controller.abort();
  }, [recorded, bundleUrl]);
  return state;
}

function valueText(value: number | null | undefined, unavailable: string): string {
  return value === null || value === undefined ? unavailable : fmtScoreCompact(value);
}

export function TpcDiSummary({ detail, showDerivedLabel }: { detail: DetailResult; showDerivedLabel: boolean }) {
  const phaseRates = usePhaseRates(detail);
  const subscale = detail.scale_factor < TPC_DI_MINIMUM_SCALE;
  const rates = phaseRates.status === "ready" ? phaseRates.rates : null;
  const unavailable = phaseRates.status === "loading" ? "Loading…" : "Not recorded";
  return (
    <section class="card mb-8" aria-label="TPC-DI metrics" data-testid="tpcdi-summary">
      <h2 class="text-base font-semibold text-[var(--bb-data-fg-primary)]">{TPC_DI_METRIC_NAME}</h2>
      <p class="mt-1 text-xs text-[var(--bb-data-fg-muted)]">
        Rows per second: the square root of TH times the lower of TI1 and TI2. Higher is better.
      </p>
      <ul class="mt-3 flex flex-wrap gap-1" aria-label="TPC-DI result labels" data-testid="tpcdi-labels">
        {showDerivedLabel && (
          <li
            class="inline-flex items-center rounded border border-[var(--bb-data-border)] bg-[var(--bb-surface-data-muted)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--bb-data-fg-muted)]"
            data-testid="tpcdi-derived-label"
          >
            {TPC_DI_RESULT_LABEL}
          </li>
        )}
        {subscale && (
          <li
            class="inline-flex items-center rounded border border-[var(--bb-data-border)] bg-[var(--bb-surface-data-muted)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--bb-data-fg-muted)]"
            data-testid="tpcdi-subscale-label"
          >
            {SCALE_BELOW_TPC_MINIMUM_LABEL}
          </li>
        )}
      </ul>
      <dl class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
        <div class="rounded-lg panel-muted px-4 py-3" data-testid="tpcdi-metric-tpc_di_rps">
          <dt class="text-xs font-semibold uppercase tracking-wide text-[var(--bb-data-fg-subtle)]">{TPC_DI_METRIC_NAME}</dt>
          <dd
            data-testid="tpcdi-value-tpc_di_rps"
            class="mt-1 font-mono text-lg font-semibold text-[var(--bb-data-fg-primary)]"
            title={detail.tpc_di_rps ? `Exact ${TPC_DI_METRIC_NAME}: ${fmtScoreExact(detail.tpc_di_rps)}` : undefined}
          >
            {valueText(detail.tpc_di_rps, "Not recorded")}
          </dd>
          <dd class="mt-1 text-xs text-[var(--bb-data-fg-muted)]">Primary metric</dd>
        </div>
        {TPC_DI_PHASE_ROWS.map((row) => {
          const value = rates?.[row.key] ?? null;
          return (
            <div class="rounded-lg panel-muted px-4 py-3" key={row.key} data-testid={`tpcdi-metric-${row.key}`}>
              <dt class="text-xs font-semibold uppercase tracking-wide text-[var(--bb-data-fg-subtle)]">{row.name}</dt>
              <dd
                data-testid={`tpcdi-value-${row.key}`}
                class="mt-1 font-mono text-lg font-semibold text-[var(--bb-data-fg-primary)]"
                title={value === null ? undefined : `Exact ${row.name}: ${fmtScoreExact(value)}`}
              >
                {valueText(value, unavailable)}
              </dd>
              <dd class="mt-1 text-xs text-[var(--bb-data-fg-muted)]">{row.description}</dd>
            </div>
          );
        })}
      </dl>
      {phaseRates.status === "failed" && (
        <p class="mt-3 text-xs text-[var(--bb-tone-warning-fg)]" role="note" data-testid="tpcdi-phase-rates-failed">
          The phase throughputs could not be read from the result bundle.
        </p>
      )}
    </section>
  );
}
