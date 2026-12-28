# Companion Outline: Parquet VARIANT benchmark (Post #28)

**Maintained draft:** [`../drafts/28-parquet-variant-benchmark.md`](../drafts/28-parquet-variant-benchmark.md)
**Status:** Held (`requires_release: 0.6.1`, `hold:` set) until real BenchBox 0.6.1 SF 1+ measurements exist.
**Core/site refs:** Core PR #5073 (`semi_structured` benchmark), `docs/benchmarks/semi-structured.md`.

**Release criteria before lifting hold:**

1. Confirm BenchBox 0.6.1 ships the stable `semi_structured` runner, `build_comparison_report`, and updated layout/reader support.
2. Record real SF 1 (1,000,000 events) DuckDB 2.x timings across `unshredded`, `envelope`, `deep`, `json`, and `struct` (plus optional Spark 4 and DataFusion 56.0.0 / Rust 1.95 `read_external()` runs) with separate `--output` directories or `--force all` for fresh databases.
3. Replace the experimental preview framing with measured findings and charts while keeping Ramona C. Truta's credit and non-endorsement disclaimer intact.
