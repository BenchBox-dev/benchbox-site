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

> On DuckDB 2.0.1 at TPC-H SF 1, switching only the file format swings storage by 4.5x (230.7 to 1,041.5 MiB) and external query runtime by nearly 3x (435.6 to 1,273.8 ms).

**TL;DR**: Format choice is a benchmark design decision. At TPC-H SF 1 on BenchBox 0.6.0 and DuckDB 2.0.1, the same 1,041.5 MiB (binary megabytes) raw dataset compresses to 230.7 MiB in Delta Lake (zstd), 236.2 MiB in Iceberg (zstd), 252.7 MiB in Vortex, 262.6 MiB in Parquet (zstd), and 338.3 MiB in DuckLake. On DuckDB external scans, Vortex (435.6 ms) beats Parquet zstd (645.0 ms) and Delta Lake (1,171.7 to 1,273.8 ms), while Parquet remains the universal cross-engine baseline.

---

## Separate file format speed from engine speed

Format choice can swamp engine differences. On our TPC-H SF 1 run in DuckDB 2.0.1, querying raw pipe-delimited `.tbl` files took 9.5 s to 15.9 s per pass, while the same data in Parquet (`zstd`) ran in 0.65 s. Comparing one engine on delimited text against another on Parquet measures file parsing and chunk skipping rather than query execution.

We built format conversion into BenchBox so teams can hold storage format and compression constant across engines, measure conversion time apart from query runtime, and test when newer formats like Vortex pay off. Full references live in the [Table Format Guides](/docs/guides/table-formats/index.html)[^guides] and [Format Conversion Reference](/docs/advanced/format-conversion.html)[^conv].

---

## Map the five formats BenchBox measures

### Distinguish self-contained files from ACID table formats

- **File formats** (Parquet[^parquet], Vortex[^vortex]) serialize data into self-contained files with no external catalog or transaction log. They are simpler to set up and easier to share across engines.
- **Table formats** (Delta Lake[^delta], Iceberg[^iceberg], DuckLake[^ducklake]) layer transaction logs and metadata on top of data files (usually Parquet) to provide ACID transactions (atomic, consistent multi-step writes), schema evolution, and time travel. They add catalog overhead but match production lakehouse setups.

### Check when format choice changes your results

Format choice dominates whenever you compare across engines, run external scans over files, measure storage cost (compression spans 1.66x to 4.51x at TPC-H SF 1 alone), or query cloud object storage where I/O dominates. Format matters far less once data is loaded into an engine's own internal table storage or when CPU-bound joins dwarf scan time.

### Check which formats your target engine supports

Capabilities below reflect BenchBox 0.6.0's `format_capabilities.py` registry (`Native` = built in; `Extension` = optional extension or package; `Experimental` = early support):

| Platform | Parquet | Vortex | Delta Lake | Iceberg | DuckLake |
| --- | --- | --- | --- | --- | --- |
| DuckDB | Native | Extension | Extension | Convert only* | Native (`--platform ducklake`) |
| DataFusion | Native | Experimental | Extension | Extension | - |
| Spark | Native | - | Extension | Extension | - |
| Databricks | Native | - | Native | Supported | - |
| Snowflake | Native | - | - | Supported | - |
| BigQuery | Native | - | - | Supported | - |
| Trino / Presto | Native | - | Extension | Extension | - |
| Polars | Native | - | Native | - | - |

*\*In BenchBox 0.6.0, `benchbox run --platform duckdb --table-mode external --table-format iceberg` exits with an error (`Platform 'DuckDB' does not support table format 'iceberg'`), while `benchbox convert --format iceberg` writes local Iceberg tables when `pyiceberg[sql-sqlite]` is installed.*

---

## Generate once and convert to each format

BenchBox separates data generation, format conversion, and query execution so conversion time never leaks into query timings:

```bash
# 1. Generate TPC-H SF 1 source data once
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases generate --non-interactive

# 2. Convert in place to any supported format (updates _datagen_manifest.json)
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format parquet --compression zstd
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format delta --compression zstd
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format iceberg --compression zstd
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format vortex
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format ducklake

# 3. Query converted files in DuckDB external mode (or run --platform ducklake directly)
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases load,power \
  --table-mode external --table-format parquet --iterations 3 --non-interactive
benchbox run --platform ducklake --benchmark tpch --scale 1 --phases load,power \
  --iterations 3 --non-interactive
```

Always pass `--compression` explicitly: BenchBox 0.6.0 defaults `benchbox convert` to `snappy` (later releases switch to `zstd`). Vortex uses its own column-specific encodings and ignores `--compression`.

