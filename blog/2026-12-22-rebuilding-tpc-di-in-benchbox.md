---
blogpost: true
date: December 22, 2026
author: Joe Harris
series: improving-our-benchmarks
post_number: 3
requires_release: 0.6.0
type: technical-challenge
tags: benchbox, benchmarking, tpc-di, datagen, duckdb, datafusion, clickhouse, methodology
meta_description: "BenchBox v0.6.0 ships a beta TPC-DI workload with Rust data generation (no Java), full historical and incremental ETL, and a 258-test audit on three engines."
---

# Rebuilding TPC-DI in BenchBox

> A TPC-DI score means something when the engine ingests the raw source files, applies both incremental updates, and passes every audit check.

**TL;DR**: BenchBox v0.6.0 ships a beta TPC-DI data-integration benchmark that runs the historical load, two incremental updates, visibility checks, and a 258-test automated audit on DuckDB, DataFusion, and ClickHouse Local. Built-in Rust data generation (`benchbox-datagen`) produces the official staging files with no Java 8 dependency, deterministic subscales (`0.01`, `0.1`, `1`) support fast local iteration, and cross-engine verification keeps all three platforms producing matching warehouse tables. BenchBox results are derived from TPC-DI and are not audited TPC results.

---

![End-to-end TPC-DI pipeline in BenchBox v0.6.0: benchbox-datagen generates source files without Java, DuckDB, DataFusion, and ClickHouse Local run historical and incremental ETL through benchbox-sqlglot, and the 258-test audit gates PASSED and TPC_DI_RPS.](./images/v060_tpcdi_pipeline_hero.png)

Most analytical benchmarks test how fast a database answers `SELECT` queries over tables that are already clean and loaded. Real data platforms spend at least as much effort on extract-transform-load (ETL) pipelines: parsing CSV, XML, and fixed-width files, enforcing financial business rules, tracking Slowly Changing Dimensions (SCD Type 1 and Type 2) with effective dates, and applying incremental updates without corrupting history.

TPC-DI (Transaction Processing Performance Council - Data Integration) tests that entire integration pipeline end to end. BenchBox's earlier TPC-DI only timed synthetic read queries on pre-built tables, so we withdrew those 33 results and rebuilt the benchmark around the specification's real ETL and audit.

## What TPC-DI is useful for

Teams evaluating embedded or analytical engines for ingestion and transformation pipelines get three things from TPC-DI that query-only benchmarks cannot show:

1. **End-to-end ETL throughput (`TPC_DI_RPS`), not isolated reads.** Every run loads a 20-table financial-services warehouse from multi-format raw source feeds (CSV, fixed-width FinWire files, and `CustomerMgmt.xml`), builds dimensional history (`DimCustomer`, `DimAccount`, `DimSecurity`, `DimCompany`, `DimBroker`, and `DimTrade`), resolves fact and financial foreign keys (`FactCashBalances`, `FactHoldings`, `FactMarketHistory`, `FactWatches`, and `Financial`), and applies two incremental update batches while running visibility checks. `TPC_DI_RPS` is not raw rows divided by total elapsed time: it is the integer geometric mean combining historical load throughput with the slower of the two incremental throughputs, using a minimum 1,800-second denominator for each incremental update as defined by the specification.
2. **Automated correctness verification on every run.** Unlike benchmarks that check only row counts, a BenchBox TPC-DI run reports `PASSED` only when all 258 official audit tests return `OK`, both incremental updates complete within 3,600 seconds, visibility evidence is complete, and the staging manifest is unchanged.
3. **Apples-to-apples ETL comparisons across engines.** You can run the exact same multi-batch workload and audit on DuckDB, DataFusion, and ClickHouse Local and verify that each engine produces the same warehouse tables rather than reporting an unchecked wall-clock number.

Standard scale factors are 3, 5 (default), 10, and 100. Every result carries the required disclosure: *"Derived from TPC-DI. Not an audited TPC result; not comparable to TPC Benchmark Results."*

## What BenchBox built in v0.6.0

### The official workload, verified against the specification

