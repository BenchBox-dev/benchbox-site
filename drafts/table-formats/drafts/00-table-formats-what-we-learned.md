---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: table-formats
post_number: 0
type: methodology-guide
tags: [benchbox, benchmarking, methodology, table-formats, parquet, delta-lake, iceberg, vortex]
meta_description: "Format choice shapes storage cost and query speed. We measured TPC-H SF 1 across Parquet, Delta Lake, Iceberg, Vortex, and DuckLake on BenchBox 0.6.0."
---

# Table formats for benchmarking: what we learned

On the same laptop, DuckDB took 436 ms to query TPC-H data in Vortex and 1,274 ms in Delta Lake. Changing the storage path changed the result before we changed the engine.

**TL;DR**: At TPC-H SF 1 on BenchBox 0.6.0 and DuckDB 2.0.1, external scan times span 2.9x across formats: Vortex (435.6 ms, 252.7 MiB), Parquet Zstd (645.0 ms, 262.6 MiB), and Delta Zstd (1,273.8 ms, 230.7 MiB). Hold format, codec, and table mode constant across engines.

---

## Separate file format speed from engine speed

Storage format choice can outweigh small query-plan changes. On DuckDB 2.0.1 at TPC-H SF 1, querying raw pipe-delimited `.tbl` files took 9.5 s to 15.9 s per pass, while Parquet (`zstd`) ran in 0.65 s. Comparing one engine on delimited text against another on Parquet measures file parsing rather than query execution.

- **File formats** (Parquet[^parquet], Vortex[^vortex]) store self-contained files with no external catalog or transaction log.
- **Table formats** (Delta Lake[^delta], Iceberg[^iceberg], DuckLake[^ducklake]) add transaction logs and metadata for ACID transactions, schema evolution, and time travel.

See the [Table Format Guides](/docs/guides/table-formats/index.html)[^guides] for BenchBox 0.6.0's full platform support matrix. One key 0.6.0 boundary: `benchbox convert --format iceberg` writes local Iceberg tables when `pyiceberg[sql-sqlite]` is installed, whereas DuckDB external mode (`--table-format iceberg`) is unsupported and exits with an error.

---

## Generate once, convert explicitly, and query in external mode

Install BenchBox with the table-formats extra (plus `pyiceberg[sql-sqlite]` for local Iceberg conversion), generate TPC-H SF 1 once, convert in place so `_datagen_manifest.json` records each format, and run query timings separately:

```bash
pip install "benchbox[table-formats]==0.6.0" "duckdb==2.0.1" "pyiceberg[sql-sqlite]"

# 1. Generate TPC-H SF 1 source data once
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases generate --non-interactive

# 2. Convert in place with an explicit codec (0.6.0 defaults to snappy; Vortex ignores --compression)
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format parquet --compression zstd
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format delta --compression zstd
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format iceberg --compression zstd
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format vortex
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format ducklake

# 3. Query converted files in DuckDB external mode (or run --platform ducklake as a loaded platform)
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases load,power \
  --table-mode external --table-format parquet --iterations 3 --non-interactive
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases load,power \
  --table-mode external --table-format vortex --iterations 3 --non-interactive
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases load,power \
  --table-mode external --table-format delta --iterations 3 --non-interactive
benchbox run --platform ducklake --benchmark tpch --scale 1 --phases load,power \
  --iterations 3 --non-interactive
```

---

## Compare SF 1 storage size and DuckDB scan time

We generated TPC-H SF 1 once (`1,041.5 MiB` across 8 tables, `8,661,245` rows), converted it into fresh directories per format, and measured DuckDB 2.0.1 query runtime separately over 3 iterations after 1 warmup.

![TPC-H SF 1 on-disk storage size and DuckDB 2.0.1 22-query median runtime across formats and codecs](../images/tpch_sf1_format_storage_and_query.png)

### Compare on-disk footprint and conversion wall time

Sizes are in **MiB** (`bytes / 1,048,576`). Because each converter brings its own writer, encodings, and codec defaults, these figures compare the end-to-end converted outputs rather than an isolated file-header change:

| Format | SF 1 Size (MiB) | Compression vs Raw TBL | Convert Time | Notes |
| --- | ---: | ---: | ---: | --- |
| Raw TBL source | 1,041.5 MiB | 1.00x | 2.91 s (datagen) | 62 `.tbl` shards + manifest |
| Parquet (`none`) | 626.0 MiB | 1.66x | 2.54 s | Uncompressed columnar + encodings |
| DuckLake (`convert`) | 338.3 MiB | 3.08x | 4.70 s | Includes 8 `metadata.ducklake` files (~31 MiB); ignores `--compression zstd` in 0.6.0 |
| Delta Lake (`snappy`) | 309.5 MiB | 3.37x | 4.36 s | Parquet data + `_delta_log` (`deltalake` 1.7.0) |
| Iceberg (`snappy`) | 307.2 MiB | 3.39x | 5.34 s | Parquet data + manifests (`pyiceberg` 0.12.0) |
| Parquet (`zstd`) | 262.6 MiB | 3.97x | 2.40 s | Universal baseline; fastest compressed write |
| Vortex | 252.7 MiB | 4.12x | 5.20 s | Composable encodings (`vortex-data` 0.99.0) |
| Iceberg (`zstd`) | 236.2 MiB | 4.41x | 5.23 s | Requires `pyiceberg[sql-sqlite]` |
| Delta Lake (`zstd`) | 230.7 MiB | 4.51x | 4.45 s | Smallest footprint on disk |