---

## Compare SF 1 storage size and DuckDB scan time

We generated TPC-H SF 1 once (`1,041.5 MiB` across 8 tables, `8,661,245` rows), converted it to every format, and measured DuckDB 2.0.1 query runtime separately over 3 measurement iterations after 1 warmup.

![TPC-H SF 1 on-disk storage size and DuckDB 2.0.1 22-query median runtime across formats and codecs](../images/tpch_sf1_format_storage_and_query.png)

### Compare on-disk footprint and conversion wall time

Sizes are in **MiB** (`bytes / 1,048,576`, matching BenchBox CLI output). All four Parquet codecs (`none`, `snappy`, `zstd`, `gzip`) appear in the companion Parquet post; this table focuses on cross-format comparisons with `Parquet (none)` as the uncompressed columnar baseline:

| Format | SF 1 Size (MiB) | Compression vs Raw TBL | Convert Time | Notes |
| --- | ---: | ---: | ---: | --- |
| Raw TBL source | 1,041.5 MiB | 1.00x | 2.91 s (datagen) | 62 pipe-delimited `.tbl` shards + manifest |
| Parquet (`none`) | 626.0 MiB | 1.66x | 2.54 s | Uncompressed columnar + dictionary encoding |
| DuckLake (`snappy`) | 338.3 MiB | 3.08x | 4.70 s | Includes 8 per-table `metadata.ducklake` files (~31 MiB) |
| Delta Lake (`snappy`) | 309.5 MiB | 3.37x | 4.36 s | Parquet data + `_delta_log` JSON (`deltalake` 1.7.0) |
| Iceberg (`snappy`) | 307.2 MiB | 3.39x | 5.34 s | Parquet data + manifests (`pyiceberg` 0.12.0) |
| Parquet (`zstd`) | 262.6 MiB | 3.97x | 2.40 s | Universal baseline; fastest compressed write |
| Vortex | 252.7 MiB | 4.12x | 5.20 s | Column-specific encodings (`vortex-data` 0.99.0) |
| Iceberg (`zstd`) | 236.2 MiB | 4.41x | 5.23 s | Requires `pyiceberg[sql-sqlite]` |
| Delta Lake (`zstd`) | 230.7 MiB | 4.51x | 4.45 s | Smallest total footprint on disk |

Three storage details stand out:

1. **Uncompressed Parquet cuts raw text by 40% (1.66x).** Binary types and dictionary encoding save 415.5 MiB before any compressor runs.
2. **Delta Lake and Iceberg honor `zstd` cleanly.** Passing `--compression zstd` drops Delta Lake to 230.7 MiB (4.51x) and Iceberg to 236.2 MiB (4.41x), slightly smaller than standalone PyArrow Parquet (262.6 MiB) because their writers create larger row groups than BenchBox's 122,880-row Parquet default.
3. **DuckLake's per-table catalog adds ~31 MiB at SF 1.** `benchbox convert --format ducklake` writes one `metadata.ducklake` file (~3.9 MiB) per table and keeps its default Parquet codec even when `--compression zstd` is passed.

### Measure DuckDB scan speed apart from conversion time

Every external run below was checked via `duckdb_views()` to verify DuckDB scanned the converted format directly (`read_parquet`, `delta_scan`, or `read_vortex`) rather than falling back to `.tbl` files:

| Mode / Format | Verified Scanner | Load / View Setup | Median 22-Query Total | Per-Query Geometric Mean |
| --- | --- | ---: | ---: | ---: |
| DuckDB native (baseline) | Internal tables | 3,261.0 ms | **292.8 ms** | 10.8 ms |
| Vortex (external) | `read_vortex` | 84.3 ms | **435.6 ms** | 17.0 ms |
| DuckLake (`--platform ducklake`) | DuckLake catalog | 1,287.1 ms | **579.2 ms** | 24.1 ms |
| Parquet (`none`) | `read_parquet` | 21.8 ms | **644.5 ms** | 23.3 ms |
| Parquet (`zstd`) | `read_parquet` | 9.4 ms | **645.0 ms** | 25.6 ms |
| Delta Lake (`snappy`) | `delta_scan` | 182.3 ms | **1,171.7 ms** | 45.7 ms |
| Delta Lake (`zstd`) | `delta_scan` | 261.4 ms | **1,273.8 ms** | 49.9 ms |

