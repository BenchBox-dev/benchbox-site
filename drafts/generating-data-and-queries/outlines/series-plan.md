# "Generating Data and Queries" Content Plan

**Concept:** How BenchBox produces its test data and SQL, and what that changes for the people running it (following `STYLE_GUIDE.md` v2.3).
**Audience:** BenchBox users choosing file formats and layouts, and engineers who generate benchmark data themselves.

**Posts:**

Location is the single maintained copy. Publication order is managed in `drafts/PUBLICATION_SCHEDULE.md`.

| # | Title | Location | Key insight |
| --- | --- | --- | --- |
| 1 | DuckDB `tpch` Extension vs BenchBox TPC-H | [Article](../../../blog/2026-03-03-duckdb-tpch-extension-vs-benchbox.md) | When the built-in DuckDB extension is enough, and when it is not |
| 2 | Why BenchBox ships its own SQLGlot fork | [Article](../../../blog/2026-11-07-why-benchbox-ships-its-own-sqlglot-fork.md) | Fixing SQL translation for every platform in one place |
| 3 | Moving BenchBox data and query generation to Rust | [Article](../../../blog/2026-12-21-moving-generation-to-benchbox-datagen.md) | One generator library, with output checked against fixed digests |
| 4 | Generating sorted and split Parquet, Delta, and Iceberg | [Draft](../drafts/04-generating-sorted-and-split-parquet-delta-and-iceberg.md) ([outline](04-generating-sorted-and-split-parquet-delta-and-iceberg.md)) | Sorted, clustered, partitioned or split tables written directly, without text files first (`requires_release: 0.6.1`) |
