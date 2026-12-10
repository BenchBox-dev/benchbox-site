export const VERSION_CHART_WIDTH = 1120;
export const VERSION_CHART_HEIGHT = 560;

export function versionChartLabelsRendered(labelCount: number, renderedText: string): boolean {
  return labelCount === 0 || renderedText.trim() !== "";
}
