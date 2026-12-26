---
series: building-benchbox
post_number: 24
requires_release: 0.6.0
type: release-notes
tags: [benchbox, release, datagen, tpc-di, query-plans, semi-structured, vector-search, read-primitives]
status: DRAFTED
updated: 2026-12-19
---

# Outline: BenchBox v0.6.0 release overview

> Outline for `building-benchbox` post 24 ([article](../../../blog/2026-12-19-v0-6-0-release-overview.md)), ahead of the companion v0.6.0 posts.

## Purpose

Release announcement for BenchBox v0.6.0 in the same shape as the v0.4.0 and v0.5.0 overviews: what shipped, what changed for existing workflows and saved results, how to try the new capabilities, and where each companion deep dive lives.

## Planned v0.6.0 companion order

1. **Post 24 (this post):** BenchBox v0.6.0 release overview
2. **Post 25:** [Moving BenchBox data and query generation to Rust](../../../blog/2026-12-21-moving-generation-to-benchbox-datagen.md)
3. **Post 26:** [Rebuilding TPC-DI in BenchBox](../../../blog/2026-12-22-rebuilding-tpc-di-in-benchbox.md)
4. **Post 27:** [Reading query plans alongside benchmark results](../../../blog/2026-12-23-reading-query-plans-alongside-benchmark-results.md)
5. **BenchBox in Action, post 8:** [Benchmarking vector search: recall, latency, and scale](../../benchbox-in-action/drafts/08-duckdb-vector-recall-latency.md)
6. **BenchBox in Action, post 9:** [Did the database drop the weaker WHERE filter?](../../../blog/2026-12-24-did-the-database-drop-the-weaker-where-filter.md)
7. **BenchBox in Action, post 10:** [Validating data platforms in CI/CD with BenchBox](../../../blog/2026-12-25-validating-data-platforms-in-ci-cd-with-benchbox.md)

*(Post 28, Parquet VARIANT benchmark, is held for v0.6.1 once SF 1+ measurements are captured.)*

## Headline topics covered in v0.6.0

- Native Rust data and query generation via `benchbox-datagen` (`>=0.4.5,<0.5` with output-contract pinning, default on supported wheel targets; Python TPC-DI, NumPy Vector Search, and `dsdgen`/DuckDB TPC-DS OBT retired)
- Rebuilt TPC-DI workload (beta, Java-free Rust source generation, DuckDB, DataFusion, and ClickHouse Local admitted, result schema 2.14, deterministic subscales)
- Safer CI/CD automation (`--non-interactive`, `--timeout`, pre-compare `results validate`, multi-run baselines, typed `compare` exit codes including exit `3` for missing/failed baseline queries)
- Opt-in query plan capture (`--capture-plans` / `--analyze-plans`), terminal inspection/diff/history, Results Explorer plan viewer, and MCP `get_query_plan`
- Paired `WHERE` filter simplification checks in `read_primitives` (46 catalog challenges)
- Verified DuckDB HNSW Vector Search (`HNSW_INDEX_SCAN` + `recall@10`) and width-aware sizing
- Experimental `semi_structured` Parquet VARIANT benchmark (DuckDB 2.x, Spark 4, optional DataFusion 56.0.0 binding)
- Bundled `benchbox-sqlglot` `30.40.0.9`, complete `v0.6.0/CHANGELOG.md` upgrade/rerun checklist, and condensed release acknowledgements
