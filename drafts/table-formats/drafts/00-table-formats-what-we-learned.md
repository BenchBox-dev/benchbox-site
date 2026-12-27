---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: table-formats
post_number: 0
type: methodology-guide
tags: benchbox, benchmarking, methodology, table-formats, parquet, delta-lake, iceberg, vortex
meta_description: "Format choice shapes storage cost and query speed. We measured TPC-H SF 1 across Parquet, Delta Lake, Iceberg, Vortex, and DuckLake on BenchBox 0.6.0."
---

# Table formats for benchmarking: what we learned

> The data format sitting quietly in the background affects everything from storage costs to query performance to whether your results are reproducible across platforms.

**TL;DR**: Format choice is a benchmark design decision, not just a storage optimization. At TPC-H SF 1 on BenchBox 0.6.0 and DuckDB 2.0.1, the same 1,041.5 MiB raw dataset compresses to 230.7 MiB in Delta Lake (zstd), 236.2 MiB in Iceberg (zstd), 252.7 MiB in Vortex, 262.6 MiB in Parquet (zstd), and 338.3 MiB in DuckLake. On DuckDB 2.0.1 external scans, Vortex (435.6 ms) beats Parquet zstd (645.0 ms) and Delta Lake (1,171.7 to 1,273.8 ms), while Parquet remains the universal cross-engine baseline.

---

## Introduction

When comparing database performance, format choice introduces variables that are easy to overlook. Platform A loads CSV. Platform B loads Parquet. Platform B wins by 3x on query performance. Is Platform B faster, or is it benefiting from columnar storage and predicate pushdown?

We built format support into BenchBox because we kept running into that question: Can I compare DuckDB on Parquet against Databricks on Delta Lake fairly? What does format conversion actually cost? When does Vortex's scan speed show up in real TPC-H queries?

This post summarizes what we measured on BenchBox 0.6.0 with DuckDB 2.0.1. For the full technical references, see the [Table Format Guides](/docs/guides/table-formats/index.html) and [Format Conversion Reference](/docs/advanced/format-conversion.html).

---

## The format landscape

### File formats vs table formats

**File formats** (Parquet, Vortex) define how data is serialized to bytes. Each file is self-contained with no external state or metadata management.

**Table formats** (Delta Lake, Iceberg, DuckLake) build on file formats, typically Parquet. They add transaction logs for ACID guarantees, schema evolution, time travel, and compaction. The "table" is the collection of files plus metadata.

| Format | Type | Key Strength | Best For |
| --- | --- | --- | --- |
| Parquet | File | Universal support | Baseline, cross-engine portability |
| Vortex | File | Composable encodings, fast scans | DuckDB and DataFusion analytical scans |
| Delta Lake | Table | ACID, time travel | Databricks and Spark ecosystems |
| Iceberg | Table | Multi-engine independence | Cross-platform lakehouses |
| DuckLake | Table | DuckDB-native ACID | Local development, DuckDB workflows |

For benchmarking, the distinction matters:

- File formats are simpler to set up and more portable across platforms
- Table formats add metadata overhead and catalog setup, but reproduce production lakehouse conditions

### When format choice matters

**Format matters when:**

- Comparing across platforms (format support and compression defaults vary by platform)
- Measuring storage costs (compression ratios range from 1.66x to 4.51x on TPC-H SF 1 alone)
- Testing query features (predicate pushdown, statistics-based row-group pruning, external scans)
- Running at large scale factors or against cloud object storage where I/O time dominates

**Format matters less when:**

- Comparing queries on the same platform after materializing into native internal tables
- Testing CPU-bound joins where scan time is a tiny fraction of query runtime

### Platform compatibility

Platform capabilities below reflect BenchBox 0.6.0's `format_capabilities.py` registry (`Native` means built-in support; `Extension` means an optional extension or package; `Experimental` means early support with known caveats):

| Platform | Parquet | Vortex | Delta Lake | Iceberg | DuckLake |
| --- | --- | --- | --- | --- | --- |
| DuckDB | Native | Extension | Extension | Experimental* | Native (`--platform ducklake`) |
| DataFusion | Native | Experimental | Extension | Extension | - |
| Spark | Native | - | Extension | Extension | - |
| Databricks | Native | - | Native | Supported | - |
| Snowflake | Native | - | - | Supported | - |
| BigQuery | Native | - | - | Supported | - |
| Trino / Presto | Native | - | Extension | Extension | - |
| Polars | Native | - | Native | - | - |

