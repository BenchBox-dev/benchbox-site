---
tags: [intermediate, concept, tpc-di]
---

<!-- Copyright 2026 Joe Harris / BenchBox Project. Licensed under the MIT License. -->

<!-- markdownlint-disable MD028 -->

# TPC-DI Benchmark

> [!IMPORTANT]
> TPC-DI in BenchBox is a beta benchmark. It runs in SQL mode and in DataFrame mode; [Supported engines and tested scales](#supported-engines-and-tested-scales) lists the engines. Standard runs use scale factor 3, 5 (default), 10, or 100 and report `TPC_DI_RPS` when the 258-test audit passes, with the audit evidence recorded in the result bundle. The Results Explorer ranks qualifying TPC-DI results by `TPC_DI_RPS` at scale factors 3, 5, 10, and 100; the local `benchbox report rankings` command does not rank TPC-DI results. Deterministic sub-scales (`0.01`, `0.1`, and `1`) are supported for local testing and CI and are labeled as unofficial sub-scale runs. Earlier pre-v0.6.0 results were withdrawn because they did not run the TPC-DI ETL workload. Every TPC-DI result carries the label "Derived from TPC-DI. Not an audited TPC result; not comparable to TPC Benchmark Results."

A DataFrame run implements the ETL in the engine's DataFrame API and writes the warehouse to Delta Lake at each commit point, inside the timed phases. DuckDB then audits the Delta tables with the unmodified audit SQL, and the result records `duckdb-export` as the audit engine. The audit itself is not timed. Each phase's validation query also runs in DuckDB inside the timed phase, so a DataFrame run's times include that work.

> **CLI name:** `tpcdi` - use `benchbox run --benchmark tpcdi`

## Overview

The TPC-DI (Transaction Processing Performance Council - Data Integration) benchmark evaluates end-to-end data integration and ETL (Extract, Transform, Load) pipelines rather than read-only analytical queries. It simulates a financial services data warehouse that ingests CSV, fixed-width FinWire, and XML feeds across three phases:

1. **Batch 1 (Historical Load):** Populates dimension, fact, financial, and reference tables from the full historical staging tree.
2. **Batches 2 and 3 (Incremental Updates):** Applies two incremental update batches with Slowly Changing Dimension (SCD) Type 1 and Type 2 history tracking and concurrent visibility queries.
3. **Automated Audit:** Executes the 258 specification audit checks against the loaded warehouse and verifies that each incremental update completes within the 3,600-second specification limit and leaves the staging manifest unchanged.

BenchBox's TPC-DI ETL is based on Shannon Barrow's [databricks-tpc-di](https://github.com/shannon-barrow/databricks-tpc-di) (MIT). See [Credits](#credits) for the other projects this implementation draws on.

## Supported engines and tested scales

The table gives the largest scale factor at which each engine and mode passed all
258 audit checks with all 20 warehouse tables equal to DuckDB's, on a 16 GB Linux
host.

> [!WARNING]
> BenchBox warns, and still runs, above the largest scale factor in this table. No
> larger scale has passed this check, so the run may run out of memory or time. A
> newer engine version than the one listed runs without a notice and has not been
> tested. The default scale factor is 5, which is above the limit for some engines.
> Read the [known reader faults](#known-reader-faults) before you use StarRocks or Doris.

| Engine and mode | `--platform` value | Tested version | Largest scale factor passed | Install extras |
| --- | --- | --- | --- | --- |
| DuckDB, SQL | `duckdb` | 2.0.1 | 10 | `duckdb` |
| DataFusion, SQL | `datafusion` | 55.0.0 | 10 | `datafusion` |
| ClickHouse Local, SQL | `clickhouse-local` | 4.5.0 (chDB) | 10 | `clickhouse-local` |
| ClickHouse server, SQL | `clickhouse:server` | 26.11 | 5 | `clickhouse-server` |
| DuckLake, SQL (DuckDB runs the SQL) | `ducklake` | 2.0.1 | 5 | `ducklake` |
| Hardcharger, SQL (DuckDB runs the SQL) | `hardcharger` | 2.15.1 | 5 | `hardcharger` |
| GizmoSQL, SQL (DuckDB runs the SQL) | `gizmosql` | 1.42.5 | 5 | `gizmosql` |
| PostgreSQL, SQL | `postgresql` | 18.6 | 3 | `postgresql` |
| CedarDB, SQL | `cedardb` | v2026-12-02 | 3 | `postgresql` |
| StarRocks, SQL | `starrocks` | 4.1.8 | 5 | `starrocks` |
| Apache Doris, SQL | `doris` | 4.0.3 | 5 | `doris` |
| Trino, SQL | `trino` | 484 | 5 | `trino` |
| PySpark, SQL | `pyspark --mode sql` | 4.2.0 | 5 | `pyspark` |
| Velox (Gluten on Spark), SQL | `velox:remote` | 1.8.0 | 3 | `velox` |
| Databend, SQL | `databend` | 1.2.925-patch-16 | 5 | `databend` |
| Polars, DataFrame | `polars-df` | 2.1.0 | 10 | `polars`, `duckdb`, `table-formats` |
| DataFusion, DataFrame | `datafusion-df` | 55.0.0 | 5 | `datafusion`, `duckdb`, `table-formats` |
| pandas, DataFrame | `pandas-df` | 3.0.5 | 5 | `pandas`, `duckdb`, `table-formats` |
| Dask, DataFrame | `dask-df` | 2026.8.0 | 5 | `dask`, `duckdb`, `table-formats` |
| PySpark, DataFrame | `pyspark-df` | 4.2.0 | 3 | `pyspark`, `duckdb`, `table-formats` |
| LakeSail, DataFrame | `lakesail-df` | 0.8.0 | 5 | `lakesail`, `duckdb`, `table-formats` |

Install the extras in one list, for example
`pip install "benchbox[polars,duckdb,table-formats]"`. DataFrame runs use DuckDB
and Delta Lake, and DuckDB's `delta` extension, for the audit.

During the timed historical load, every engine reads `CustomerMgmt.xml` with
BenchBox's XML reader, which needs no DuckDB extension.

Scale limits and memory:

- At scale factor 5 the historical load runs out of CedarDB's working memory in
  the 8 GiB container, and BenchBox's memory check refuses PySpark in
  DataFrame mode, which it estimates to need 18 GB.
- On Dask each step's output is collected into one frame for the Delta commit, so
  the largest table must fit in memory on the client. Dask's incremental updates
  are far slower than DuckDB's: about 136 s each at scale factor 3, against about
  1 s.
- DataFusion, Polars, pandas, Dask, PySpark and LakeSail DataFrame mode keep the
  warehouse in memory, so durability (clause 3.4.6) is not claimed for them.

### Engine settings

The `docker/` files below are in the
[BenchBox repository](https://github.com/BenchBox-dev/BenchBox/tree/v0.6.1/docker), not in the PyPI package. Run the
`docker compose` commands from a checkout of v0.6.1.

- **PostgreSQL**: pass `--platform-option username=benchbox --platform-option
  password=benchbox` for the bundled `docker/postgresql/docker-compose.yml`. At
  scale factor 3 and above PostgreSQL needs more shared memory than Docker's 64 MB
  default. That file already sets it; start your own container with
  `--shm-size=1g`. CedarDB takes the same
  kind of options.
- **StarRocks**: for the bundled `docker/starrocks/docker-compose.yml`, pass
  `--platform-option port=19030 --platform-option http_port=18040`.
- **Apache Doris**: for the bundled `docker/doris/docker-compose.yml`, pass
  `--platform-option port=19031 --platform-option http_port=18030
  --platform-option be_http_port=18040`.
- **ClickHouse server**: pass `--platform-option password=...`. TPC-DI needs
  version 26.11 or newer and refuses an older server before loading anything;
  `docker compose -f docker/clickhouse/docker-compose.yml -f
  docker/clickhouse/docker-compose.tpcdi.yml up -d` starts 26.11.
- **Trino**: needs an Iceberg catalog for the warehouse
  (`--platform-option catalog=iceberg`), a Hive catalog to read the staging files
  (`--platform-option source_catalog=hive`), and the BenchBox data directory
  mounted into the server at the same path as on the client. It runs the audit's
  checks as separate statements.
- **PySpark SQL**: run with `--platform pyspark --mode sql --platform-option
  table_format=delta` on Java 17 or 21, with the Delta Lake jar on Spark's
  classpath, for example `PYSPARK_SUBMIT_ARGS="--packages
  io.delta:delta-spark_4.2_2.13:4.5.0 pyspark-shell"`. It is tested with Delta
  Lake 4.5.0. Other table formats are refused. PySpark DataFrame mode also needs
  Java 17 or 21. See [Spark task retries](#spark-task-retries).
- **Velox (Gluten on Spark)**: needs a Spark Connect server that is already running.
  Run with `--platform velox:remote --platform-option table_format=delta`. This
  needs a BenchBox version after v0.6.1. To start the server, use a checkout of
  that version, not of v0.6.1: in `docker/velox/`, use
  `docker-compose.tpcdi.yml` over `docker-compose.yml`. The tested version is
  Gluten's, on Spark 4.0.2 with Delta Lake 4.4.1. Velox runs part of each query
  and Spark runs the rest. Each result records the share of operators that Velox
  ran, and how many table scans each of them ran, for the ETL and for the audit,
  in `platform.execution_engine.observed_native_share`. BenchBox reads this from
  the server's Spark UI during the run, on port 4040 or the port in
  `SPARK_UI_PORT`. If it cannot read the UI, the result says so and records no
  share. A result can be published only if Velox ran at least 90% of the table
  scans, both in the ETL and in the whole run.
- **LakeSail**: DataFrame mode needs a Sail server that is already running. BenchBox
  refuses a server older than 0.8.0, or one whose version it cannot read. The result
  records the server's version.
- **Databend**: for a server you run yourself, use
  `--platform databend:self-hosted` with `--platform-option host=...` and its
  user and password (add `--platform-option ssl=false` for plain HTTP). A server
  on `localhost` is recorded as self-hosted without the suffix. Set
  `BENCHBOX_ACKNOWLEDGE_BILLABLE_PLATFORM=1`, which BenchBox asks of every
  Databend run. TPC-DI needs version 1.2.925-patch-16 or newer and refuses an older
  server, which can silently drop rows from some joins;
  `docker compose -f docker/databend/docker-compose.yml up -d` starts it.
- **DuckDB-based engines**: with DuckLake, Hardcharger or GizmoSQL, DuckDB runs
  every TPC-DI statement, so do not read the result as a second SQL engine.
  DuckLake stores and commits the tables.
  Hardcharger and GizmoSQL servers read the generated source files by path, so they
  must see the benchmark's data directory.

### Known reader faults

TPC-DI queries the warehouse while it is being updated. Two engines have a known
fault in those concurrent reads:

- **StarRocks 4.1.8 can return an inconsistent read.** During an append to
  `FactMarketHistory`, one query returned the new row count but the old maximum
  batch ID. We reproduced this [inconsistent read](https://github.com/StarRocks/starrocks/issues/88425)
  outside BenchBox. A correct final warehouse does not guarantee consistent reads
  during updates. The existing score remains ranked, but we will not publish a new
  StarRocks result until a fix is verified.
- **Doris 4.0.3 can fail a read.** During `INSERT OVERWRITE`, a concurrent query can
  rarely fail with error 1105 (`errCode = 2` with no detail). The failed query
  returned no rows, and we observed no incorrect results. BenchBox treats the read as
  a failure, not as an empty table, so the run fails.

### Spark task retries

A fault in Spark 4.2.0 can lose a cached block while a step publishes its tables. The
read then fails with `Block ... does not exist`. When BenchBox starts Spark on the
local machine, it allows up to four attempts per task, so a retry can recover the
read. If the query still fails, the run is invalid. The fault was shown on plain Spark
and has not been reproduced with Delta Lake.

BenchBox warns about failed task attempts and records their number in
`execution.failed_task_attempts`:

- The count covers the whole run, including setup and failures that Spark did not
  retry. Only attempts within the timed phases add to those times.
- `0` means that no failures were observed.
- `not_captured` means that the count was unavailable.
- If the field is absent, no count was recorded.

### How an engine qualifies

BenchBox qualifies a SQL engine for TPC-DI through four gates:

- **Cross-engine warehouse equality at SF 0.01:** Full TPC-DI exports match DuckDB row for row and value for value across all 20 warehouse tables in CI.
- **Fault sensitivity at SF 0.01:** Declared dialect adaptations to the audit SQL are checked against broken-warehouse fixtures.
- **SF 3 qualification:** A full SF 3 run passes all 258 audit checks within two hours, matches DuckDB's SF 3 export across all 20 tables, and records visibility evidence.
- **Audit-modification agreement:** Original versus adapted audit SQL is verified for identical outcomes at SF 3 and SF 5 on DuckDB.

## Warehouse Schema

The TPC-DI warehouse contains 20 core tables populated across the historical and incremental batches:

- **Dimensions (8 tables):** `DimAccount`, `DimBroker`, `DimCompany`, `DimCustomer`, `DimDate`, `DimSecurity`, `DimTime`, and `DimTrade`. `DimAccount`, `DimBroker`, `DimCompany`, `DimCustomer`, and `DimSecurity` track history with SCD Type 1/Type 2 columns (`IsCurrent`, `BatchID`, `EffectiveDate`, `EndDate`).
- **Fact and financial tables (5 tables):** `FactCashBalances`, `FactHoldings`, `FactMarketHistory`, `FactWatches`, and `Financial`.
- **Reference and operational tables (7 tables):** `Industry`, `Prospect`, `StatusType`, `TaxRate`, `TradeType`, `Audit`, and `DImessages`.

```mermaid
erDiagram
    DimDate ||--o{ DimTrade : trade_date
    DimTime ||--o{ DimTrade : trade_time
    DimCustomer ||--o{ DimAccount : owns
    DimCustomer ||--o{ DimTrade : customer
    DimAccount ||--o{ DimTrade : account
    DimSecurity ||--o{ DimTrade : security
    DimCompany ||--o{ DimSecurity : issues
    DimBroker ||--o{ DimTrade : broker
    DimSecurity ||--o{ FactMarketHistory : security
    DimCustomer ||--o{ FactWatches : customer
    DimSecurity ||--o{ FactWatches : security
    DimAccount ||--o{ FactCashBalances : account
    DimAccount ||--o{ FactHoldings : account
    DimSecurity ||--o{ FactHoldings : security
```

## Source Data Generation

The [TPC-DI generator reference](../datagen/generators/tpc-di.md) explains how to write the staging tree independently. Generating those files does not run the warehouse load or audit checks.

TPC-DI source data comes only from `benchbox-datagen` (pre-built wheels that install with BenchBox). It needs no Java and no download from the TPC. BenchBox does not run the TPC's DIGen. The backend selector cannot switch TPC-DI to DIGen. `benchbox-datagen` reproduces DIGen 1.1.0: its staging data files match DIGen byte for byte at scale factors 3 and 5, and BenchBox core pins those digests in integration tests.

The legacy Python generator has been removed: `--datagen-backend legacy` is refused for TPC-DI. Stored results that name the `digen` provider keep their provider, tools hash and report evidence.

### Input layouts and formats

TPC-DI warehouse tables cannot be sorted, partitioned or clustered. To test how the layout or format of the source files affects the load, use `--file-layout`, `--table-format parquet` or `--compression zstd`. [TPC-DI input files](../usage/organized-data-generation.md#tpc-di-input-files) lists the tables, engines and options. For example:

```bash
benchbox run --platform datafusion --benchmark tpcdi --scale 3 --phases generate,load,power \
  --file-layout cluster=WatchHistory.w_c_id,cluster=WatchHistory.w_s_symb,parts=4
```

- **Batches:** sorting and clustering apply to all three batches. Splitting applies to the historical batch.
- **Codec:** `parquet:zstd`, `parquet:snappy` or `parquet:none` picks the Parquet codec.
- **Python:** pass the same settings as `data_organization=`, for example `{"table_configs": {"Trade": [{"name": "t_dts"}]}, "parts": 4}`, `{"output_format": "parquet"}` or `{"compression": "zstd"}`. A `DataOrganizationConfig` object must name its `output_format`.
- **Files:** the generated files stay unchanged and still supply the row counts, the audit and the answer key. BenchBox prepares the changed copy in its own `source/layout-*` directory and removes it when the run ends. A killed run can leave that directory behind; delete it when no run is active.
- **Result:** the run is non-standard. The result records the layout, reports `not_validated`, has no `tpc_di_rps`, and is never published or ranked.

Expect little change in load time. At scale 0.1, the median historical load of three interleaved runs on one Mac was:

| Engine | Text | Parquet | Zstandard text |
| --- | --- | --- | --- |
| DuckDB | 1.17 s | 1.13 s | 1.18 s |
| ClickHouse Local | 2.05 s | 1.97 s | 2.03 s |

## Metric and Audit Gate

BenchBox reports the specification throughput metric `TPC_DI_RPS` only when all 258 audit checks pass, both incremental updates finish within 3,600 seconds, visibility checks complete, and the staging manifest is intact.

`TPC_DI_RPS` is the geometric mean combining historical load throughput with the lower of the two incremental update throughputs, applying a minimum 1,800-second denominator floor to each incremental update per the TPC-DI specification.

Result bundles record SHA-256 digests of the canonical ETL SQL, the original and executed audit SQL, and the staging manifest alongside the audit counts.

### What the result contains

A TPC-DI run writes result schema 2.14 or later:

- `benchmark.tpcdi` records the source, timing, audit, visibility and validity evidence.
- `summary.tpc_metrics` holds `tpc_di_rps` and the three phase throughputs: `th` for the historical load, and `ti1` and `ti2` for the incremental updates.
- The timed rows are `TDI_HISTORICAL`, `TDI_INCREMENTAL_1` and `TDI_INCREMENTAL_2`.

`tpc_di_rps` is absent when the audit fails or the run is not valid. An incremental update over 3,600 seconds or a late visibility query makes a run not valid.

### What a published result proves

Publishing a result needs a full audit pass, a valid run and the BenchBox owner's approval. BenchBox checks that the bundle agrees with itself and that its source evidence (report hash and row counts) matches a measured reference. References exist for `benchbox-datagen` at scale factors 3, 5, 10 and 100, and for stored DIGen results at 3 and 5. A stored DIGen result at 10 or 100 has no reference and rests on internal consistency.

Neither check proves that the run happened as recorded. The evidence is self-reported in every case.

## Running TPC-DI

### Run the phases together

TPC-DI times the historical load from the end of initialization, so run `generate,load,power` in one command. In SQL mode, BenchBox refuses a power phase whose initialization ran in another invocation. In DataFrame mode, every power run initializes the warehouse again. A run happens once per invocation: `--iterations` above 1, warm-up runs, other phases and `--official` are refused.

### Local test-scale check (SF 0.01)

Start with a deterministic test scale derived from native SF 3 data by a seeded downsample (`0.01`, `0.1`, or `1`). Test-scale runs exercise the full three-batch ETL and 258-test audit locally and are labeled "Subscale" (unofficial):

```bash
# DuckDB (install with: pip install "benchbox[duckdb]")
benchbox run --platform duckdb --benchmark tpcdi --scale 0.01 --phases generate,load,power

# DataFusion (install with: pip install "benchbox[datafusion]")
benchbox run --platform datafusion --benchmark tpcdi --scale 0.01 --phases generate,load,power

# Polars DataFrame mode (install with: pip install "benchbox[polars,duckdb,table-formats]")
benchbox run --platform polars-df --benchmark tpcdi --scale 0.01 --phases generate,load,power
```

### Standard scale run (SF 3+)

```bash
benchbox run --platform duckdb --benchmark tpcdi --scale 3 --phases generate,load,power
```

### Scale Factor Guidelines

| Scale factor | Category | Notes |
| --- | --- | --- |
| `0.01`, `0.1`, `1` | Deterministic sub-scale | Unofficial; compare only within the same sampler version and scale |
| `3`, `5` (default), `10`, `100` | Standard (ranked in Explorer) | Eligible for `TPC_DI_RPS` ranking in the Results Explorer once the 258-test audit passes (`benchbox report rankings` never ranks TPC-DI) |
| Other whole scales >= 3 | Non-standard | Published as non-standard without a rank. Labeled "Non-standard scale: compared only at the same scale" |

BenchBox refuses other scales between 0 and 3. A result bundle from elsewhere can name a scale that is not a whole number, such as 3.5; it is non-standard too.

### How test scales are made

Test-scale data does not conform to any TPC-DI scale factor. BenchBox derives it from the scale factor 3 files with a seeded, repeatable sample:

1. For each batch, it picks securities in a seeded order until it has enough trades for the scale. Securities with cancelled, commission or fee trades come first.
2. It samples trades from those securities, and keeps every daily market row for the securities that the kept trades and watch pairs use.
3. It samples watch pairs the same way and cash transactions by account. Each has its own limit per batch, in proportion to the scale.
4. It keeps every foreign key valid and the rare cases that the audit checks. If the sample still has too few local tax rates, it adds customers until there are 301, so the full audit can pass.

The staging manifest records the source provider and version, the digest of the scale factor 3 files, the seed, the target scale and the sampler version. It also records the target, sampled and kept counts for trades, cash transactions and watch pairs, and the number of trades that had to be kept. `Generator_audit.csv` states the source generator's parameters at scale factor 3. The sample does not depend on the version of the native library.

A test-scale result has the compliance class `unofficial_subscale`. It ranks only among other subscale results and is never published.

### Python API note

Because TPC-DI is an end-to-end ETL pipeline rather than a standalone query set, `TPCDI.get_query(...)` rejects query lookups (`ValueError`). Use `benchbox run --benchmark tpcdi --phases generate,load,power` from the CLI, or `TPCDI(scale_factor=...).generate_data()` and `get_create_tables_sql()` for data and DDL setup. See the [TPC-DI Benchmark API](../reference/python-api/benchmarks/tpcdi.md).

## Related Documentation

- [TPC-H Benchmark](tpc-h.md) - Decision support queries
- [TPC-DS Benchmark](tpc-ds.md) - Complex analytical queries
- [Architecture Guide](../design/architecture.md) - BenchBox design principles
- [Advanced-level Usage](../advanced/index.md) - Complex benchmark scenarios

## Credits

- **[databricks-tpc-di](https://github.com/shannon-barrow/databricks-tpc-di)** by Shannon Barrow and the databricks-tpc-di contributors (MIT). BenchBox's TPC-DI ETL is based on it: BenchBox adapts its SQL to run the same way on each supported platform and records every departure from it.
- **[djouallah/tpcdi](https://github.com/djouallah/tpcdi)** by Mimoune Djouallah (MIT). This DuckDB implementation was the reference for adapting the ETL SQL to DuckDB, and BenchBox compares its DuckDB results with it.
- **[abroniewski/TPC-DI-MS-SQL-Benchmark](https://github.com/abroniewski/TPC-DI-MS-SQL-Benchmark)**. BenchBox ships the copy of the specification's audit, validation, and visibility SQL shared in this repository, unmodified, and executes it with placeholder removal and recorded dialect adaptations. That SQL is copyright the TPC.

## External Resources

- [TPC-DI Specification](http://www.tpc.org/tpcdi/) - Official TPC-DI documentation
- [TPC-DI Tools](http://www.tpc.org/tpc_documents_current_versions/current_specifications.asp) - Official benchmark tools
- [Data Warehousing ETL Best Practices](http://www.tpc.org/information/white_papers.asp) - Industry guidelines
- [Slowly Changing Dimensions](https://en.wikipedia.org/wiki/Slowly_changing_dimension) - SCD implementation patterns
