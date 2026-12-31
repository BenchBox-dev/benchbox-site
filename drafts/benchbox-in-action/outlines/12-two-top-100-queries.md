# Post outline: Two top 100 queries, one operator, 24 times the reading

- **Series:** `benchbox-in-action`, post 12 ([Article](../../../blog/2027-01-07-two-top-100-queries.md))
- **Audience:** Analysts and data engineers who write `ORDER BY ... LIMIT` queries.
- **Type:** `technical-challenge` (~1,000 words of prose; ten-platform reference lives in `docs/advanced/limit-topk-sampling.md`).
- **Release gate:** `requires_release: 0.6.1` (needs core PRs #5152 and #5241, Post 11 published, and a publication date).
- **Publish-time link:** Replace the Post 11 title reference with its dated `blog/` link when promoting.
- **Thesis:** The plan operator says how a top 100 was sorted, not how much was read. Storage order decides whether the database can skip data.

## Follow the drafted structure

1. **Opening:** Two top-100 queries and `topk_rows_read.png`.
2. **Compare plan operators against rows scanned** across full scan, random top 100, ordered top 100, and `LIMIT 100`.
3. **Explain min/max pruning and `row_group_pruner`** on the 53-group BenchBox DuckDB 2.0.1 load without mixing in exact key boundaries from the separate 49-group DuckDB 1.5.5 `dbgen` check.
4. **Show an unsorted column (`l_extendedprice DESC`)** scanning 80% (1 thread) to 100% (4+ threads).
5. **Contrast BigQuery column billing** (109 MiB vs 201 MiB), then give the four habits, SF 1 reproduction command, and test setup.

## Verify evidence sources

- `docs/advanced/limit-topk-sampling.md`
- `drafts/benchbox-in-action/research/topk-row-group-boundaries-2026-12-27.md` (note: 49-group `dbgen` boundaries on DuckDB 1.5.5 are separate from the 53-group BenchBox 2.0.1 load)
- DuckDB 2.0.1 SF 1 runs on 2026-12-23 by thread count with and without `row_group_pruner` (1, 2, 2, 2 row groups by default; 1, 4, 8, 9-10 with it off)
- DuckDB 2.0.1 SF 1 repeat runs on 2026-12-31 with `benchbox` 0.6.1 from PyPI: four loads (52 or 53 row groups), with the ordered query run 40 times per load both as written and in BenchBox's one-row summary. At 8 threads it read two row groups in 280 of 320 runs and one in 40; at 1 thread it read one in all 320.
- `BenchBox-dev/BenchBox#5241` (`c3155348250804e9978abda0e81d34cd2f28f136`)