*In BenchBox 0.6.0, `benchbox run --platform duckdb --table-mode external --table-format iceberg` is rejected (`Platform 'DuckDB' does not support table format 'iceberg'`), while `benchbox convert --format iceberg` writes local Iceberg tables once `pyiceberg[sql-sqlite]` is installed.

---

## BenchBox format workflow

BenchBox separates data generation from format conversion. Generate TPC-H once, convert the generated directory to any supported format, and then run queries against those converted files:

```bash
# Step 1: generate TPC-H SF 1 data (writes benchmark_runs/datagen/tpch_sf1__backend_native)
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases generate --non-interactive

# Step 2: convert to target format (updates _datagen_manifest.json in place)
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format parquet --compression zstd
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format delta --compression zstd
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format iceberg --compression zstd
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format vortex
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format ducklake
```

In BenchBox 0.6.0, `benchbox convert --compression` accepts `snappy` (the 0.6.0 default; upcoming releases switch the default to `zstd`), `zstd`, `gzip`, and `none`. Always pass `--compression` explicitly so comparisons stay reproducible across versions. Vortex uses its own composable encodings and ignores `--compression`.

To query converted Parquet, Delta Lake, or Vortex tables in DuckDB external mode without materializing native tables, run `--phases load,power --table-mode external --table-format <format>` after converting. For DuckLake, run `--platform ducklake` directly (DuckLake is a platform target rather than a `--table-format` value).

---

## Key findings

We generated TPC-H SF 1 once (`1,041.5 MiB` / `1,092.1 MB` decimal across 8 tables, `8,661,245` rows), converted it to every format with `benchbox convert`, and measured DuckDB 2.0.1 query runtime separately across 3 measurement iterations after 1 warmup (22 TPC-H queries per iteration).

![TPC-H SF 1 on-disk storage size and DuckDB 2.0.1 22-query median runtime across formats and codecs](../images/tpch_sf1_format_storage_and_query.png)

### Storage efficiency and conversion time

Sizes below are in **MiB** (`bytes / 1,048,576`, matching BenchBox CLI output). Full byte counts and decimal MB equivalents are recorded in the [v0.6.0 measurement log](../research/format-measurements-v060-2026-12-27.md).

| Format | SF 1 Size (MiB) | Ratio vs Parquet (none) | Convert Time | Notes |
| --- | ---: | ---: | ---: | --- |
| Raw TBL source | 1,041.5 MiB | 1.66x | 2.91 s (datagen) | 62 pipe-delimited `.tbl` shards + manifest |
| Parquet (`none`) | 626.0 MiB | 1.00x | 2.54 s | Columnar + dictionary encoding, no compression |
| Parquet (`snappy`) | 341.7 MiB | 0.55x | 2.44 s | BenchBox 0.6.0 `convert` default |
| DuckLake (`snappy`) | 338.3 MiB | 0.54x | 4.70 s | Includes 8 per-table `metadata.ducklake` files (~31 MiB total) |
| Delta Lake (`snappy`) | 309.5 MiB | 0.49x | 4.36 s | Parquet data + `_delta_log` JSON (`deltalake` 1.7.0) |
| Iceberg (`snappy`) | 307.2 MiB | 0.49x | 5.34 s | Parquet data + metadata manifests (`pyiceberg` 0.12.0) |
| Parquet (`zstd`) | 262.6 MiB | 0.42x | 2.40 s | Strongest size-to-speed balance |
| Vortex | 252.7 MiB | 0.40x | 5.20 s | Composable encodings (`vortex-data` 0.99.0) |
| Parquet (`gzip`) | 246.8 MiB | 0.39x | 4.02 s | Smallest Parquet output, slowest conversion |
| Iceberg (`zstd`) | 236.2 MiB | 0.38x | 5.23 s | Requires `pyiceberg[sql-sqlite]` extra |
| Delta Lake (`zstd`) | 230.7 MiB | 0.37x | 4.45 s | Smallest total footprint on disk |

Three details jumped out in the 0.6.0 rerun:

1. **Delta Lake and Iceberg now honor `zstd` cleanly.** With `deltalake` 1.7.0 and `pyiceberg` 0.12.0, passing `--compression zstd` drops Delta Lake from 309.5 MiB to 230.7 MiB and Iceberg from 307.2 MiB to 236.2 MiB. Both finish slightly smaller than standalone PyArrow Parquet (`262.6 MiB`) because their writers group larger Parquet row groups than BenchBox's 122,880-row Parquet converter default.
2. **DuckLake's per-table catalog adds ~31 MiB at SF 1.** `benchbox convert --format ducklake` writes a separate `metadata.ducklake` file (~3.9 MiB) for each table and keeps its default Parquet compression even when `--compression zstd` is passed (`338.4 MiB` vs `338.3 MiB`).
3. **Uncompressed Parquet alone cuts raw TBL size by 40%.** Moving from pipe-delimited text (`1,041.5 MiB`) to uncompressed Parquet (`626.0 MiB`) saves 415.5 MiB purely from binary types and dictionary encoding before any compressor runs.

