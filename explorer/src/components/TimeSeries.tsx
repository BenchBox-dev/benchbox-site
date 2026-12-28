import type { ChartHistoricalEntry } from "@/lib/chartRegistry";
import { useElementSize } from "@/lib/useElementSize";
import { axisLabelAnchor, chartFrame } from "@/lib/chartFrame";
import { assignRunColorSlots, paletteColor } from "@/lib/chartTheme";
import { primaryMetricHigherIsBetter, primaryMetricLabel, primaryMetricValue, type PrimaryMetric } from "@/lib/displayEligibility";
import { formatTuningMode } from "@/lib/displayLabels";
import { median } from "@/lib/measurementBasis";
import { moneyStorageLabel } from "@/lib/moneyArithmetic";
import { formatLatencyMs, formatScoreMetric, formatLatencyAxisLabels } from "@/lib/metricFormatters";
import { formatRunDateWithAge } from "@/lib/runAge";
import { resultIdentityAriaLabel, resultReceiptHref, visibleResultIdForRow } from "@/lib/resultLinks";
import { useCorpusLabels } from "@/lib/useCorpusLabels";

const LABEL_W = 58;
const AXIS_H = 32;
const PADDING_TOP = 16;
const PADDING_RIGHT = 12;
const CHART_H = 160;

interface Props {
  entries: ChartHistoricalEntry[];
  primaryMetric?: PrimaryMetric;
}

interface SeriesPoint {
  date: string;
  entries: ChartHistoricalEntry[];
  value: number;
  title: string;
}

interface Series {
  key: string;
  label: string;
  color: string;
  points: SeriesPoint[];
}

