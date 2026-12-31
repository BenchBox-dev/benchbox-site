# Outline: Benchmarking Apache Iceberg across multiple engines

**Series:** `table-formats` (Post #3) · **Title (50 chars):** `Benchmarking Apache Iceberg across multiple engines`
**Tags:** `[benchmarking, benchbox, table-formats, iceberg, multi-engine, spark, trino, datafusion]`
**Status:** Outline (blocked until a feasible shared-catalog workflow is verified against current BenchBox CLI/adapter docs: `docs/platforms/spark.md`, `docs/guides/external-tables.md`).

**Thesis:** Apache Iceberg lets multiple query engines read identical table metadata and Parquet files through a shared catalog. This post documents a reproducible local multi-engine Iceberg setup, measures catalog and manifest overhead against standalone Parquet, and marks where BenchBox's current engine support stops.

## Verify a runnable shared-catalog path before drafting

Do **not** assume generic `--platform-option` catalog flags exist across Spark, Trino, and DataFusion:
- `benchbox convert --format iceberg --compression zstd` writes a local SQLite-backed Iceberg catalog (`pyiceberg[sql-sqlite]`, `236.2 MiB` at TPC-H SF 1 in the `2026-12-27` receipt).
- In BenchBox 0.6.0, DuckDB external mode rejects `--table-format iceberg`.
- Verify exact supported catalog configuration for Spark (`docs/platforms/spark.md`), Trino, and DataFusion (`docs/guides/external-tables.md`) against a local Iceberg REST catalog container (or Python adapter API if CLI options are absent) before drafting any multi-engine commands.

**Proposed article sections:**

## 1. Trace how Iceberg separates metadata from query engines (~200 words)
Explain Iceberg's read path concisely: catalog pointer -> metadata JSON -> manifest list -> manifest files -> Parquet data files (glossing `manifest list`, `manifest file`, and `hidden partitioning` on first use).

## 2. Check BenchBox catalog mechanics and engine support (~220 words)
Summarize verified BenchBox 0.6.0 capabilities (`format_capabilities.py`): Spark/Trino/DataFusion (`Extension`), Databricks/Snowflake/BigQuery (`Supported`), and DuckDB (`benchbox convert` only in 0.6.0). Document the exact verified shared-catalog configuration method.

## 3. Load once into a shared catalog and query across engines (~220 words)
Show only commands actually executed and verified: load TPC-H Iceberg tables once into the shared local catalog, run `--phases power` from each verified engine against that snapshot, verify row-level or canonicalized answer equivalence explicitly across engines (remember `benchbox compare` compares timings, not query result rows), and then compare timings.

## 4. Compare measured Iceberg storage, metadata, and query times (~380 words)
- Anchor on the `2026-12-27` SF 1 conversion baseline: Iceberg `snappy` (`307.2 MiB`, `5.34 s`), Iceberg `zstd` (`236.2 MiB`, `5.23 s`), vs Parquet `zstd` (`262.6 MiB`, `2.40 s`).
- Report new SF 1 and SF 10 measurements: single-engine Spark Iceberg vs plain Parquet, plus cross-engine runs reading the exact same Iceberg snapshot (timings, manifest counts, and explicit row-level/canonicalized answer parity).

## 5. Decide between Iceberg and Parquet for benchmarks (~160 words)
One compact decision table (`Use Iceberg` for shared-catalog multi-engine tests vs `Stay with Parquet` for single-engine or DuckDB baselines) plus operational rules: expire old snapshots before timing and confirm identical snapshot IDs across engines.

## 6. Verify test setup, limits, and references (~140 words)
Hardware, BenchBox/engine/catalog versions, TPC-H derived-data disclaimer, local-machine limits, and primary links (Apache Iceberg spec, PyIceberg, Spark/Trino Iceberg docs).

## Complete required checks before drafting
- [x] Verify BenchBox 0.6.0 SF 1 Iceberg conversion sizes and DuckDB rejection (`2026-12-27` receipt).
- [ ] Verify a working shared-catalog config path for Spark, Trino, and DataFusion against current BenchBox docs (`docs/platforms/spark.md`, `docs/guides/external-tables.md`).
- [ ] Run TPC-H SF 1 and SF 10 across verified engines against identical Iceberg tables, run explicit row-level or canonicalized answer-equivalence checks (not just `benchbox compare` timing checks), and record manifest counts.
