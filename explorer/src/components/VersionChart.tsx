import { paletteColor } from "@/lib/chartTheme";
import { primaryMetricHigherIsBetter, primaryMetricLabel, type PrimaryMetric } from "@/lib/displayEligibility";
import { compareVersions, formatMedianScore, formatSpread, medianSettingLabel, type IdentityMedian } from "@/lib/identityMedians";
import { useElementSize } from "@/lib/useElementSize";
import { VERSION_CHART_HEIGHT, VERSION_CHART_WIDTH } from "@/lib/versionChartFrame";

const PAD = 24;
const LINE_H = 18;
const AXIS_LABEL_W = 72;
const X_AXIS_H = 40;
const CHAR_W = 6.6;
const LEGEND_SWATCH = 22;
const MIN_PLOT_H = 160;
const CAPTION = "BenchBox Results Explorer. Each point scores the per-query median times of one version's ranked runs.";

interface Props {
  title: string;
  subtitle: string;
  labels: readonly string[];
  metric: PrimaryMetric;
  medians: readonly IdentityMedian[];
}

interface Series {
  key: string;
  label: string;
  color: string;
  points: IdentityMedian[];
}

function wrap(items: readonly string[], width: number, separator: string): string[] {
  const lines: string[] = [];
  for (const item of items) {
    const last = lines.at(-1);
    if (last !== undefined && (last.length + separator.length + item.length) * CHAR_W <= width) {
      lines[lines.length - 1] = `${last}${separator}${item}`;
    } else {
      lines.push(item);
    }
  }
  return lines;
}

function niceStep(max: number): number {
  const rough = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  return ([1, 2, 5, 10].map((factor) => factor * magnitude).find((step) => step >= rough) ?? rough);
}

function legendRows(series: readonly Series[], extra: readonly string[], width: number): { label: string; color: string | null }[][] {
  const items = [...series.map((entry) => ({ label: entry.label, color: entry.color })), ...extra.map((label) => ({ label, color: null }))];
  const rows: { label: string; color: string | null }[][] = [];
  let used = 0;
  for (const item of items) {
    const itemWidth = LEGEND_SWATCH + 8 + item.label.length * CHAR_W + 24;
    if (rows.length === 0 || used + itemWidth > width) {
      rows.push([]);
      used = 0;
    }
    rows.at(-1)!.push(item);
    used += itemWidth;
  }
  return rows;
}

