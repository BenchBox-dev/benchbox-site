# Outline: Benchmarking Delta Lake against Parquet locally

**Series:** `table-formats` (Post #2) · **Title (46 chars):** `Benchmarking Delta Lake against Parquet locally`
**Tags:** `[benchmarking, benchbox, table-formats, delta-lake, parquet, duckdb, polars, spark]`
**Status:** Outline (needs SF 10 and Polars/PySpark multi-reader runs before drafting).

**Thesis:** On BenchBox 0.6.0 at TPC-H SF 1 (`research/format-measurements-v060-2026-12-27.md`), Delta Lake (`zstd`) stored 12% fewer bytes than standalone Parquet (`230.7` vs `262.6 MiB`). With the codec held constant on DuckDB 2.0.1, `delta_scan` took **1.23x** as long as `read_parquet` with Snappy (`1,171.7` vs `953.8 ms`) and **1.97x** as long with Zstd (`1,273.8` vs `645.0 ms`). We have not yet isolated reader overhead from file layout; this post tests Delta Lake across local engines runnable without a paid Databricks workspace (**DuckDB 2.0.1, Polars native Delta, and local PySpark Delta**) at SF 1 and SF 10.

**Proposed article sections:**

## 1. Inspect how Delta Lake wraps Parquet in a transaction log (~200 words)
- Explain `_delta_log/` JSON commits, checkpoints, and Parquet data files concisely.
- Distinguish implementations accurately: **Delta Lake OSS** (Spark), **delta-rs** (used by Polars and `deltalake`), **DuckDB's `delta` extension** (built on **Delta Kernel**, which supports creating and appending tables in DuckDB 2.0; limit read-only claims strictly to BenchBox's external-scan path), and **Databricks Delta**.
- Mention `OPTIMIZE`, Liquid Clustering, Deletion Vectors, and safe `VACUUM` retention briefly without turning the section into a maintenance manual.

## 2. Convert and query Delta Lake tables in BenchBox 0.6.0 (~200 words)
Sync support with `format_capabilities.py` (DuckDB `Extension` via external `delta_scan`, Polars `Native`, Spark/DataFusion `Extension`, Databricks `Native`) and show the exact BenchBox 0.6.0 workflow:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases generate --non-interactive
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format delta --compression zstd
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases load,power \
  --table-mode external --table-format delta --iterations 3 --non-interactive
```

## 3. Compare measured Delta Lake and Parquet storage and scan speed (~380 words)
- Anchor on the `2026-12-27` SF 1 receipt (holding codec constant: Snappy `1.23x`, Zstd `1.97x`; do not guess row-group differences unless Delta Parquet files are inspected directly).
- Add new SF 1 and SF 10 runs on DuckDB, Polars native Delta, and local PySpark Delta over identical Delta files, keeping conversion time separate from query time and verifying every scanner.

## 4. Separate Delta format behavior from engine readers (~180 words)
Contrast how DuckDB's Delta Kernel extension, Polars' `delta-rs` reader, and Spark's JVM reader handle log replay and data scans based strictly on measured per-query profiles collected for every reader included in this section (narrow the comparison if any engine lacks profiling data).

## 5. Decide between Delta Lake and Parquet for benchmarks (~180 words)
One compact decision table (`Use Delta Lake` vs `Stay with Parquet`) plus three rules: hold codec (`zstd`) and compaction state constant, report conversion separately from query time, and record reader/protocol versions.

## 6. Verify test setup, limits, and references (~150 words)
Hardware, versions (`deltalake`, DuckDB, Polars, PySpark), TPC-H derived-data disclaimer, local-SSD limits (no Databricks Photon or cloud maintenance tested), and primary links (Delta Lake docs, delta-rs, DuckDB Delta Kernel extension docs).

## Complete required runs before drafting
- [x] Verify BenchBox 0.6.0 DuckDB SF 1 codec-matched Delta vs Parquet numbers (`2026-12-27` receipt).
- [ ] Inspect Delta Parquet row groups directly before attributing storage or scan differences to layout.
- [ ] Run SF 10 on DuckDB (`delta_scan` vs `read_parquet`) and SF 1/SF 10 on Polars and local PySpark against identical Delta tables.
- [ ] Collect per-query reader profiles on all three readers included in Section 4 (DuckDB `delta_scan` vs `read_parquet`, Polars `delta-rs`, and local PySpark JVM), or narrow Section 4 to the profiled engines only.
