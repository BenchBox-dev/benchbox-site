# Post outline: LIMIT is not sampling: what you save and what you lose

- **Series:** `benchbox-in-action`, post 11 ([Article](../../../blog/2027-01-05-limit-is-not-sampling.md))
- **Audience:** Analysts and data engineers who write SQL against large tables.
- **Type:** `technical-challenge` (~1,100 words of prose; reference material lives in `docs/benchmarks/sampling.md`).
- **Release gate:** `requires_release: 0.6.1` (needs core PRs #5152 and #5241 and a publication date).
- **Publish-time link:** Wire the published link to Post 12 once live.
- **Thesis:** Returning fewer rows, reading less data, paying less, and getting typical rows are four different outcomes. `LIMIT` promises only the first.

## Follow the drafted structure

1. **Opening:** Lead with `LIMIT 100` missing a 50.5% category on a date-sorted table and hero chart `sampling_share_by_method.png`.
2. **Separate rows returned from bytes read and billing:** `LIMIT` returns arbitrary rows without `ORDER BY` and still bills full column scans on unclustered BigQuery.
3. **Compare row sampling (`TABLESAMPLE BERNOULLI (1 PERCENT)`), block sampling (`TABLESAMPLE SYSTEM (10 PERCENT)`), and random ordering** against the four outcomes, noting dialect differences (BigQuery lacks `BERNOULLI`).
4. **Show unsorted DuckDB error and block variance**, then **show how sorting by ship date breaks `LIMIT` and block draws**.
5. **Match sampling method to goal**, then separate the BenchBox CLI unsorted run from the sorted-table reproduction and test limits.

## Verify evidence sources

- `drafts/benchbox-in-action/research/sampling-methods-comparison-2026-12-21.md`
- `docs/benchmarks/sampling.md`
- `docs/benchmarks/read-primitives.md`
- `BenchBox-dev/BenchBox#5152` (`c4f185a9fd32237029ffdb6386dd9349d588acf9`)
