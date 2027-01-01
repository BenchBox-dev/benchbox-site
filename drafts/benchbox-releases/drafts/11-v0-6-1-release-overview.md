---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: benchbox-releases
post_number: 11
type: release-notes
requires_release: 0.6.1
hold: "Publication withheld until Joe approves draft, shared-host timing disclosure (or idle rerun), and publication date"
tags: benchbox, release, datagen, parquet, delta-lake, iceberg, tpc-di, hardcharger
meta_description: "BenchBox v0.6.1 writes Parquet, Delta, and Iceberg directly with ~80% less disk, protects existing databases, enforces exact decimals, and adds Hardcharger."
---

# BenchBox v0.6.1: direct formats, safer runs, exact decimals

BenchBox v0.6.1 writes Parquet, Delta Lake, and Iceberg tables directly without delimited text staging (cutting generated disk space by 78% to 80%), adds ownership guards that protect existing databases and user files from accidental overwrites, and stores money columns as exact `DECIMAL` across most SQL and DataFrame paths.

This release also adds GizmoData's Hardcharger server (beta), expands beta TPC-DI (extract, transform, and load) to 11 more SQL platforms and 6 DataFrame engines, and ships new sampling, top-N, and Vector Search capabilities.

## Generate Parquet, Delta, and Iceberg directly

BenchBox v0.6.0 wrote delimited text files first, generated Parquet or Delta tables second, and kept both copies on disk. BenchBox v0.6.1 writes the target format in one step.

We timed released PyPI wheels of BenchBox v0.6.0 (`benchbox-datagen` 0.4.11) and BenchBox v0.6.1 (`benchbox-datagen` 0.5.1) with `--phases generate` across three alternating pairs per dataset on a 10-core Apple M4 Mac (16 GiB RAM, macOS 27.0.1, Python 3.12.15). Scale factor (SF) sets dataset size (roughly 1 GB at SF 1 for TPC-H), and `zstd` is Zstandard compression, now the default for table formats:

| Dataset | Scale | v0.6.0 median time | v0.6.1 median time | v0.6.0 disk | v0.6.1 disk |
| --- | ---: | ---: | ---: | ---: | ---: |
| TPC-H (`parquet:zstd`) | 1 | 4.51 s | 3.43 s | 1,304.1 MiB | 262.6 MiB |
| TPC-H (`delta:zstd`) | 1 | 8.61 s | 4.63 s | 1,272.2 MiB | 262.7 MiB |
| ClickBench (`parquet:zstd`) | 1 | 2.46 s | 1.59 s | 675.0 MiB | 149.4 MiB |
| TPC-H (`parquet:zstd`) | 10 | 42.46 s | 15.21 s | 13,452.0 MiB | 2,822.7 MiB |
| TPC-H (`delta:zstd`) | 10 | 229.60 s | 43.95 s | 13,023.3 MiB | 2,822.9 MiB |
| ClickBench (`parquet:zstd`) | 10 | 47.08 s | 28.82 s | 6,748.8 MiB | 1,492.8 MiB |

![Two-panel paired horizontal bar chart comparing generated output directory size in MiB for BenchBox v0.6.0 (benchbox-datagen 0.4.11) vs v0.6.1 (benchbox-datagen 0.5.1) with Zstandard compression. At SF 1: TPC-H Parquet drops from 1,304.1 to 262.6 MiB (5.0x smaller), TPC-H Delta from 1,272.2 to 262.7 MiB (4.8x), and ClickBench Parquet from 675.0 to 149.4 MiB (4.5x). At SF 10: TPC-H Parquet drops from 13,452.0 to 2,822.7 MiB (4.8x), TPC-H Delta from 13,023.3 to 2,822.9 MiB (4.6x), and ClickBench Parquet from 6,748.8 to 1,492.8 MiB (4.5x).](../images/v061_generation_disk_space.png)

Disk sizes and file counts are deterministic: v0.6.0 left 62 delimited text files on disk for TPC-H and 1 for ClickBench, while v0.6.1 wrote zero. Wall-clock timings were recorded on a busy development host (one-minute load averages of 6.9-9.0 at SF 1 and 7.4-40.8 at SF 10), so treat the time ratios as directional rather than an idle-host ceiling.