export function VersionChart({ title, subtitle, labels, metric, medians }: Props) {
  const [containerRef, { width: containerWidth }] = useElementSize(VERSION_CHART_WIDTH);
  const width = Math.max(320, Math.min(VERSION_CHART_WIDTH, Math.round(containerWidth)));
  const innerW = width - PAD * 2;
  const higherIsBetter = primaryMetricHigherIsBetter(metric);

  const versions = [...new Set(medians.map((median) => median.comparison_version))].sort(compareVersions);
  const lanes = new Set(medians.map((median) => median.lane));
  const seriesByKey = new Map<string, Series>();
  for (const median of medians) {
    const key = [median.variant_id, median.tuning_mode, median.lane].join("\u0000");
    const series = seriesByKey.get(key) ?? {
      key,
      label: lanes.size > 1 ? `${medianSettingLabel(median)} (${median.lane.replace(/_/g, " ")} lane)` : medianSettingLabel(median),
      color: paletteColor(seriesByKey.size),
      points: [],
    };
    series.points.push(median);
    seriesByKey.set(key, series);
  }
  const series = [...seriesByKey.values()].map((entry) => ({
    ...entry,
    points: entry.points
      .filter((median) => median.median_score !== null)
      .sort((a, b) => compareVersions(a.comparison_version, b.comparison_version)),
  }));
  const hasPreRelease = medians.some((median) => !median.version_is_release && median.median_score !== null);

  const labelLines = wrap(labels, innerW, " · ");
  const captionLines = wrap(CAPTION.split(" "), innerW, " ");
  const legend = legendRows(series, hasPreRelease ? ["Hollow point: pre-release build"] : [], innerW);
  const titleY = PAD + 16;
  const subtitleY = titleY + 22;
  const labelsTop = subtitleY + 8;
  const plotTop = labelsTop + labelLines.length * LINE_H + 40;
  const legendH = legend.length * LINE_H + 4;
  const captionH = captionLines.length * LINE_H;
  const height = Math.max(VERSION_CHART_HEIGHT, plotTop + MIN_PLOT_H + X_AXIS_H + legendH + captionH + PAD);
  const captionY = height - PAD - captionH + LINE_H;
  const legendTop = captionY - LINE_H - legendH;
  const plotBottom = legendTop - X_AXIS_H;
  const plotLeft = PAD + AXIS_LABEL_W;
  const plotRight = width - PAD;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const values = series.flatMap((entry) => entry.points.map((median) => median.median_score!));
  const step = niceStep(Math.max(...values, Number.MIN_VALUE));
  const yMax = Math.max(step, Math.ceil((Math.max(...values, 0) * 1.05) / step) * step);
  const ticks = Array.from({ length: Math.round(yMax / step) + 1 }, (_, index) => index * step);
  const xFor = (version: string) => plotLeft + ((versions.indexOf(version) + 0.5) / versions.length) * plotW;
  const yFor = (value: number) => plotBottom - (value / yMax) * plotH;
  const axisText = (value: number) => (value === 0 ? "0" : formatMedianScore(value, metric));
  const direction = higherIsBetter ? "higher is better" : "lower is better";

  return (
    <div ref={containerRef} class="w-full">
      <figure
        data-testid="version-chart"
        data-label-count={labels.length}
        class="m-0 overflow-hidden rounded-md border border-[var(--bb-data-border)] bg-[var(--bb-surface-data)]"
        style={{ width: `${width}px`, height: `${height}px` }}
      >
        <svg
          class="bb-chart-svg block"
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${title}. ${subtitle}. ${primaryMetricLabel(metric)} by version, one line per engine setting.`}
        >
          <text x={PAD} y={titleY} style={{ fontSize: "16px", fontWeight: 600, fill: "var(--bb-data-fg-primary)" }}>
            {title}
          </text>
          <text x={PAD} y={subtitleY} style={{ fontSize: "12px", fill: "var(--bb-data-fg-muted)" }}>
            {subtitle}
          </text>
          <g data-testid="version-chart-labels">
            {labelLines.map((line, index) => (
              <text
                key={line}
                x={PAD}
                y={labelsTop + (index + 1) * LINE_H}
                style={{ fontSize: "12px", fontWeight: 500, fill: "var(--bb-data-fg-primary)" }}
              >
                {line}
              </text>
            ))}
          </g>

          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={plotLeft} x2={plotRight} y1={yFor(tick)} y2={yFor(tick)} stroke="var(--bb-chart-grid)" stroke-width={1} />
              <text
                x={plotLeft - 8}
                y={yFor(tick) + 4}
                text-anchor="end"
                style={{ fontSize: "11px", fill: "var(--bb-chart-label-muted)" }}
              >
                {axisText(tick)}
              </text>
            </g>
          ))}
          <text
            x={PAD}
            y={plotTop - 16}
            style={{ fontSize: "11px", fill: "var(--bb-chart-axis)" }}
          >
            {`${primaryMetricLabel(metric)} (median, ${direction})`}
          </text>

          {versions.map((version) => (
            <text
              key={version}
              x={xFor(version)}
              y={plotBottom + 20}
              text-anchor="middle"
              data-testid="version-chart-version"
              style={{ fontSize: "11px", fill: "var(--bb-chart-axis)" }}
            >
              {version}
            </text>
          ))}
          <text x={plotRight} y={plotBottom + 36} text-anchor="end" style={{ fontSize: "11px", fill: "var(--bb-chart-label-muted)" }}>
            Version
          </text>

          {series.map((entry) => (
            <g key={entry.key} data-testid="version-chart-series" data-series={entry.label}>
              {entry.points.length > 1 && (
                <path
                  d={entry.points
                    .map((median, index) => `${index === 0 ? "M" : "L"}${xFor(median.comparison_version).toFixed(1)},${yFor(median.median_score!).toFixed(1)}`)
                    .join(" ")}
                  stroke={entry.color}
                  stroke-width={2.5}
                  fill="none"
                  stroke-linejoin="round"
                />
              )}
              {entry.points.map((median) => {
                const text = `${entry.label} ${median.comparison_version}: ${formatMedianScore(median.median_score, metric)}, ${
                  median.run_count === 1 ? "1 ranked run" : `${median.run_count} ranked runs, ${formatSpread(median)}`
                }`;
                return (
                  <circle
                    key={median.comparison_version}
                    data-testid="version-chart-point"
                    data-version={median.comparison_version}
                    cx={xFor(median.comparison_version)}
                    cy={yFor(median.median_score!)}
                    r={5}
                    fill={median.version_is_release ? entry.color : "var(--bb-surface-data)"}
                    stroke={entry.color}
                    stroke-width={2}
                    tabIndex={0}
                    aria-label={text}
                  >
                    <title>{text}</title>
                  </circle>
                );
              })}
            </g>
          ))}

          <g data-testid="version-chart-legend">
            {legend.map((row, rowIndex) => {
              let x = PAD;
              return row.map((item) => {
                const itemX = x;
                x += LEGEND_SWATCH + 8 + item.label.length * CHAR_W + 24;
                const y = legendTop + (rowIndex + 1) * LINE_H;
                return (
                  <g key={item.label} data-testid="version-chart-legend-item">
                    {item.color ? (
                      <line x1={itemX} x2={itemX + LEGEND_SWATCH} y1={y - 4} y2={y - 4} stroke={item.color} stroke-width={3} />
                    ) : (
                      <circle cx={itemX + LEGEND_SWATCH / 2} cy={y - 4} r={4.5} fill="var(--bb-surface-data)" stroke="var(--bb-data-fg-muted)" stroke-width={2} />
                    )}
                    <text x={itemX + LEGEND_SWATCH + 8} y={y} style={{ fontSize: "12px", fill: "var(--bb-data-fg-primary)" }}>
                      {item.label}
                    </text>
                  </g>
                );
              });
            })}
          </g>
          <text y={captionY} style={{ fontSize: "11px", fill: "var(--bb-chart-label-muted)" }}>
            {captionLines.map((line, index) => (
              <tspan key={line} x={PAD} dy={index === 0 ? 0 : LINE_H}>
                {line}
              </tspan>
            ))}
          </text>
        </svg>
      </figure>
    </div>
  );
}
