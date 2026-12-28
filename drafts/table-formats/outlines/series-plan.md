# "Table Formats with BenchBox" Content Plan

**Concept:** Measured guides comparing modern file and table formats (Parquet, Delta Lake, Iceberg, Vortex, DuckLake) using BenchBox 0.6.0+, separating conversion cost from query runtime (aligned with `STYLE_GUIDE.md` v2.3).
**Audience:** Data engineers evaluating storage formats and codecs for analytical benchmarks.
**Shared local receipt:** [`research/format-measurements-v060-2026-12-27.md`](../research/format-measurements-v060-2026-12-27.md) (BenchBox 0.6.0, DuckDB 2.0.1, TPC-H SF 1).

**Posts:**

Location is the single maintained copy. Publication order is managed in `drafts/PUBLICATION_SCHEDULE.md`.

| # | Post | Location | Status and open evidence |
| --- | --- | --- | --- |
| 0 | Table formats for benchmarking: what we learned | [Draft](../drafts/00-table-formats-what-we-learned.md) | Measured locally at SF 1; codec-matched Delta/Parquet and loaded vs external paths separated |
| 1 | Parquet basics: how layout and codecs affect benchmarks | [Draft](../drafts/01-parquet-basics.md) | Measured locally at SF 1 across all 4 CLI codecs (`none`, `snappy`, `zstd`, `gzip`) |
| 2 | Benchmarking Delta Lake against Parquet locally | [Outline](02-delta-lake.md) | SF 1 measured; needs SF 10 and Polars/PySpark multi-reader runs |
| 3 | Benchmarking Apache Iceberg across multiple engines | [Outline](03-iceberg.md) | SF 1 convert measured; needs verified shared REST catalog + Spark/Trino/DataFusion runs |
| 4 | Testing Vortex against Parquet on DuckDB TPC-H | [Outline](04-vortex.md) | SF 1 measured (`252.7 MiB`, `435.6 ms`); needs per-query breakdown and SF 10 runs |
| 5 | DuckLake: DuckDB-native ACID | Idea, no outline yet | SF 1 measured (`338.3 MiB` convert, `579.2 ms` via `--platform ducklake`) |

**Open multi-engine and cloud evidence requirements:**

- Inspect Delta and Iceberg Parquet row groups directly before attributing storage/scan differences to file layout.
- Run SF 10 local runs (Delta, Vortex) and verified shared-catalog Iceberg scans (Spark, Trino, DataFusion) before drafting Posts 2-4.
- Keep cloud object-storage and Databricks/Snowflake/BigQuery lakehouse claims out of local-only posts until cloud runs are budgeted and recorded.