Add one layout option to `--table-format parquet` (or `delta` / `iceberg`) to control physical organization during generation:

| To test | Add | What you get |
| --- | --- | --- |
| Sorted data | `--presort parquet-sorted` | `lineitem` ordered by ship date |
| Many files | `--file-layout parts=8` | Up to eight files per large table in one ordinary run |
| Folders by value | `--file-layout partition=lineitem.l_returnflag` | One folder per partition value (DuckDB, Polars, pandas) |

Plain native Delta Lake and Iceberg generation needs no extra Python packages, though keep `benchbox[table-formats]` installed for fallback conversions (`tpcds_obt`, `joinorder`, `tpcdi`, downloaded `nyctaxi`/`flightdata`, and unorganized sibling tables in organized Delta/Iceberg runs) and client-side loads. For multi-machine generation (`benchbox datagen --datagen-part K/N` and `--verify-parts` on delimited text, Delta, or Iceberg; not yet timed across real clusters), format limits, and the Rust writer internals, see the [organized data generation guide](../usage/organized-data-generation.md), the [datagen CLI reference](../reference/cli/datagen.md), and the companion post *Generating sorted and split Parquet, Delta, and Iceberg*. An upcoming companion post (*Sort, split, or partition*) will measure how layouts affect query times.

## Protect existing databases and files

Earlier BenchBox versions could replace a server database or overwrite tables and files that shared a benchmark name. BenchBox v0.6.1 puts explicit ownership checks in front of destructive operations:

- **Database markers:** Without `--force`, BenchBox replaces only databases carrying its ownership marker and stops if unrelated tables are present or cannot be listed. `--force datagen` also stops on unrelated tables unless you opt in explicitly.
- **File ownership:** Generation and conversion refuse to overwrite or delete files that the dataset manifest does not list, stopping with the exact file path.
- **Incomplete loads and Spark retries:** Loads stop on missing, empty, or duplicated data files, and local Spark, PySpark, and Velox retry failed tasks up to four times (marking the run invalid if every attempt fails).

We tested database protection live on local SQLite, DuckDB, DuckLake, and ClickHouse Local files plus PostgreSQL, Trino, Presto, StarRocks, QuestDB, CedarDB, Doris, Databend, ClickHouse server, and local Spark. Cloud services (Snowflake, Databricks, BigQuery, Redshift, Fabric Warehouse, Snowpark Connect, Firebolt Cloud) and managed Spark services were checked with simulated connections or code review only, not on live services.

## Keep money exact and comparisons trustworthy

BenchBox v0.6.1 removes silent floating-point drift from financial benchmarks and tightens result verification:

- **Exact `DECIMAL` money:** Money columns now use exact `DECIMAL` on QuestDB, in DataFrame runs on Polars, DataFusion, PySpark, and LakeSail, and in the NYC Taxi and Data Vault benchmarks (pandas and Dask still use floating point outside TPC-DI; see the [exact money guide](../platforms/exact-money.md)). Results with exact, floating-point, and unverified amounts now rank separately.
- **Fail-fast decimal checks:** SQLite and cuDF now refuse benchmarks with decimal columns instead of silently converting them to floating point. SSB still runs on cuDF; SSB, ClickBench, FlightData, TSBS DevOps, and Join Order still run on SQLite.
- **Stricter regression and accuracy checks:** `benchbox compare` now judges each query by the median of its measured runs rather than the last run, and fixes `compare --include-plans` so distinct query plans are no longer reported as identical. This release also fixes seven Dask queries that skipped work and several TPC-DS wrong-row bugs across pandas, Dask, Polars, and DataFusion.

## Run Hardcharger, broader TPC-DI, and new queries

- **Hardcharger (beta):** Run SQL benchmarks including TPC-H, TPC-DS, and TPC-DI on a running GizmoData Hardcharger server, version 2.15.0 or later; BenchBox installs only the client driver (see the [Hardcharger platform guide](../platforms/hardcharger.md)). GizmoSQL still works, though GizmoData now gives it bug fixes only, so choose Hardcharger for new deployments.
  - Thanks to **Philip Moore** of GizmoData for proposing Hardcharger support and writing it.
