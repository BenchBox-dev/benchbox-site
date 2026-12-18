---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: building-benchbox
post_number: 26
requires_release: 0.6.0
type: technical-challenge
tags: benchbox, benchmarking, tpc-di, datagen, duckdb, datafusion, clickhouse, methodology
meta_description: "BenchBox v0.6.0 ships a beta TPC-DI workload with Rust data generation (no Java), full historical and incremental ETL, and a 258-test audit on three engines."
---

# Rebuilding TPC-DI in BenchBox

> A TPC-DI score means something when the engine ingests the raw source files, applies both incremental updates, and passes every audit check.

**TL;DR**: BenchBox v0.6.0 ships a beta TPC-DI data-integration benchmark that runs the historical load, two incremental updates, visibility checks, and a 258-test automated audit on DuckDB, DataFusion, and ClickHouse Local. Built-in Rust data generation (`benchbox-datagen`) removes the Java 8 requirement, deterministic subscales (`0.01`, `0.1`, `1`) let you run the full audit on a laptop in seconds, and cross-engine verification keeps all three platforms producing matching warehouse tables. BenchBox results are derived from TPC-DI and are not audited TPC results.

---

![End-to-end TPC-DI architecture diagram in BenchBox v0.6.0: benchbox-datagen produces CSV, fixed-width FinWire, and CustomerMgmt.xml without Java; DuckDB, DataFusion, and ClickHouse Local run Batch 1 historical load and Batches 2 and 3 incremental updates with visibility checks via benchbox-sqlglot; unmodified appendix SQL runs 258 automated audit checks before reporting PASSED and TPC_DI_RPS; a bottom band details cross-engine SF 0.01 row-parity CI, SF 3 fault-sensitivity checks, and schema 2.14 SQL digest history.](../images/v060_tpcdi_pipeline_hero.png)

Most analytical benchmarks test how fast a database answers `SELECT` queries over tables that are already clean and loaded. Real data platforms spend at least as much effort getting data into the warehouse: parsing CSV, XML, and fixed-width files, enforcing financial business rules, tracking Slowly Changing Dimensions (SCD Type 1 and Type 2) with effective dates, and applying incremental updates without corrupting history.

TPC-DI (Transaction Processing Performance Council - Data Integration) tests that entire integration pipeline end to end. BenchBox's earlier TPC-DI only timed synthetic read queries on pre-built tables, so we withdrew those 33 results and rebuilt the benchmark around the specification's real ETL and audit.

## What TPC-DI is useful for

Teams evaluating embedded or analytical engines for ingestion and transformation pipelines get three things from TPC-DI that query-only benchmarks cannot show:

1. **End-to-end ETL throughput (`TPC_DI_RPS`), not isolated reads.** Every run loads a financial-services warehouse from multi-format raw source feeds (CSV, fixed-width FinWire files, and `CustomerMgmt.xml`), builds dimensional history (`DimCustomer`, `DimAccount`, `DimSecurity`, `DimCompany`), resolves fact-table foreign keys, and applies two incremental update batches while running visibility checks.
2. **Automated correctness verification on every run.** Unlike benchmarks that check only row counts, a BenchBox TPC-DI run reports `PASSED` only when all 258 official audit tests return `OK`, both incremental updates complete within 3,600 seconds, visibility evidence is complete, and the staging manifest is unchanged.
3. **Apples-to-apples ETL comparisons across engines.** You can run the exact same multi-batch workload and audit on DuckDB, DataFusion, and ClickHouse Local and verify that each engine produces the same warehouse tables rather than reporting an unchecked wall-clock number.

Standard scale factors are 3, 5 (default), 10, and 100. Every result carries the required disclosure: *"Derived from TPC-DI. Not an audited TPC result; not comparable to TPC Benchmark Results."*

## What BenchBox built in v0.6.0

### The official workload, verified against the specification