- **Internal DuckDB tables remain fastest after paying load time**: loading into `.duckdb` takes 3.26 s up front, then runs all 22 queries in 292.8 ms. External views attach in 9 to 261 ms and pay file decoding on every query.
- **Vortex leads all external formats on DuckDB 2.0.1**: at 435.6 ms, Vortex runs 1.48x faster than Parquet `zstd` (645.0 ms) at a smaller footprint (252.7 MiB).
- **Local `delta_scan` adds overhead**: DuckDB's Delta extension took 1,171.7 to 1,273.8 ms, roughly 1.8x to 2.0x slower than direct `read_parquet` on the same host.

### Account for format-specific trade-offs

- **Parquet codecs**: `zstd` matches uncompressed Parquet query speed (645.0 vs 644.5 ms) at 58% less disk space. See the companion Parquet basics guide and [Parquet Deep Dive](/docs/guides/table-formats/parquet-deep-dive.html) for the full four-codec breakdown.
- **Delta Lake maintenance**: production Delta runs often compact files with `OPTIMIZE` and Z-ORDER (sorting rows across multiple filter columns) on Databricks or Spark; our local DuckDB runs did not include maintenance passes.
- **Iceberg multi-engine scans**: because DuckDB external mode rejects `iceberg` in BenchBox 0.6.0, run Iceberg query comparisons on Spark, Trino, DataFusion, Databricks, or Snowflake.
- **Vortex maturity**: Vortex's column-specific encodings[^vortex-paper] delivered the fastest DuckDB external scans, with the trade-off of narrower ecosystem support (DuckDB extension and experimental DataFusion support).

---

## Choose the right format for your benchmark

| Scenario | Recommended Format | Reason |
| --- | --- | --- |
| Cross-platform baseline | Parquet (`zstd`) | Universal support, 2.4 s convert, matches uncompressed query speed |
| DuckDB scan-heavy external workloads | Vortex | Fastest DuckDB external scan (435.6 ms) and compact footprint (252.7 MiB) |
| DuckDB local ACID workflows | DuckLake (`--platform ducklake`) | Native ACID at 579.2 ms with no external catalog service |
| Databricks and Spark benchmarks | Delta Lake (`zstd`) | Smallest footprint (230.7 MiB) and production lakehouse metadata |
| Multi-engine lakehouse comparisons | Iceberg (`zstd`) | Shared catalogs across Spark, Trino, DataFusion, and cloud warehouses |

---

## Hold format and compression constant across runs

Within one engine (DuckDB 2.0.1), external scan times spanned nearly 3x across formats (435.6 ms on Vortex to 1,273.8 ms on Delta `zstd`), while loading into native tables dropped total runtime to 292.8 ms. Run `benchbox convert` with an explicit `--compression` flag followed by `--table-mode external` so every engine in your comparison reads identical files.

---

## Verify the test environment and limits

All local measurements ran through the published BenchBox 0.6.0 CLI on 2026-12-27.

- **Hardware**: Apple M4, 10 CPU cores, 16 GB RAM, local SSD (macOS 27.0.1 arm64).
- **Software**: BenchBox 0.6.0, DuckDB 2.0.1, Python 3.12.15, PyArrow 24.0.0, `deltalake` 1.7.0, `pyiceberg` 0.12.0 (`sql-sqlite`), `vortex-data` 0.99.0.
- **Benchmark**: TPC-H SF 1 (`8,661,245` rows; `lineitem` = `6,001,215` rows; derived from TPC-H data, not an official TPC benchmark result).
- **Protocol**: Conversion time and disk size were measured in fresh output directories; query runtimes were measured separately over 3 iterations after 1 warmup, verifying every view scanner via `duckdb_views()`.
- **Limits**: Local SF 1 runs fit in OS page cache and omit S3/GCS network latency, spill behavior, Delta `OPTIMIZE`/Z-ORDER, and multi-engine Iceberg scans.

---

## References

[^guides]: [BenchBox Table Format Guides](/docs/guides/table-formats/index.html) and [DuckLake Platform Guide](/docs/platforms/ducklake.html).
[^conv]: [BenchBox Format Conversion Reference](/docs/advanced/format-conversion.html) and [BenchBox GitHub](https://github.com/BenchBox-dev/BenchBox).
[^parquet]: [Apache Parquet](https://parquet.apache.org/).
[^vortex]: [Vortex documentation](https://vortex.dev/) and [Vortex GitHub](https://github.com/vortex-data/vortex).
[^vortex-paper]: [Vortex SIGMOD 2024 paper](https://dl.acm.org/doi/10.1145/3626246.3653396).
[^delta]: [Delta Lake](https://delta.io/).
[^iceberg]: [Apache Iceberg](https://iceberg.apache.org/).
[^ducklake]: [DuckLake announcement](https://duckdb.org/2025/06/03/ducklake.html).

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
