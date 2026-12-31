---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: benchbox-releases
post_number: 11
type: release-notes
requires_release: 0.6.1
hold: "Publication withheld until BenchBox 0.6.1 is on PyPI and idle-machine 0.6.0 vs 0.6.1 measurements are recorded"
tags: benchbox, release, datagen, parquet, delta-lake, iceberg, tpc-di, hardcharger
meta_description: "BenchBox v0.6.1 writes Parquet, Delta, and Iceberg layouts directly without text staging, adds Hardcharger, expands TPC-DI, and protects existing databases."
---

# BenchBox v0.6.1: faster data, in the layout you need

One `benchbox run` command in BenchBox v0.6.1 writes only the Parquet, Delta Lake, or Iceberg files you ask for, in the layout you want to test. BenchBox v0.6.0 generated delimited text files first, wrote Parquet or Delta tables second, and kept both copies on disk; v0.6.1 writes the finished tables directly.

This release also protects existing server databases and user files from accidental overwrites, stores most money columns as exact `DECIMAL`, adds GizmoData's Hardcharger server (beta), and expands beta TPC-DI (extract, transform, and load) to 11 more SQL platforms and 6 DataFrame engines.

## Compare generation time and disk space

Scale factor (SF) sets a benchmark's dataset size (for TPC-H, SF 1 is roughly 1 GB; other benchmarks define their own scale), and `zstd` is Zstandard compression, now the default.

[TODO: replace this placeholder table and chart slot with released BenchBox 0.6.0 vs 0.6.1 alternating runs on one idle machine at SF 1 and SF 10, three runs each, recording the exact `benchbox-datagen` version beside every 0.6.0 timing.]

| Dataset (SF 1 / SF 10, idle host, medians of 3) | v0.6.0 time | v0.6.1 time | v0.6.0 disk | v0.6.1 disk |
| --- | ---: | ---: | ---: | ---: |
| TPC-H (`parquet:zstd`) | [TBD] | [TBD] | [TBD] | [TBD] |
| TPC-H (`delta:zstd`) | [TBD] | [TBD] | [TBD] | [TBD] |
| ClickBench (`parquet:zstd`) | [TBD] | [TBD] | [TBD] | [TBD] |

[TODO: insert paired disk-space chart (`v061_generation_disk_space.png`) comparing v0.6.0 and v0.6.1 across the three datasets above.]

The companion post *Generating sorted and split Parquet, Delta, and Iceberg* covers how `benchbox-datagen` itself sped up plain Parquet writes across six suites; those figures compare generator versions rather than BenchBox releases, because a fresh v0.6.0 install already accepts the faster 0.4.11 wheel.

## Write Parquet, Delta, or Iceberg directly

