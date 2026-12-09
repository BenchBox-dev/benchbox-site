import { memoizedSnapshotQueryRows } from "@/lib/duckdbQueries";
import { CORPUS_COLUMNS, parseCorpusLabels, type CorpusLabels, type LaneScore } from "@/lib/corpusLabels";

const CORPUS_READ_MODEL_VERSION = 21;

const parsed = new WeakMap<object, ReadonlyMap<string, CorpusLabels>>();

export async function hasCorpusReadModel(): Promise<boolean> {
  const [metadata] = await memoizedSnapshotQueryRows<{ read_model_version: number }>("corpus-read-model", {
    sql: "SELECT read_model_version FROM bench.metadata LIMIT 1",
  });
  return Number(metadata?.read_model_version ?? 0) >= CORPUS_READ_MODEL_VERSION;
}

export async function loadCorpusLabels(): Promise<ReadonlyMap<string, CorpusLabels>> {
  if (!(await hasCorpusReadModel())) return new Map();
  const [rows, scoreRows] = await Promise.all([
    memoizedSnapshotQueryRows<Record<string, unknown>>("corpus-labels", {
      sql: `SELECT result_id, ${CORPUS_COLUMNS.join(", ")} FROM bench.results`,
    }),
    memoizedSnapshotQueryRows<{ result_id: string; lane: string; score: number | null }>("corpus-lane-scores", {
      sql: "SELECT result_id, lane, score FROM bench.result_lane_scores",
    }),
  ]);
  let labels = parsed.get(rows);
  if (labels === undefined) {
    const scores = new Map<string, LaneScore[]>();
    for (const row of scoreRows) {
      const id = String(row.result_id);
      scores.set(id, [...(scores.get(id) ?? []), { lane: String(row.lane), score: row.score === null ? null : Number(row.score) }]);
    }
    const built = new Map<string, CorpusLabels>();
    for (const row of rows) built.set(String(row.result_id), parseCorpusLabels(row, scores.get(String(row.result_id))));
    labels = built;
    parsed.set(rows, labels);
  }
  return labels;
}
