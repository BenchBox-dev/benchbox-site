# Post outline: Two top 100 queries, one operator, 24 times the reading

- **Series:** `benchbox-in-action`, post 12 (`drafts/benchbox-in-action/drafts/12-two-top-100-queries.md`)
- **Audience:** analysts and data engineers who write `ORDER BY ... LIMIT` queries. Assume they don't know how databases skip data.
- **Type:** `technical-challenge`
- **Length limit:** 1,500 words before the sources.
- **Release gate:** `requires_release: 0.6.1`. The post stays on `next` until a release contains core PRs #5152 and #5241, Post 11 is published, and Joe sets the date.
- **Publish-time link checklist:** When promoting Draft 12 to `blog/YYYY-MM-DD-*.md`, replace the companion-post title reference to Post 11 with its final published `blog/YYYY-MM-DD-*.md` link (and add the back-link in Post 11 if published together).
- **Thesis:** The operator in a plan says how a top 100 was sorted, not how much was read. Storage order decides whether the database can skip data.

## Section plan

1. **Opening:** two similar queries and the chart of rows read.
2. **What we measured:** four DuckDB queries, with operator and rows read.
3. **How DuckDB skipped most of the table:** the moving bar, chunks ruled out in advance, and a test with the second step turned off.
4. **When sorting by a column doesn't help:** the price example.
5. **Reading less is not the same as paying less:** one dated BigQuery billing result.
6. **What to check, try it, how we tested.**

## Left to the guide

The ten-platform comparison, late fetch, sampling support and the billing rules.

## Evidence sources

- `docs/advanced/limit-topk-sampling.md`
- `drafts/benchbox-in-action/research/topk-row-group-boundaries-2026-12-27.md` (`pragma_storage_info('lineitem')` boundaries `122,308` / `245,475`, 49 vs 53 row groups, and `row_group_pruner` toggle runs)
- DuckDB 2.0.1 runs on 2026-12-23 at scale 1, by thread count, with and without the `row_group_pruner` optimizer: 1, 2, 2 and 2 row groups read with 1, 4, 8 and 10 threads by default; 1, 4, 8 and 9 to 10 with it off
- `BenchBox-dev/BenchBox#5241` (`c3155348250804e9978abda0e81d34cd2f28f136`)

Post 11 covers whether a sample is typical. This post covers how much a top 100 reads.