The v0.6.0 beta executes batch 1 (historical load), batches 2 and 3 (incremental updates), visibility queries, and the 258-test audit. The ETL SQL builds on Shannon Barrow's [`databricks-tpc-di`](https://github.com/shannon-barrow/databricks-tpc-di) (MIT) and was adapted and cross-checked table for table against Mimoune Djouallah's DuckDB implementation [`djouallah/tpcdi`](https://github.com/djouallah/tpcdi) (MIT). Where an upstream project and the official specification disagree, BenchBox follows the specification and records the departure (for example, keeping exact `DECIMAL(p,s)` types, reading staging files unmodified per batch, and independently recounting the scale factor 3 invalid customer-tier count to 252 where DIGen's answer key reports 251).

BenchBox ships the specification's appendix audit, validation, and visibility SQL unmodified with recorded SHA-256 checksums. At execution time, BenchBox resolves query placeholders and applies only approved, recorded engine adaptations (such as boolean-flag syntax on DataFusion) that are verified not to weaken fault detection.

### Native Rust data generation, no Java 8

The official TPC-DI generator, DIGen, requires Java 8 and a separate TPC tools download. In BenchBox v0.6.0, `benchbox-datagen` (prebuilt Rust wheels for macOS, Linux, and Windows, pinned to `>=0.4.5,<0.5`) reproduces DIGen 1.1.0's staging files directly with no JVM setup.

`benchbox-datagen` checks its staging files against DIGen 1.1.0 reference digests at scale factors 3, 5, 10, and 100 (BenchBox core's integration suite stores SF 3 and SF 5 digests and checks SF 10 against a host reference), and every native result records the generator version as verified source evidence.

### Fast laptop subscales for development and CI

Scale factor 3 loads about 4.5 million historical rows, which is heavy when iterating on engine settings or running CI checks. BenchBox adds deterministic subscales at `0.01`, `0.1`, and `1`, downsampled in Python from native scale factor 3 data by sampling customers and securities in seeded order, keeping their trades and related records, and adding any tax-rate or rare-case rows the audit checks expect:

| Scale | Historical rows | Incremental 1 | Incremental 2 |
| --- | ---: | ---: | ---: |
| `0.01` | 143,234 | 1,932 | 1,928 |
| `0.1` | 300,543 | 4,631 | 4,623 |
| `1` | 1,628,608 | 9,772 | 9,763 |

Repeated runs with the same seed produce byte-identical staging files and run the full 258-test audit. Subscales are built for fast local iteration and CI checks without materializing a full SF 3 warehouse (BenchBox labels every subscale run as an unofficial subscale check rather than a standard-scale measurement).

![Chart comparing TPC-DI historical load row counts across deterministic subscales (SF 0.01 at 143,234 rows, SF 0.1 at 300,543 rows, SF 1 at 1,628,608 rows) against standard SF 3 (~4.5M rows), running the same 258-test audit.](./images/v060_tpcdi_subscales.png)

## Three admitted engines, one SQL translator

DuckDB, DataFusion, and ClickHouse Local are admitted for TPC-DI in v0.6.0. Each executes both the ETL and the 258-test audit natively.

Admitting an engine requires three checks:

- **Warehouse parity at SF 0.01:** Exported warehouse tables must match DuckDB row for row.
- **Fault sensitivity at SF 0.01:** Any approved dialect adaptation to audit SQL must produce the same pass/fail outcome as the original on deliberately broken warehouses.
- **Standard-scale qualification:** SF 3 must pass all 258 audit tests within two hours with verified warehouse equality against DuckDB and visibility evidence; declared audit-SQL adaptations are additionally verified for identical pass/fail outcomes at SF 3 and SF 5 on DuckDB.

To keep multi-engine SQL maintainable without per-engine query forks or brittle regular expressions, all TPC-DI SQL flows through `translate_sql_query` in BenchBox's SQLGlot fork (`benchbox-sqlglot` 30.40.0.9) using named AST rewrites. For example, DuckDB divides `DECIMAL` values in floating-point `DOUBLE`, which can drift financial ratios (`Yield`, `PERatio`) away from the specification's `DECIMAL(p,s)` rounding rules. BenchBox applies the named `exact_decimal_quotients` rewrite across all three admitted engines (plus `update_to_rebuild` for DataFusion and ClickHouse Local, where shadow-table rebuilds replace in-place `UPDATE` statements) so every engine computes identical financial values from one shared SQL source.

## Built-in trust guardrails

Three safeguards protect TPC-DI results as engines and SQL evolve:

- **Cross-engine CI:** Relevant changes run TPC-DI at scale `0.01` on DuckDB, DataFusion (55.0.0), and ClickHouse Local (`chdb` 4.5.0) and compare warehouse exports table for table against DuckDB. Any mismatch fails CI before merge.
- **Executed-audit digest history:** BenchBox records SHA-256 digests of the ETL SQL and executed audit SQL (required in result schema 2.14) against an append-only accepted list per engine, so older valid results remain verifiable when SQL evolves while engine-specific precision fixes stay tracked accurately.
- **Explicit errors instead of silent fallbacks:** If `benchbox-datagen` cannot honor an option, BenchBox stops and names it rather than switching backends silently. In v0.6.0, TPC-DI data cannot be sorted, partitioned, or clustered. Version 0.6.1 will add sorting and clustering for the source files, but not partitioning. In v0.6.0, requesting any of these options prints:

```text
benchbox-datagen does not support data organization for tpcdi (sorting,
partitioning, clustering); remove the organization options to generate plain
tpcdi data.
```

## Run it yourself

Install the extra for the engine you want to test (`benchbox[duckdb]`, `benchbox[datafusion]`, or `benchbox[clickhouse-local]`), start with a fast subscale check, then step up to standard SF 3:

```bash
# Quick local check on DuckDB (historical load, both incremental updates, 258-test audit)
pip install "benchbox[duckdb]==0.6.0"
benchbox run --platform duckdb --benchmark tpcdi --scale 0.01 \
  --phases generate,load,power \
  --platform-option allow_third_party_extensions=true

# Standard scale factor 3 run on DuckDB
benchbox run --platform duckdb --benchmark tpcdi --scale 3 \
  --phases generate,load,power \
  --platform-option allow_third_party_extensions=true

# Run the same subscale on DataFusion or ClickHouse Local
benchbox run --platform datafusion --benchmark tpcdi --scale 0.01 --phases generate,load,power
benchbox run --platform clickhouse-local --benchmark tpcdi --scale 0.01 --phases generate,load,power
```

DuckDB uses `--platform-option allow_third_party_extensions=true` to load the community `webbed` extension for parsing `CustomerMgmt.xml`; DataFusion and ClickHouse Local use BenchBox's built-in XML reader and need no extension option.

## Scope and what comes next

- **Beta status and disclaimer:** TPC-DI ships as beta in v0.6.0. BenchBox results are derived from TPC-DI, are not audited TPC results, and are not comparable to TPC Benchmark Results.
- **Admitted engines today:** DuckDB, DataFusion, and ClickHouse Local.
- **Data organization:** Sorted, partitioned, or clustered TPC-DI output is unavailable until `benchbox-datagen` adds support.
- **Subscale comparisons:** Compare subscales only with runs using the same sampler version and scale factor.

Next up, we are working through additional SQL warehouses (PostgreSQL, CedarDB, Doris, StarRocks, Trino, and LakeSail) and DataFrame modes (Polars and pandas), admitting each engine only after it clears the same warehouse-parity, fault-sensitivity, and standard-scale audit bar.

Try TPC-DI on DuckDB, DataFusion, or ClickHouse Local, and [open an issue](https://github.com/BenchBox-dev/BenchBox/issues) if another engine or data-organization feature should move up the queue.

## Upstream sources and acknowledgements

BenchBox's TPC-DI implementation stands on open community work and the official specification:

- **TPC-DI Specification and Tools (TPC):** The official [TPC-DI specification](https://www.tpc.org/tpcdi/) defines the workload, schema, incremental rules, and audit; `benchbox-datagen` verifies its staging files against official DIGen 1.1.0 output by file digest.
- **[`databricks-tpc-di`](https://github.com/shannon-barrow/databricks-tpc-di)** by Shannon Barrow and contributors (MIT): Foundation for BenchBox's TPC-DI ETL SQL, adapted to run uniformly across platforms with every specification-driven departure documented.
- **[`djouallah/tpcdi`](https://github.com/djouallah/tpcdi)** by Mimoune Djouallah (MIT): Reference DuckDB TPC-DI implementation used when adapting the ETL SQL to DuckDB and for table-by-table warehouse parity checks.
- **[`abroniewski/TPC-DI-MS-SQL-Benchmark`](https://github.com/abroniewski/TPC-DI-MS-SQL-Benchmark)**: Source of the unmodified copy of the TPC-DI specification's audit, validation, and visibility SQL shipped in BenchBox (that SQL is copyright the TPC, not MIT-licensed).

## Sources

- [TPC-DI benchmark guide](../benchmarks/tpc-di.md)
- [BenchBox v0.6.0 CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.0/CHANGELOG.md)
- [BenchBox Results Explorer](https://benchbox.dev/results/)
