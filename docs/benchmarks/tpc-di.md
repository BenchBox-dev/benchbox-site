---
tags: [intermediate, concept, tpc-di]
---

<!-- Copyright 2026 Joe Harris / BenchBox Project. Licensed under the MIT License. -->

<!-- markdownlint-disable MD028 -->

# TPC-DI Benchmark

> [!IMPORTANT]
> TPC-DI in BenchBox is a beta benchmark with three supported SQL platforms: DuckDB, DataFusion, and ClickHouse Local (`chdb`). Standard runs use scale factor 3, 5 (default), 10, or 100 and report `TPC_DI_RPS` when the 258-test audit passes, with the audit evidence recorded in the result bundle. The Results Explorer ranks qualifying TPC-DI results by `TPC_DI_RPS` at scale factors 3, 5, 10, and 100; the local `benchbox report rankings` command does not rank TPC-DI results. Deterministic sub-scales (`0.01`, `0.1`, and `1`) are supported for local testing and CI and are labeled as unofficial sub-scale runs. Earlier pre-v0.6.0 results were withdrawn because they did not run the TPC-DI ETL workload. Every TPC-DI result carries the label "Derived from TPC-DI. Not an audited TPC result; not comparable to TPC Benchmark Results."

In DataFrame mode, Polars runs the ETL and writes the warehouse to Delta Lake at each commit point. DuckDB then audits the Delta tables using the same SQL audit as a SQL run. The result records `duckdb-export` as the audit engine.

> **CLI name:** `tpcdi` - use `benchbox run --benchmark tpcdi`

## Overview

The TPC-DI (Transaction Processing Performance Council - Data Integration) benchmark evaluates end-to-end data integration and ETL (Extract, Transform, Load) pipelines rather than read-only analytical queries. It simulates a financial services data warehouse that ingests CSV, fixed-width FinWire, and XML feeds across three phases:

1. **Batch 1 (Historical Load):** Populates dimension, fact, financial, and reference tables from the full historical staging tree.
2. **Batches 2 and 3 (Incremental Updates):** Applies two incremental update batches with Slowly Changing Dimension (SCD) Type 1 and Type 2 history tracking and concurrent visibility queries.
3. **Automated Audit:** Executes the 258 specification audit checks against the loaded warehouse and verifies that each incremental update completes within the 3,600-second specification limit and leaves the staging manifest unchanged.

BenchBox's TPC-DI ETL is based on Shannon Barrow's [databricks-tpc-di](https://github.com/shannon-barrow/databricks-tpc-di) (MIT). See [Credits](#credits) for the other projects this implementation draws on.

## Supported Platforms and Qualification

BenchBox qualifies a SQL engine for TPC-DI through four gates:

- **Cross-engine warehouse equality at SF 0.01:** Full TPC-DI exports match DuckDB row for row and value for value across all 20 warehouse tables in CI.
- **Fault sensitivity at SF 0.01:** Declared dialect adaptations to the audit SQL are checked against broken-warehouse fixtures.
- **SF 3 qualification:** A full SF 3 run passes all 258 audit checks within two hours, matches DuckDB's SF 3 export across all 20 tables, and records visibility evidence.
- **Audit-modification agreement:** Original versus adapted audit SQL is verified for identical outcomes at SF 3 and SF 5 on DuckDB.

Supported SQL platforms in v0.6.0:

| Platform | Install extra | XML ingestion |
| --- | --- | --- |
| **DuckDB** | `benchbox[duckdb]` | `webbed` community extension (requires `--platform-option allow_third_party_extensions=true`) |
| **DataFusion** | `benchbox[datafusion]` | BenchBox built-in XML reader |
| **ClickHouse Local (`chdb`)** | `benchbox[clickhouse-local]` | BenchBox built-in XML reader |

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

The legacy Python generator has been removed: `--datagen-backend legacy` is refused for TPC-DI. TPC-DI staging data cannot be sorted, partitioned, or clustered; requesting data organization options fails explicitly instead of silently falling back.

## Metric and Audit Gate

BenchBox reports the specification throughput metric `TPC_DI_RPS` only when all 258 audit checks pass, both incremental updates finish within 3,600 seconds, visibility checks complete, and the staging manifest is intact.

`TPC_DI_RPS` is the geometric mean combining historical load throughput with the lower of the two incremental update throughputs, applying a minimum 1,800-second denominator floor to each incremental update per the TPC-DI specification.

Result bundles record SHA-256 digests of the canonical ETL SQL, the original and executed audit SQL, and the staging manifest alongside the audit counts.

## Running TPC-DI

### Run the phases together

TPC-DI times the historical load from the end of initialization, so BenchBox refuses a power phase whose initialization ran in another invocation. Run `generate,load,power` in one command. A run happens once per invocation: `--iterations` above 1, warm-up runs, other phases and `--official` are refused.

### Local test-scale check (SF 0.01)

Start with a deterministic test scale derived from native SF 3 data by a seeded downsample (`0.01`, `0.1`, or `1`). Test-scale runs exercise the full three-batch ETL and 258-test audit locally and are labeled "Subscale" (unofficial):

```bash
# DuckDB (install with: pip install "benchbox[duckdb]")
benchbox run --platform duckdb --benchmark tpcdi --scale 0.01 --phases generate,load,power \
  --platform-option allow_third_party_extensions=true

# DataFusion (install with: pip install "benchbox[datafusion]")
benchbox run --platform datafusion --benchmark tpcdi --scale 0.01 --phases generate,load,power

# ClickHouse Local (install with: pip install "benchbox[clickhouse-local]")
benchbox run --platform clickhouse-local --benchmark tpcdi --scale 0.01 --phases generate,load,power
```

### Standard scale run (SF 3+)

```bash
benchbox run --platform duckdb --benchmark tpcdi --scale 3 --phases generate,load,power \
  --platform-option allow_third_party_extensions=true
```

### Scale Factor Guidelines

| Scale factor | Category | Notes |
| --- | --- | --- |
| `0.01`, `0.1`, `1` | Deterministic sub-scale | Unofficial; compare only within the same sampler version and scale |
| `3`, `5` (default), `10`, `100` | Standard (ranked in Explorer) | Eligible for `TPC_DI_RPS` ranking in the Results Explorer once the 258-test audit passes (`benchbox report rankings` never ranks TPC-DI) |
| Other whole scales >= 3 | Non-standard | Published as non-standard without a rank |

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
