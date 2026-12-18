---
series: building-benchbox
post_number: 24
requires_release: 0.6.0
type: release-notes
tags: [benchbox, release, datagen, tpc-di, query-plans, semi-structured, vector-search, read-primitives]
status: DRAFTED
updated: 2026-12-18
---

# Outline: BenchBox v0.6.0 release overview

> Outline for `building-benchbox` post 24 ([draft](../drafts/24-v0-6-0-release-overview.md)), ahead of the companion v0.6.0 posts.

## Purpose

Release announcement for BenchBox v0.6.0 in the same shape as the v0.4.0 and v0.5.0 overviews: what shipped, what changed for existing workflows and saved results, how to try the new capabilities, and where each companion deep dive lives.

## Planned v0.6.0 companion order

1. **Post 24 (this post):** BenchBox v0.6.0 release overview
2. **Post 25:** [Moving BenchBox data and query generation to Rust](../drafts/25-moving-generation-to-benchbox-datagen.md)
3. **Post 26:** [Rebuilding TPC-DI in BenchBox](../drafts/26-rebuilding-tpc-di-in-benchbox.md)
4. **Post 27:** Publishing Query Plans With Benchmark Results (draft in [PR #397](https://github.com/BenchBox-dev/benchbox-site/pull/397))
5. **Post 28:** [A Parquet VARIANT benchmark, built on Ramona C. Truta's study](../drafts/28-parquet-variant-benchmark.md)
6. **BenchBox in Action, post 8:** [Did DuckDB use the index? Checking vector search recall and latency](../../benchbox-in-action/drafts/08-duckdb-vector-recall-latency.md)
7. **BenchBox in Action, post 9:** [BenchBox in action: did the database drop the weaker filter?](../../benchbox-in-action/drafts/09-where-filter-simplification.md)
8. **BenchBox in Action, post 10:** [Validating data platforms in CI/CD with BenchBox](../../benchbox-in-action/drafts/10-ci-cd-data-platform-validation.md)

## Headline topics to cover once 0.6.0 freezes

- Native Rust data and query generation via `benchbox-datagen` (`>=0.4.5,<0.5` with output-contract pinning, merged in #5133)
- Rebuilt TPC-DI workload (native-only after DIGen removal in #5123, DataFusion and ClickHouse Local admitted, result schema 2.14, subscales)
- Published query plan companions and Results Explorer plan viewer support
- Scoring integrity fixes (`power_at_size` rejecting duplicate or out-of-benchmark power query rows and per-query-ID median merging, #5096) and the draft-until-attested seed-PR workflow (#5090, #5103)
- Experimental `semi_structured` Parquet VARIANT benchmark (#5073)
- Width-aware Vector Search sizing (#5021) and verified HNSW index checks (#5054)
- Paired `WHERE` filter simplification probes in `read_primitives` (#5062, #5080)
- Bundled `benchbox-sqlglot` `30.40.0.9` (#5130) and migration / rerun notes from the final `CHANGELOG.md`