The v0.6.0 beta executes batch 1 (historical load), batches 2 and 3 (incremental updates), visibility queries, and the unmodified appendix audit and validation SQL. The ETL SQL builds on Shannon Barrow's [`databricks-tpc-di`](https://github.com/shannon-barrow/databricks-tpc-di) (MIT) and was adapted and cross-checked table for table against Mimoune Djouallah's DuckDB implementation [`djouallah/tpcdi`](https://github.com/djouallah/tpcdi) (MIT). Where an upstream project and the official specification disagree, BenchBox follows the specification and records the departure (for example, keeping exact `DECIMAL(p,s)` types, reading staging files unmodified per batch, and independently recounting the scale factor 3 invalid customer-tier count to 252 where DIGen's answer key reports 251).

### Native Rust data generation, no Java 8

The official TPC-DI generator (DIGen) requires Java 8 and fails on Java 17, 21, 25, and 27 with missing-class errors. In BenchBox v0.6.0, `benchbox-datagen` (prebuilt Rust wheels for macOS, Linux, and Windows, pinned to `>=0.4.5,<0.5`) generates all TPC-DI staging files directly.

Native staging files are checked against DIGen output at scale factor 10 by stored file digests, and every native result records the generator version as verified source evidence. Installing BenchBox runs TPC-DI out of the box with no JVM setup, and DIGen/Java discovery is no longer needed.

### Fast laptop subscales for development and CI

Scale factor 3 loads about 4.5 million historical rows, which is heavy when iterating on engine settings or running CI checks. BenchBox adds deterministic subscales at `0.01`, `0.1`, and `1`, sampled from native scale factor 3 data by selecting securities in seeded order, sampling trades inside them, and retaining any customers needed for tax-rate coverage so the audit SQL runs unchanged:

| Scale | Historical rows | Incremental 1 | Incremental 2 |
| --- | --- | --- | --- |
| `0.01` | 143,234 | 1,932 | 1,928 |
| `0.1` | 300,543 | 4,631 | 4,623 |
| `1` | 1,628,608 | 9,772 | 9,763 |

All three subscales pass 258 of 258 audit tests on DuckDB, and repeated runs with the same seed produce byte-identical files. In a development check on a loaded 10-core Mac (generate, load, and power phases on DuckDB; exact DuckDB and `benchbox-datagen` versions not logged), scale `0.01` finished in 11.6 seconds cold and 5.3 seconds warm. BenchBox labels every subscale run as an unofficial subscale check rather than a standard-scale result.

![Chart comparing TPC-DI historical load row counts across deterministic subscales (SF 0.01 at 143,234 rows, SF 0.1 at 300,543 rows, SF 1 at 1,628,608 rows) against standard SF 3 (~4.5M rows), paired with a summary panel noting 11.6 s cold and 5.3 s warm SF 0.01 DuckDB development checks using the exact same unmodified 258-test audit.](../images/v060_tpcdi_subscales.png)

## Three admitted engines, one SQL translator

DuckDB, DataFusion, and ClickHouse Local are admitted for TPC-DI in v0.6.0. Each executes both the ETL and the 258-test audit natively.

Admitting an engine requires more than a green audit exit code:

- **Warehouse parity:** The engine's exported tables at scale `0.01` must match DuckDB's row for row.
- **Standard-scale audit:** Scale factor 3 must pass all 258 audit tests within two hours.
- **Fault sensitivity:** Any dialect adjustment to audit SQL must produce the same pass/fail outcome as the original on deliberately broken warehouses.

To keep multi-engine SQL maintainable without per-engine query forks or brittle regular expressions, all TPC-DI SQL flows through `translate_sql_query` in BenchBox's SQLGlot fork (`benchbox-sqlglot`). Dialect gaps become named AST rewrites limited to the target engine. For example, because CedarDB rejects `TO_CHAR` on dates, a named `strftime_to_date_parts` rewrite transforms `strftime(d, '%Y%m%d')` into portable `EXTRACT` and `LPAD` expressions:

```sql
SELECT LPAD(CAST(EXTRACT(YEAR FROM d) AS TEXT), 4, '0')
    || LPAD(CAST(EXTRACT(MONTH FROM d) AS TEXT), 2, '0')
    || LPAD(CAST(EXTRACT(DAY FROM d) AS TEXT), 2, '0') AS k
FROM t
```

## Built-in trust guardrails

Three safeguards protect TPC-DI results as engines and SQL evolve:

- **Cross-engine CI:** Relevant changes run TPC-DI at scale `0.01` on DuckDB, DataFusion (55.0.0), and ClickHouse Local (`chdb` 4.5.0) and compare warehouse exports table for table against DuckDB. Any mismatch fails CI before merge.
- **SQL digest history:** BenchBox records SHA-256 digests of the ETL SQL and executed audit SQL (required in result schema 2.14) against an append-only accepted list per engine, so older valid results remain verifiable when SQL evolves while engine-specific precision fixes stay tracked accurately.
- **Explicit errors instead of silent fallbacks:** If `benchbox-datagen` cannot honor an option, BenchBox stops and names it rather than switching backends silently. Requesting sorted, partitioned, or clustered TPC-DI data prints:

```text
benchbox-datagen does not support data organization for tpcdi (sorting,
partitioning, clustering); remove the organization options to generate plain
tpcdi data.
```

## Run it yourself

Start with a fast laptop subscale check on DuckDB, then step up to a standard scale or compare across engines:

```bash
# Quick local check (full historical load, both incremental updates, 258-test audit)
benchbox run --platform duckdb --benchmark tpcdi --scale 0.01 \
  --phases generate,load,power \
  --platform-option allow_third_party_extensions=true

# Standard scale factor 3 run on DuckDB
benchbox run --platform duckdb --benchmark tpcdi --scale 3 \
  --phases generate,load,power \
  --platform-option allow_third_party_extensions=true

# Run the same subscale on DataFusion or ClickHouse Local
benchbox run --platform datafusion --benchmark tpcdi --scale 0.01 --phases generate,load,power
benchbox run --platform clickhouse:local --benchmark tpcdi --scale 0.01 --phases generate,load,power
```

The `allow_third_party_extensions=true` option lets DuckDB install the community extension that parses `CustomerMgmt.xml`.

## Scope and what comes next

- **Beta status and disclaimer:** TPC-DI ships as beta in v0.6.0. BenchBox results are derived from TPC-DI, are not audited TPC results, and are not comparable to TPC Benchmark Results.
- **Admitted engines today:** DuckDB, DataFusion, and ClickHouse Local.
- **Data organization:** Sorted, partitioned, or clustered TPC-DI output is unavailable until `benchbox-datagen` adds support.
- **Subscale comparisons:** Compare subscales only with runs using the same sampler version and scale factor.

Next up, we are surveying PostgreSQL, CedarDB, Doris, StarRocks, Trino, and LakeSail to catalog dialect gaps (such as missing temporary tables in Trino, CTEs before `INSERT` in LakeSail, and `TRY_CAST` in StarRocks), alongside planned DataFrame modes for Polars and pandas. Each new engine follows the same bar: survey, named SQLGlot rewrites, and cross-engine warehouse parity.

Try TPC-DI on DuckDB, DataFusion, or ClickHouse Local, and [open an issue](https://github.com/BenchBox-dev/BenchBox/issues) if another engine or data-organization feature should move up the queue.

## Upstream sources and acknowledgements

BenchBox's TPC-DI implementation stands on open community work and the official specification:

- **TPC-DI Specification and Tools (TPC):** The official [TPC-DI specification](https://www.tpc.org/tpcdi/) defines the workload, schema, incremental rules, and audit; `benchbox-datagen` verifies its staging files against official DIGen output by file digest.
- **[`databricks-tpc-di`](https://github.com/shannon-barrow/databricks-tpc-di)** by Shannon Barrow and contributors (MIT): Foundation for BenchBox's TPC-DI ETL SQL, adapted to run uniformly across platforms with every specification-driven departure documented.
- **[`djouallah/tpcdi`](https://github.com/djouallah/tpcdi)** by Mimoune Djouallah (MIT): Reference DuckDB TPC-DI implementation used when adapting the ETL SQL to DuckDB and for table-by-table warehouse parity checks.
- **[`abroniewski/TPC-DI-MS-SQL-Benchmark`](https://github.com/abroniewski/TPC-DI-MS-SQL-Benchmark)**: Source of the unmodified copy of the TPC-DI specification's audit, validation, and visibility SQL shipped in BenchBox (SQL copyright the TPC).

## Sources

- [TPC-DI benchmark guide](../benchmarks/tpc-di.md)
- [BenchBox Results Explorer](https://benchbox.dev/results/)