Pass `--table-format` to write finished tables in one step with no delimited staging copy left behind:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 1 --table-format parquet
```

Plain native generation writes `--table-format delta` and `--table-format iceberg` directly in Rust without `deltalake` or `pyiceberg`, though keep `benchbox[table-formats]` installed for fallback conversions and client-side Delta Lake or Iceberg loads. Pass `--format` to `benchbox datagen` when you want to write files without running queries (`--format csv` and `--format json` now error instead of falling back silently). More platforms also load Parquet directly in v0.6.1; check the [v0.6.1 CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.1/CHANGELOG.md) for the full list.

Two limits apply:

- **TPC-DI:** It cannot generate or load Delta Lake or Iceberg. Only `benchbox run --table-format parquet` converts its input files to Parquet.
- **Text-converted workloads:** [TODO: list the workloads that still convert from delimited text after checking the released 0.6.1 package.]

## Choose a layout in one command

Add one option to control row order, file count, or folder partitioning during generation:

| To test | Add | What you get |
| --- | --- | --- |
| Sorted data | `--presort parquet-sorted` | `lineitem` ordered by ship date |
| Many files | `--file-layout parts=8` | Up to eight files for each large table |
| Folders by value | `--file-layout partition=lineitem.l_returnflag` | One folder for each value |

`benchbox run` now splits tables into multiple files, so you can test parallel file loading without sorting or starting separate workers. Keep four layout limits in mind:

- `parts=N` on its own (without sorting, clustering, or partitioning) works with delimited text and Parquet, not Delta Lake or Iceberg.
- Plain Delta Lake and Iceberg tables write directly. When you sort, cluster, or partition some tables, BenchBox still writes the benchmark's unorganized tables as delimited text first and converts them, which uses extra disk space.
- Hive-partitioned Parquet loads on DuckDB, Polars, and pandas only.
- Multi-column clustering (Z-order and Hilbert) requires a tuning file and a supporting platform; DuckDB does not support clustering tuning.

See the [organized data generation guide](../usage/organized-data-generation.md) for every option and refusal rule. An upcoming companion post (*Sort, split, or partition*) will measure how each layout changes query times.

## Split large datasets across machines

Pass `benchbox datagen --datagen-part K/N` to generate one share of a delimited text, Delta Lake, or Iceberg dataset per machine (`--datagen-part` refuses Parquet; use `benchbox run --table-format parquet --file-layout parts=N` for single-host Parquet splits). Run `--verify-parts` afterward to check the combined set and publish the load manifest; retry any failed part to repair missing or damaged files, then verify again. The machines need a shared file system, and we have not tested `--datagen-part` across real multi-machine clusters. See the [datagen CLI reference](../reference/cli/datagen.md) for setup details.

## Run Hardcharger and broader TPC-DI

- **Hardcharger (beta):** Run SQL benchmarks including TPC-H, TPC-DS, and TPC-DI on a running GizmoData Hardcharger server, version 2.15.0 or later; BenchBox installs only the client driver (see the [Hardcharger platform guide](../platforms/hardcharger.md)). GizmoSQL still works, though GizmoData now gives it bug fixes only, so choose Hardcharger for new deployments.
- **TPC-DI on more platforms (beta):** SQL runs add 11 platforms (ClickHouse server, PostgreSQL, CedarDB, StarRocks, Doris, Databend, Trino, PySpark, plus three DuckDB-backed endpoints: DuckLake, Hardcharger, and GizmoSQL), and DataFrame runs add Polars, pandas, Dask, DataFusion, PySpark, and LakeSail (see the [TPC-DI benchmark guide](../benchmarks/tpc-di.md)). Teams can run the full historical load, two incremental updates, and all 258 specification audit checks on their own engine. All BenchBox TPC-DI results remain unofficial.

## Measure sampling, top-N, and vector recall

- **Sampling and top-N queries (`read_primitives`):** New queries test how `LIMIT`, row sampling, and block sampling behave across engines and cloud scans (covered in companion posts *LIMIT is not sampling* and *Two top 100 queries*).
- **Vector Search:** Exact search now runs in DataFrame mode on pandas, Polars, and PySpark, recall averages 100 searches instead of one, and DuckDB and PostgreSQL support Hierarchical Navigable Small World (HNSW) index tuning (covered in *Benchmarking vector search* and the [Vector Search benchmark guide](../benchmarks/vector-search.md)).

## Upgrade in five minutes

Most v0.6.0 commands keep working; check the rows below that match your setup, and read the [v0.6.1 CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.1/CHANGELOG.md) for six narrower breaking changes (including `_external` database names in external mode) and result schema 2.17 details.

| If you | Do this |
| --- | --- |
| Reuse a loaded database with a new file layout | Add `--platform-option force_recreate=true` to reload it (or `--force datagen` to regenerate files too) |
| Need Snappy compression | Pass `--table-format parquet:snappy` (or `delta:snappy`, `iceberg:snappy`) to `benchbox run`, or `--compression snappy` to `benchbox datagen` and `benchbox convert`; Zstandard is now the default |
| Run TPC-H, TPC-DS, or other decimal benchmarks on SQLite or cuDF | Switch to DuckDB; both engines now refuse benchmarks with decimal columns (SSB still runs on cuDF; SSB, ClickBench, and five other decimal-free suites still run on SQLite) |
| Point BenchBox at a server holding your own data, or reload an unmarked v0.6.0 database | Use an empty database for server runs, or pass `--force datagen` once to rebuild an unmarked v0.6.0 BenchBox database; BenchBox now replaces only databases carrying its marker and stops on unrelated tables (Python code calling `load_data` directly can still add rows to a same-named table) |
| Gate CI with `benchbox compare` | Check your regression thresholds and recapture `--include-plans` baselines; `compare` now judges each query by the median of its measured runs instead of the last run, and v0.6.0 saved query plans cannot be compared with v0.6.1 plans |
| Compare money queries against v0.6.0 on QuestDB, NYC Taxi, Data Vault, or DataFrames (Polars, DataFusion, PySpark, LakeSail) | Start a new baseline (QuestDB also needs `--force datagen` once to replace an earlier `DOUBLE` load); these paths now store money as exact `DECIMAL`, while pandas and Dask still use floating point outside TPC-DI (see [exact money](../platforms/exact-money.md)) |
| Compare Vector Search recall, or TPC-DI load times on DuckDB or ClickHouse Local, against v0.6.0 | Run both sides again |
| Published Dask results, or TPC-DS results from pandas, Dask, Polars, or DataFusion | Check "Results to run again" in the changelog; several queries returned wrong rows or skipped work |

We tested database protection live on local SQLite, DuckDB, DuckLake, and ClickHouse Local files plus PostgreSQL, Trino, Presto, StarRocks, QuestDB, CedarDB, Doris, Databend, ClickHouse server, and local Spark. Cloud services (Snowflake, Databricks, BigQuery, Redshift, Fabric Warehouse, Snowpark Connect, Firebolt Cloud) and managed Spark services were checked with simulated connections or code review only, not on live services.

## Try v0.6.1 on your benchmark

Run TPC-H SF 1 on DuckDB with plain Parquet, then run a second command with `--presort parquet-sorted` into its own output folder to sort `lineitem` by ship date in one step:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 1 --table-format parquet --output ./tpch-plain
benchbox run --platform duckdb --benchmark tpch --scale 1 --table-format parquet --presort parquet-sorted --output ./tpch-sorted
```

Thanks to **Philip Moore** of GizmoData for proposing Hardcharger support and writing it.

## Sources

- [BenchBox v0.6.1 CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.1/CHANGELOG.md)
- [Organized data generation guide](../usage/organized-data-generation.md)
- [Datagen CLI reference](../reference/cli/datagen.md)
- [Hardcharger platform guide](../platforms/hardcharger.md)
- [TPC-DI benchmark guide](../benchmarks/tpc-di.md)
- [Vector Search benchmark guide](../benchmarks/vector-search.md)
- [Exact money guide](../platforms/exact-money.md)
