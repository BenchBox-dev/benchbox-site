# Post #3: Apache Iceberg - Multi-engine lakehouse benchmarking

## Metadata

```yaml
title: "Benchmarking Apache Iceberg across multiple engines"
series: table-formats
post_number: 3
date: YYYY-MM-DD
tags: [benchmarking, benchbox, table-formats, iceberg, multi-engine, spark, trino, datafusion]
```

## Thesis

> Apache Iceberg lets different query engines read the exact same table metadata and Parquet files through a shared catalog. Here is how to run an apples-to-apples multi-engine Iceberg benchmark locally with BenchBox, what catalog and manifest overhead cost, and where engine support stops.

**Scope decision (locally reproducible multi-engine setup):** Target engines with working Iceberg scan support runnable locally via Docker/CLI (**PySpark + Trino + DataFusion** sharing a local REST catalog) at TPC-H SF 1 and SF 10. Drop AWS Athena unless a cloud budget is explicitly scheduled.

---

## 1. Understand how Iceberg separates metadata from engines (~220 words)

- Explain Iceberg's three-layer read path concisely: catalog pointer -> metadata JSON -> manifest list -> manifest files -> Parquet data files (glossing `manifest list`, `manifest file`, `hidden partitioning`, and `partition evolution` on first use).
- Contrast Iceberg and Delta Lake neutrally (no partisan lock-in claims): both are open specifications with cross-engine readers, modern catalogs (REST / Apache Polaris, Glue, Unity Catalog), interoperability layers (Databricks UniForm, XTable), and modern partitioning/clustering (Iceberg hidden partitioning and v3 specs vs Delta Liquid Clustering).

## 2. Account for catalogs, manifests, and engine support in BenchBox (~260 words)

Sync engine support accurately with `format_capabilities.py` and Post 00:
- **Spark / Trino / DataFusion:** Extension (full Iceberg scan support via catalog `--platform-option` keys).
- **Databricks / Snowflake / BigQuery:** Supported.
- **DuckDB:** **Convert only in BenchBox 0.6.0.** `benchbox convert --format iceberg --compression zstd` builds local SQLite-backed Iceberg tables via `pyiceberg[sql-sqlite]` (`236.2 MiB` at TPC-H SF 1), while `benchbox run --platform duckdb --table-mode external --table-format iceberg` exits with an error (`Platform 'DuckDB' does not support table format 'iceberg'`). Verify whether newer BenchBox releases add DuckDB Iceberg scan support before drafting.

Clarify catalog behavior accurately: `benchbox convert --format iceberg` uses `pyiceberg[sql-sqlite]` locally, whereas multi-engine query benchmarks require a shared catalog (such as a local Iceberg REST catalog container) configured via each engine's verified `--platform-option` keys (there is no generic `--catalog` CLI flag).

## 3. Convert or load once, then query across engines (~240 words)

Show the verified commands to load TPC-H Iceberg tables once into a shared local REST catalog (for example via PySpark), then execute `--phases power` against the exact same catalog from Trino and DataFusion, validating identical answers via `benchbox compare`.

## 4. Compare measured Iceberg storage, metadata, and query performance (~420 words)

Populate from real runs (zero pre-baked conclusions):
- **Storage and conversion baseline (already measured at SF 1 on BenchBox 0.6.0):** Iceberg (`snappy`) `307.2 MiB` (`5.34 s`), Iceberg (`zstd`) `236.2 MiB` (`5.23 s`), compared against Parquet (`zstd`) `262.6 MiB` (`2.40 s`).
- **Required new measurements before drafting:**
  - Single-engine overhead: Spark reading Iceberg vs plain Parquet at SF 1 and SF 10.
  - Cross-engine parity: Spark vs Trino vs DataFusion reading the exact same Iceberg tables (query timings, file/manifest counts, answer validation diffs).
  - Optional partitioning check: unpartitioned vs `month(l_shipdate)` hidden partitioning on Q1 and Q6.

## 5. Decide between Iceberg and Parquet for benchmarks (~180 words)

One compact decision table (`Pick Iceberg` for shared-catalog multi-engine lakehouse tests vs `Stay with Parquet` for single-engine or DuckDB baselines) plus three operational rules: expire old snapshots (`expire_snapshots`) before timing, verify each engine reads the same catalog snapshot, and note engine-specific caching and statistics gaps.

## 6. Verify test setup, limits, and references (~150 words)

- Hardware, BenchBox version, Spark/Trino/DataFusion/PyIceberg/REST-catalog versions, TPC-H derived-data disclaimer, and local-machine limits.
- References: Apache Iceberg specification and docs, PyIceberg, Trino Iceberg connector, Spark Iceberg docs.

---

## Research checklist before drafting

- [x] Verify BenchBox 0.6.0 SF 1 Iceberg conversion sizes and DuckDB rejection (`2026-12-27` receipt).
- [ ] Spin up a local Iceberg REST catalog and verify exact `--platform-option` keys for Spark, Trino, and DataFusion.
- [ ] Run TPC-H SF 1 and SF 10 across Spark, Trino, and DataFusion against identical Iceberg tables.
- [ ] Verify answer parity and record manifest counts and optional `month(l_shipdate)` pruning impact.

*Status: OUTLINE - NEEDS MULTI-ENGINE REST CATALOG RUNS*