export function TimeSeries({ entries, primaryMetric }: Props) {
  const [containerRef, { width: containerWidth }] = useElementSize(320);
  const corpusLabels = useCorpusLabels();
  const frame = chartFrame(containerWidth);
  const w = frame.width;

  const metric = primaryMetric ?? "display_geomean_ms";
  const higherIsBetter = primaryMetricHigherIsBetter(metric);

  const seenIds = new Set<string>();
  const byIdentity = new Map<string, { label: string; platformId: string; runs: number; days: Map<string, { entry: ChartHistoricalEntry; value: number }[]> }>();
  for (const entry of entries) {
    if (seenIds.has(entry.result_id)) continue;
    seenIds.add(entry.result_id);
    const value = primaryMetricValue(entry, metric);
    if (value === null) continue;
    const identity = corpusLabels.labels.get(entry.result_id)?.comparisonIdentity;
    const tuningMode = entry.tuning_mode ?? "notuning";
    const key = JSON.stringify([
      identity ?? entry.platform_id,
      tuningMode,
      entry.storage_format ?? null,
      entry.money_arithmetic ?? null,
      entry.money_float_exceptions ?? null,
    ]);
    let series = byIdentity.get(key);
    if (!series) {
      const baseLabel = identity ?? entry.platform;
      const label = [
        baseLabel,
        tuningMode === "notuning" ? null : formatTuningMode(tuningMode),
        entry.storage_format,
        moneyStorageLabel(entry.money_arithmetic),
        entry.money_float_exceptions ? `Floating-point exceptions: ${entry.money_float_exceptions}` : null,
      ].filter(Boolean).join(" · ");
      series = { label, platformId: entry.platform_id, runs: 0, days: new Map() };
      byIdentity.set(key, series);
    }
    const runs = series.days.get(entry.run_date) ?? [];
    runs.push({ entry, value });
    series.days.set(entry.run_date, runs);
    series.runs++;
  }
  const trendable = [...byIdentity].filter(([, series]) => series.runs >= 2);
  const slotByKey = assignRunColorSlots(
    trendable.map(([key, series]) => ({ result_id: key, platform_id: series.platformId, platform: series.label })),
  );
  const allSeries: Series[] = trendable.map(([key, series], index) => ({
    key,
    label: series.label,
    color: paletteColor(slotByKey.get(key) ?? index),
    points: [...series.days].sort(([a], [b]) => a.localeCompare(b)).map(([date, runs]) => {
      const value = median(runs.map((run) => run.value))!;
      const label = runs.length === 1
        ? `public ID ${visibleResultIdForRow(runs[0]!.entry)}`
        : `median of ${runs.length} runs`;
      return {
        date,
        entries: runs.map((run) => run.entry),
        value,
        title: `${series.label} · ${formatRunDateWithAge(date)} · ${label}: ${formatMetricValue(value, metric)}`,
      };
    }),
  }));

  if (allSeries.length === 0) {
    return (
      <p class="text-sm text-[var(--bb-data-fg-subtle)] italic">
        Not enough historical data for a trend chart (need ≥2 runs of one platform version).
      </p>
    );
  }

  const allDates = [...new Set(allSeries.flatMap((s) => s.points.map((p) => p.date)))].sort();
  const dateIndex = new Map<string, number>(allDates.map((d, i) => [d, i]));
  const allValues = allSeries.flatMap((s) => s.points.map((p) => p.value));
  const minVal = Math.min(...allValues);
  const maxVal = Math.max(...allValues);
  const valPad = (maxVal - minVal) * 0.08 || maxVal * 0.08 || 1;
  const yMin = Math.max(0, minVal - valPad);
  const yMax = maxVal + valPad;
  const yRange = yMax - yMin || 1;

  const plotW = w - LABEL_W - PADDING_RIGHT;
  const totalH = PADDING_TOP + CHART_H + AXIS_H;

  function xFor(date: string): number {
    if (allDates.length === 1) return LABEL_W + plotW / 2;
    return LABEL_W + ((dateIndex.get(date) ?? 0) / (allDates.length - 1)) * plotW;
  }

  function yFor(val: number): number {
    const normalized = (val - yMin) / yRange;
    const pos = higherIsBetter ? normalized : 1 - normalized;
    return PADDING_TOP + CHART_H * (1 - pos);
  }

  const metricLabel = trendMetricLabel(metric);
  const yTicks = [yMin, (yMin + yMax) / 2, yMax];
  const latencyLabels = formatLatencyAxisLabels(yTicks);

  const step = Math.ceil(allDates.length / 7);
  const shownDates = allDates.filter((_, i) => i % step === 0 || i === allDates.length - 1);

  return (
    <div ref={containerRef} class="w-full">
      <svg
        class="bb-chart-svg"
        width="100%"
        height={totalH}
        viewBox={`0 0 ${w} ${totalH}`}
        role="img"
        aria-label={`${metricLabel} trend over time`}
      >
        {yTicks.map((val, index) => {
          const y = yFor(val);
          const label = higherIsBetter ? formatScoreMetric(metric, val) : latencyLabels[index];
          return (
            <g key={val}>
              <line
                x1={LABEL_W}
                y1={y}
                x2={w - PADDING_RIGHT}
                y2={y}
                stroke="var(--bb-chart-grid)"
                stroke-width={1}
              />
              <text
                x={LABEL_W - 4}
                y={y + 4}
                text-anchor="end"
                style={{ fontSize: "9px", fill: "var(--bb-chart-label-muted)" }}
              >
                {label}
              </text>
            </g>
          );
        })}

        {allSeries.map((s) => {
          const d = s.points
            .map((p, i) => `${i === 0 ? "M" : "L"}${xFor(p.date).toFixed(1)},${yFor(p.value).toFixed(1)}`)
            .join(" ");
          return (
            <g key={s.key} data-testid="time-series-series" data-series={s.label}>
              <path d={d} stroke={s.color} stroke-width={2} fill="none" stroke-linejoin="round" />
              {s.points.map((p) => {
                const entry = p.entries.length === 1 ? p.entries[0]! : null;
                const dot = (
                  <circle
                    data-result-id={entry?.result_id}
                    data-run-count={p.entries.length}
                    aria-label={p.title}
                    cx={xFor(p.date)}
                    cy={yFor(p.value)}
                    r={3}
                    fill={s.color}
                  >
                    <title>{p.title}</title>
                  </circle>
                );
                return entry ? (
                  <a key={p.date} href={resultReceiptHref(entry)} aria-label={resultIdentityAriaLabel(entry, "receipt")}>
                    {dot}
                  </a>
                ) : <g key={p.date}>{dot}</g>;
              })}
            </g>
          );
        })}

        <g transform={`translate(0, ${PADDING_TOP + CHART_H})`}>
          <line x1={LABEL_W} y1={0} x2={w - PADDING_RIGHT} y2={0} stroke="var(--bb-chart-grid)" stroke-width={1} />
          {shownDates.map((date) => {
            const x = xFor(date);
            return (
              <g key={date}>
                <line x1={x} y1={0} x2={x} y2={4} stroke="var(--bb-chart-label-muted)" stroke-width={1} />
                <text
                  x={x}
                  y={20}
                  text-anchor={axisLabelAnchor(x, w)}
                  aria-label={formatRunDateWithAge(date)}
                  style={{ fontSize: "9px", fill: "var(--bb-chart-axis)" }}
                >
                  <title>{formatRunDateWithAge(date)}</title>
                  {date.slice(5)}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      <div class="mt-1 flex flex-wrap gap-4 text-xs text-[var(--bb-data-fg-muted)]">
        {allSeries.map((s) => (
          <span key={s.key} class="flex items-center gap-1.5" data-testid="time-series-legend-item">
            <span class="inline-block w-5 border-t-2" style={{ borderColor: s.color }} />
            <span>{s.label}</span>
          </span>
        ))}
      </div>
      {allSeries.some((s) => s.points.some((p) => p.entries.length > 1)) && (
        <div class="mt-1 text-xs text-[var(--bb-data-fg-muted)]" data-testid="time-series-same-day-note">
          <p>Each point shows the median for one day and identity.</p>
          {allSeries.flatMap((s) => s.points.filter((p) => p.entries.length > 1).map((p) => (
            <details key={`${s.key}\u0000${p.date}`} data-testid="time-series-day-runs">
              <summary class="cursor-pointer">{s.label} · {p.date} · {p.entries.length} runs</summary>
              <ul>
                {p.entries.map((entry) => (
                  <li key={entry.result_id}>
                    <a href={resultReceiptHref(entry)} aria-label={resultIdentityAriaLabel(entry, "receipt")}>
                      {visibleResultIdForRow(entry)}
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          )))}
        </div>
      )}
    </div>
  );
}

function trendMetricLabel(metric: PrimaryMetric): string {
  return metric === "display_geomean_ms" ? "Geomean latency" : primaryMetricLabel(metric);
}

function formatMetricValue(value: number, metric: PrimaryMetric): string {
  return metric !== "display_geomean_ms" ? formatScoreMetric(metric, value) : formatLatencyMs(value).valueText;
}