### DuckDB 2.0.1 query runtime (separated from conversion time)

Every external-table run below was inspected via `duckdb_views()` to verify DuckDB scanned the converted format directly (`read_parquet`, `delta_scan`, or `read_vortex`) rather than falling back to `.tbl` files.

| Mode / Format | Verified Scanner | Load / View Setup | Median 22-Query Total | Per-Query Geomean |
| --- | --- | ---: | ---: | ---: |
| DuckDB native (baseline) | Materialized tables | 3,261.0 ms | **292.8 ms** | 10.8 ms |
| Vortex (external) | `read_vortex` | 84.3 ms | **435.6 ms** | 17.0 ms |
| DuckLake (`--platform ducklake`) | DuckLake catalog | 1,287.1 ms | **579.2 ms** | 24.1 ms |
| Parquet (`none`) | `read_parquet` | 21.8 ms | **644.5 ms** | 23.3 ms |
| Parquet (`zstd`) | `read_parquet` | 9.4 ms | **645.0 ms** | 25.6 ms |
| Parquet (`snappy`) | `read_parquet` | 11.7 ms | **953.8 ms** | 37.2 ms |
| Delta Lake (`snappy`) | `delta_scan` | 182.3 ms | **1,171.7 ms** | 45.7 ms |
| Parquet (`gzip`) | `read_parquet` | 11.5 ms | **1,235.0 ms** | 49.3 ms |
| Delta Lake (`zstd`) | `delta_scan` | 261.4 ms | **1,273.8 ms** | 49.9 ms |

Four takeaways stand out:

- **Native DuckDB tables are still fastest after paying load time.** Materializing into `.duckdb` costs 3.26 s up front, then runs all 22 TPC-H queries in 292.8 ms. External views create in 9 to 261 ms, then pay file scan and decoding cost on every query.
- **Vortex is the fastest external format on DuckDB 2.0.1.** At 435.6 ms, Vortex runs 1.48x faster than Parquet zstd (645.0 ms) and 2.19x faster than Parquet snappy (953.8 ms), while occupying less disk space than either (252.7 MiB).
- **Parquet `zstd` beats `snappy` and `gzip` on DuckDB 2.0.1.** Zstd matches uncompressed Parquet in query speed (645.0 ms vs 644.5 ms) at less than half the file size, while Snappy runs slower (953.8 ms) and Gzip runs nearly 2x slower (1,235.0 ms) due to decompression cost.
- **Delta Lake external scans add overhead locally.** Reading Delta tables through DuckDB's `delta_scan` extension takes 1,171.7 ms (snappy) to 1,273.8 ms (zstd), roughly 1.8x to 2.0x slower than direct `read_parquet` on the same host.

### Format-specific notes

#### Parquet compression options

All four CLI codecs (`none`, `snappy`, `zstd`, `gzip`) are covered in depth in the companion Parquet guide (shared SF 1 dataset). For full details, see [Parquet Deep Dive](/docs/guides/table-formats/parquet-deep-dive.html).

#### Delta Lake: OPTIMIZE and production conditions

Delta Lake's transaction log adds small metadata overhead at write time (`_delta_log` JSON files). Running `OPTIMIZE` compacts small files and Z-ORDER clusters data by filter columns, which requires Databricks or a Delta engine with maintenance write support. We measured local Delta storage (`309.5 MiB` snappy, `230.7 MiB` zstd) and local DuckDB `delta_scan` runtime, and did not run Databricks maintenance benchmarks. See [Delta Lake Guide: Performance Considerations](/docs/guides/table-formats/delta-lake-guide.html#performance-considerations).

#### Iceberg: local catalog and cross-engine comparisons

Iceberg's value for benchmarking is engine independence: write data once, query from any engine sharing a catalog. With `pyiceberg[sql-sqlite]`, `benchbox convert --format iceberg` builds a local SQLite-backed catalog (`307.2 MiB` snappy, `236.2 MiB` zstd). Because DuckDB external mode rejects `iceberg` in BenchBox 0.6.0, cross-engine Iceberg query benchmarks belong on engines with full Iceberg scan support (Spark, Trino, DataFusion, Databricks, Snowflake). See [Apache Iceberg Guide: Multi-Engine Workflows](/docs/guides/table-formats/iceberg-guide.html#multi-engine-workflows).

#### Vortex: composable encodings