- **TPC-DI on more platforms (beta):** SQL runs add 11 platforms (ClickHouse server, PostgreSQL, CedarDB, StarRocks, Doris, Databend, Trino, PySpark, plus three DuckDB-backed endpoints: DuckLake, Hardcharger, and GizmoSQL), and DataFrame runs add Polars, pandas, Dask, DataFusion, PySpark, and LakeSail (see the [TPC-DI benchmark guide](../benchmarks/tpc-di.md)). Teams can test full historical and incremental ETL against all 258 specification audit checks; all BenchBox TPC-DI results remain unofficial.
- **Sampling and top-N (`read_primitives`):** New queries measure how `LIMIT`, row sampling, and block sampling behave across engines and cloud scans (covered in companion posts *LIMIT is not sampling* and *Two top 100 queries*).
- **Vector Search:** Exact search now runs in DataFrame mode on pandas, Polars, and PySpark, recall averages 100 searches instead of one, and DuckDB and PostgreSQL support Hierarchical Navigable Small World (HNSW) index tuning (covered in *Benchmarking vector search* and the [Vector Search benchmark guide](../benchmarks/vector-search.md)).

## Upgrade in five minutes

Most v0.6.0 commands keep working; check the actions below and see the [v0.6.1 CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.1/CHANGELOG.md) for six narrower breaking changes (including `_external` database names in external mode and `--format csv`/`json` refusals on `datagen`) and result schema 2.17 details.

| If you | Do this |
| --- | --- |
| Change file format, compression, sorting, or file count on an existing database | Pass `--platform-option force_recreate=true` to reload (or `--force datagen` to regenerate files too) |
| Need Snappy compression | Pass `--table-format parquet:snappy` (or `delta:snappy`, `iceberg:snappy`) to `benchbox run`, or `--compression snappy` to `benchbox datagen` and `benchbox convert` (delimited text stays uncompressed by default) |
| Run TPC-H, TPC-DS, or other decimal benchmarks on SQLite or cuDF | Switch to DuckDB |
| Run against a server holding your own tables, or reload an unmarked v0.6.0 BenchBox database | Point server runs at an empty database, or run `--force datagen` once to rebuild an unmarked v0.6.0 database (Python code calling `load_data` directly can still add rows to a same-named table) |
| Gate CI with `benchbox compare` or `--include-plans` | Review regression thresholds for median-based verdicts and recapture saved query plans (v0.6.0 plans cannot be compared with v0.6.1 plans) |
| Compare money queries against v0.6.0 on QuestDB, in DataFrame runs (Polars, DataFusion, PySpark, LakeSail), or in NYC Taxi and Data Vault | Start a new baseline (QuestDB also needs `--force datagen` once to replace an earlier `DOUBLE` load) |
| Compare Vector Search recall, TPC-DI loads on DuckDB/ClickHouse Local, or prior Dask/TPC-DS runs against v0.6.0 | Check "Results to run again" in the changelog and rerun affected baselines |

## Try v0.6.1

Install BenchBox v0.6.1, generate and run TPC-H SF 1 directly in Parquet, or test the new sampling queries in `read_primitives`:

```bash
pip install "benchbox[duckdb]==0.6.1"
benchbox run --platform duckdb --benchmark tpch --scale 1 --table-format parquet --output ./tpch-parquet
benchbox run --platform duckdb --benchmark read_primitives --scale 0.01 --queries sampling_full_scan,sampling_limit,sampling_bernoulli --non-interactive
```

## Sources

- [BenchBox v0.6.1 CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.1/CHANGELOG.md)
- [Organized data generation guide](../usage/organized-data-generation.md)
- [Datagen CLI reference](../reference/cli/datagen.md)
- [Hardcharger platform guide](../platforms/hardcharger.md)
- [TPC-DI benchmark guide](../benchmarks/tpc-di.md)
- [Vector Search benchmark guide](../benchmarks/vector-search.md)
- [Comparing sampling methods](../benchmarks/sampling.md)
- [Exact money guide](../platforms/exact-money.md)
