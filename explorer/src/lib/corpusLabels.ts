import { fmtScore } from "@/utils";

export const CORPUS_COLUMNS = [
  "corpus_lanes",
  "corpus_labels",
  "comparison_identity",
  "comparison_version",
  "observed_engine",
  "row_count_evidence_label",
  "iteration_label",
] as const;

export interface LaneScore {
  lane: string;
  score: number | null;
}

export interface CorpusLabels {
  lanes: string[];
  laneScores: LaneScore[];
  sentences: string[];
  comparisonIdentity: string;
  comparisonVersion: string;
  observedEngine: string | null;
  rowCounts: string | null;
  iteration: string | null;
}

export class CorpusLabelError extends Error {
  constructor(resultId: string, message: string) {
    super(`corpus labels of result ${resultId}: ${message}`);
    this.name = "CorpusLabelError";
  }
}

function textArray(resultId: string, column: string, value: unknown): string[] {
  if (typeof value !== "string") throw new CorpusLabelError(resultId, `${column} must be a JSON array string`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new CorpusLabelError(resultId, `${column} is not valid JSON`);
  }
  if (!Array.isArray(parsed)) throw new CorpusLabelError(resultId, `${column} must be a JSON array`);
  return parsed.map((item) => {
    if (typeof item !== "string" || item.trim() === "") throw new CorpusLabelError(resultId, `${column} holds only non-empty text`);
    return item;
  });
}

function requiredText(resultId: string, column: string, value: unknown): string {
  if (typeof value !== "string" || value.trim() === "") throw new CorpusLabelError(resultId, `${column} must be non-empty text`);
  return value;
}

function optionalText(resultId: string, column: string, value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return requiredText(resultId, column, value);
}

export function parseCorpusLabels(row: Record<string, unknown>, laneScores: readonly LaneScore[] = []): CorpusLabels {
  const resultId = String(row.result_id);
  const lanes = textArray(resultId, "corpus_lanes", row.corpus_lanes);
  return {
    lanes,
    laneScores: lanes.flatMap((lane) => laneScores.filter((score) => score.lane === lane)),
    sentences: textArray(resultId, "corpus_labels", row.corpus_labels),
    comparisonIdentity: requiredText(resultId, "comparison_identity", row.comparison_identity),
    comparisonVersion: requiredText(resultId, "comparison_version", row.comparison_version),
    observedEngine: optionalText(resultId, "observed_engine", row.observed_engine),
    rowCounts: optionalText(resultId, "row_count_evidence_label", row.row_count_evidence_label),
    iteration: optionalText(resultId, "iteration_label", row.iteration_label),
  };
}

function sentenceCase(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function corpusLabelTexts(labels: CorpusLabels | undefined): string[] {
  if (labels === undefined) return [];
  const texts = [...labels.sentences];
  for (const extra of [labels.rowCounts, labels.iteration]) {
    if (extra === null) continue;
    const text = sentenceCase(extra);
    if (!texts.some((existing) => existing.toLowerCase() === text.toLowerCase())) texts.push(text);
  }
  return texts;
}

export function sharedCorpusLabelTexts(labels: ReadonlyMap<string, CorpusLabels>, resultIds: readonly string[]): string[] {
  const [first = [], ...rest] = resultIds.map((id) => corpusLabelTexts(labels.get(id)));
  return first.filter((text) => rest.every((texts) => texts.includes(text)));
}

export function rankedInTexts(labels: CorpusLabels): string[] {
  return labels.lanes.map((lane) => {
    const score = labels.laneScores.find((entry) => entry.lane === lane)?.score ?? null;
    return `${lane.replace(/_/g, " ")} lane: ${score === null ? "no score" : fmtScore(score)}`;
  });
}
