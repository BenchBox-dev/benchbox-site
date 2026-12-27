# Post #2: Delta Lake - Benchmarking transaction logs and readers

## Metadata

```yaml
title: "Benchmarking Delta Lake against Parquet locally"
series: table-formats
post_number: 2
date: YYYY-MM-DD
tags: [benchmarking, benchbox, table-formats, delta-lake, parquet, duckdb, polars, spark]
```

## Thesis

> On BenchBox 0.6.0 at TPC-H SF 1, Delta Lake (`zstd`) stored 12% fewer bytes than standalone Parquet (`230.7` vs `262.6 MiB`), yet DuckDB's `delta_scan` extension ran 1.8x to 2.0x slower than direct `read_parquet` (`1,171.7` to `1,273.8 ms` vs `645.0 ms`). Here is how Delta Lake's transaction log and reader implementations affect benchmark numbers across local engines.

**Scope decision (local-first, runnable now):** Target engines runnable locally without a paid Databricks workspace (**DuckDB 2.0.1 `delta_scan`, Polars native Delta, and local PySpark Delta**) at SF 1 and SF 10. Do not commit to Databricks DBR or `OPTIMIZE` numbers unless a live workspace run is budgeted.

---

## 1. Inspect how Delta Lake wraps Parquet in a transaction log (~220 words)

- Explain `_delta_log/` JSON commits, 10-commit checkpoints, and Parquet data files concisely (skip database-101 ACID definitions).
- Distinguish three implementations readers encounter: **Delta Lake OSS** (Linux Foundation, Spark), **delta-rs** (Rust implementation used by Polars and DuckDB's read-only `delta` extension), and **Databricks Delta** (adds Photon and managed maintenance).
- Cover current **Delta Lake 3.x / 4.x** concepts alongside Z-ORDER: file compaction (`OPTIMIZE`), **Liquid Clustering**, **Deletion Vectors**, and safe `VACUUM` cleanup (explicitly warn that `VACUUM RETAIN 0 HOURS` requires disabling Delta's 7-day retention safety check and can corrupt concurrent readers).

## 2. Convert and query Delta Lake tables in BenchBox 0.6.0 (~220 words)

Sync engine support with `format_capabilities.py` and Post 00:
- **DuckDB:** Extension (`delta_scan`, read-only external scans after `benchbox convert`)
- **Polars:** Native (`deltalake` / `delta-rs`)
- **Spark / DataFusion:** Extension
- **Databricks:** Native

Show the exact working BenchBox 0.6.0 CLI sequence (never omit `benchbox convert` or `--table-mode external` on DuckDB):

```bash
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases generate --non-interactive
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format delta --compression zstd
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases load,power \
  --table-mode external --table-format delta --iterations 3 --non-interactive
```

## 3. Compare measured Delta Lake and Parquet storage and scan speed (~380 words)

Anchor on real measurements (starting from our `2026-12-27` SF 1 receipt in `research/format-measurements-v060-2026-12-27.md`, expanded with SF 10 and Polars/PySpark local runs before drafting):

- **SF 1 baseline already measured (DuckDB 2.0.1, `deltalake` 1.7.0):**
  - Storage: Delta (`zstd`) `230.7 MiB` (`4.45 s` convert) vs Parquet (`zstd`) `262.6 MiB` (`2.40 s` convert), 12% smaller because `deltalake` writes larger row groups than BenchBox's 122,880-row PyArrow default.
  - Query median (22 TPC-H queries): `delta_scan` took `1,171.7 ms` (`snappy`) to `1,273.8 ms` (`zstd`) vs `645.0 ms` (`read_parquet zstd`), **1.8x to 2.0x slower**.
- **Required new measurements before drafting:** Run TPC-H SF 1 and SF 10 on DuckDB `delta_scan`, Polars native Delta, and local PySpark Delta (same `deltalake` files, separate convert vs query timings, verified scanner, TPC non-official disclaimer). Explain where overhead comes from without guessing unprofiled mechanisms.

## 4. Separate Delta format behavior from engine readers (~200 words)

- Contrast how `delta_scan` (DuckDB extension), Polars' Rust reader, and Spark's JVM reader handle transaction logs, row-group pruning, and metadata overhead.
- Note what local runs do not test: Databricks Photon, Predictive I/O, and managed auto-compaction / Liquid Clustering.

## 5. Decide between Delta Lake and Parquet for benchmarks (~200 words)

One compact decision table (`Use Delta Lake` vs `Stay with Parquet`) plus three practical rules: hold codec (`zstd`) and compaction state constant, report conversion/compaction time separately from query time, and check protocol/reader versions across engines.

## 6. Verify test setup, limits, and references (~180 words)

- Hardware, OS, BenchBox version, `deltalake` / DuckDB / Polars / PySpark versions, TPC-H derived-data disclaimer, and local-SSD limits.
- References: Delta Lake docs, delta-rs GitHub, DuckDB Delta extension docs, BenchBox format conversion docs.

---

## Research checklist before drafting

- [x] Verify BenchBox 0.6.0 DuckDB SF 1 Delta vs Parquet numbers (`2026-12-27` receipt).
- [ ] Run SF 10 on DuckDB (`delta_scan` vs `read_parquet`).
- [ ] Run SF 1 and SF 10 on Polars native Delta and local PySpark Delta against the same Delta tables.
- [ ] Profile or break down per-query `delta_scan` overhead vs `read_parquet` on DuckDB 2.0.1.

*Status: OUTLINE - NEEDS SF 10 AND MULTI-READER RUNS*