Vortex applies column-specific encodings automatically rather than relying on a single general-purpose compressor ([Vortex documentation](https://vortex.dev/), [SIGMOD 2024 paper](https://dl.acm.org/doi/10.1145/3626246.3653396)). Even at local SF 1, our DuckDB 2.0.1 run shows Vortex's encoding advantage directly: 252.7 MiB on disk and 435.6 ms across all 22 TPC-H queries, outpacing every Parquet codec in external mode. The trade-off is narrower ecosystem maturity (DuckDB extension plus experimental DataFusion support). See [Vortex Guide: Maturity Considerations](/docs/guides/table-formats/vortex-guide.html#maturity-considerations).

---

## Decision guide

| Scenario | Recommended Format | Reason |
| --- | --- | --- |
| Cross-platform baseline | Parquet (`zstd`) | Universal support, fast conversion (2.4 s), matches uncompressed query speed |
| DuckDB scan-heavy external workloads | Vortex | Fastest external scan on DuckDB 2.0.1 (435.6 ms) and compact footprint (252.7 MiB) |
| DuckDB local ACID workflows | DuckLake (`--platform ducklake`) | Native ACID with 579.2 ms query runtime and no external catalog service |
| Databricks and Spark benchmarks | Delta Lake (`zstd`) | Smallest on-disk footprint (230.7 MiB) and production-realistic lakehouse behavior |
| Multi-engine lakehouse comparisons | Iceberg (`zstd`) | Engine independence via shared catalogs across Spark, Trino, DataFusion, and cloud warehouses |

---

## Try it yourself

```bash
# 1. Generate TPC-H SF 1 data
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases generate --non-interactive

# 2. Convert in place to Parquet (zstd) so _datagen_manifest.json records the files
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native \
  --format parquet --compression zstd

# 3. Query the converted Parquet files in DuckDB external mode
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases load,power \
  --table-mode external --table-format parquet --iterations 3 --non-interactive

# Or benchmark DuckLake directly via its platform adapter
benchbox run --platform ducklake --benchmark tpch --scale 1 --phases load,power \
  --iterations 3 --non-interactive
```

---

## What we learned

Format choice is a benchmark design decision, not an afterthought. Comparing one platform on raw text against another on Parquet measures file parsing more than query execution. Even within one engine (DuckDB 2.0.1), external scan times across formats span nearly 3x (435.6 ms on Vortex to 1,273.8 ms on Delta zstd), while materializing into native DuckDB tables drops runtime further to 292.8 ms.

BenchBox's `convert` plus `--table-mode external` workflow lets you hold both format and compression codec constant across runs, separating storage choices from engine differences.

---

## Methodology

All local measurements were run through the published BenchBox 0.6.0 CLI on 2026-12-27.

- **Hardware**: Apple M4, 10 CPU cores, 16 GB RAM, local SSD (macOS 27.0.1 arm64)
- **Software**: BenchBox 0.6.0, DuckDB 2.0.1, Python 3.12.15, PyArrow 24.0.0, `deltalake` 1.7.0, `pyiceberg` 0.12.0 (`sql-sqlite`), `vortex-data` 0.99.0
- **Benchmark**: TPC-H SF 1 (`8,661,245` rows; `lineitem` = `6,001,215` rows)
- **Separation of phases**: Conversion wall time and on-disk storage were measured per format in fresh output directories. Query runtimes were measured separately over 3 measurement iterations after 1 warmup, verifying every external view's scanner via `duckdb_views()`.
- **Limitations**: Single-machine local SSD runs at SF 1 fit comfortably in OS page cache and do not capture S3/GCS network latency or large-scale spill behavior. Delta Lake maintenance (`OPTIMIZE`, Z-ORDER) and multi-engine Iceberg queries were not run locally.

---

## References

1. [Apache Parquet](https://parquet.apache.org/)
2. [Delta Lake](https://delta.io/)
3. [Apache Iceberg](https://iceberg.apache.org/)
4. [DuckLake](https://duckdb.org/2025/06/03/ducklake.html)
5. [Vortex](https://vortex.dev/) / [Vortex GitHub](https://github.com/vortex-data/vortex)
6. [Vortex SIGMOD 2024 paper](https://dl.acm.org/doi/10.1145/3626246.3653396)
7. [BenchBox GitHub](https://github.com/BenchBox-dev/BenchBox)
8. [BenchBox Table Format Guides](/docs/guides/table-formats/index.html)
9. [BenchBox Format Conversion Reference](/docs/advanced/format-conversion.html)
10. [BenchBox DuckLake Platform Guide](/docs/platforms/ducklake.html)