### Measure DuckDB scan speed apart from conversion time

Every external run below was verified via `duckdb_views()` (`read_parquet`, `delta_scan`, or `read_vortex`). DuckLake and DuckDB native are separate loaded platform runs, not external scans over the `benchbox convert` directory above:

| Mode / Format | Verified Scanner | Load / View Setup | Median 22-Query Total | Per-Query Geometric Mean |
| --- | --- | ---: | ---: | ---: |
| DuckDB native (loaded) | Internal tables | 3,261.0 ms | **292.8 ms** | 10.8 ms |
| DuckLake (`--platform ducklake`, loaded) | DuckLake catalog | 1,287.1 ms | **579.2 ms** | 24.1 ms |
| Vortex (external) | `read_vortex` | 84.3 ms | **435.6 ms** | 17.0 ms |
| Parquet (`none`, external) | `read_parquet` | 21.8 ms | **644.5 ms** | 23.3 ms |
| Parquet (`zstd`, external) | `read_parquet` | 9.4 ms | **645.0 ms** | 25.6 ms |
| Parquet (`snappy`, external) | `read_parquet` | 11.7 ms | **953.8 ms** | 37.2 ms |
| Delta Lake (`snappy`, external) | `delta_scan` | 182.3 ms | **1,171.7 ms** | 45.7 ms |
| Delta Lake (`zstd`, external) | `delta_scan` | 261.4 ms | **1,273.8 ms** | 49.9 ms |

Key observations:

- **Codec-matched Delta vs Parquet**: With the codec held constant, Delta took **1.23x** as long as Parquet with Snappy (`1,171.7` vs `953.8 ms`) and **1.97x** as long with Zstd (`1,273.8` vs `645.0 ms`). We did not isolate `delta_scan` reader overhead from file layout differences (`deltalake` writer defaults vs PyArrow), and we ran no `OPTIMIZE` or Z-ORDER maintenance passes.
- **Vortex leads external scans on DuckDB 2.0.1**: At 435.6 ms (1.48x faster than Parquet Zstd) and 252.7 MiB, Vortex produced the fastest external scans in this DuckDB test[^vortex]. We did not profile which parts of the reader or encoding account for the difference, and engine support remains narrower (DuckDB extension and experimental DataFusion support).
- **Iceberg queries require another engine in 0.6.0**: Run Iceberg query comparisons on Spark, Trino, DataFusion, Databricks, or Snowflake.

---

## Choose the right format for your benchmark

- **Cross-engine baseline**: use **Parquet (`zstd`)** for universal support, fast conversion (2.40 s), and compact storage (262.6 MiB). See the companion Parquet basics post for the full four-codec breakdown.
- **DuckDB external scans or local ACID**: test **Vortex** for external scan speed (435.6 ms) or `--platform ducklake` for local ACID tables (579.2 ms after 1.29 s load).
- **Lakehouse metadata workflows**: use **Delta Lake (`zstd`)** for Databricks/Spark workloads or **Iceberg (`zstd`)** for multi-engine catalog comparisons.

---

## Verify the test environment and limits

- **Hardware**: Apple M4, 10 CPU cores, 16 GB RAM, local SSD (macOS 27.0.1 arm64, 2026-12-27).
- **Software**: BenchBox 0.6.0, DuckDB 2.0.1, Python 3.12.15, PyArrow 24.0.0, `deltalake` 1.7.0, `pyiceberg` 0.12.0 (`sql-sqlite`), `vortex-data` 0.99.0.
- **Benchmark**: TPC-H SF 1 (`8,661,245` rows; `lineitem` = `6,001,215` rows; derived from TPC-H data, not an official TPC benchmark result).
- **Limits**: Local SF 1 runs fit in OS page cache and omit S3/GCS network latency, spill behavior, Delta `OPTIMIZE`/Z-ORDER, and multi-engine Iceberg query scans. Only standalone Parquet row groups (`122,880` rows) were inspected directly.

---

## References

[^guides]: [BenchBox Table Format Guides](/docs/guides/table-formats/index.html) and [Format Conversion Reference](/docs/advanced/format-conversion.html).
[^parquet]: [Apache Parquet](https://parquet.apache.org/).
[^vortex]: [Vortex documentation](https://docs.vortex.dev/) and [Vortex GitHub](https://github.com/vortex-data/vortex).
[^delta]: [Delta Lake](https://delta.io/).
[^iceberg]: [Apache Iceberg](https://iceberg.apache.org/).
[^ducklake]: [DuckLake announcement](https://duckdb.org/2025/06/03/ducklake.html).
