---
tags: [intermediate, reference]
---

<!-- Copyright 2026 Joe Harris / BenchBox Project. Licensed under the MIT License. -->

# How BenchBox Handles Money

BenchBox stores, adds, subtracts and multiplies money as exact decimals. To calculate an average or a ratio, it adds
exact amounts first and divides once at the end. Some queries do not follow this rule. They are
[listed below](#queries-that-use-floating-point).

## Comparing with earlier results

DataFrame, QuestDB, NYC Taxi and Data Vault results from versions before 0.6.1 may differ, because those versions used
floating point for some amounts. Do not compare them with results from 0.6.1 or later.

- DataFusion SQL results from before 0.5.0 also used floating point, because those versions converted decimal columns
  when they loaded text files. The Results Explorer labels them as floating-point money.
- Write Primitives and Transaction Primitives results from before 0.6.1 are labelled unverified, because some of their
  bulk-load files held order totals in floating point.
- BenchBox regenerates NYC Taxi and Data Vault datasets, and rebuilds each cached DataFrame dataset once.
- QuestDB stores money as `DECIMAL`. An earlier load that stored it as `DOUBLE` is not reused. Add `--force datagen` once
  to replace it.
- pandas and Dask runs are slower. In one test at TPC-H scale factor 0.1, pandas went from 0.7 to 4.3 seconds and Dask
  from 2.0 to 10.3 seconds. Most of the extra time goes to queries that add decimals over many small groups.

## What has been tested

A result covers only the cases listed. A platform that shares code with a tested one is still listed as not tested.

| Platform | Mode | Tested |
|---|---|---|
| DuckDB | SQL | The reference for the other comparisons |
| DataFusion | SQL | TPC-DI, TPC-H amounts and arithmetic with amounts |
| ClickHouse (local and server) | SQL | TPC-DI, and the TPC-DS Q4 and Q66 totals |
| CedarDB | SQL | TPC-DI, the TPC-DS Q4 and Q66 totals, and TPC-H Parquet totals |
| GizmoSQL | SQL | TPC-DI, and TPC-H and TPC-DS Parquet totals |
| Trino | SQL | TPC-DI, and Delta Lake and Iceberg loads |
| QuestDB | SQL | Sums and products on small tables, and TPC-H Parquet totals |
| DuckLake, PostgreSQL, Hardcharger, StarRocks, Databend, Doris, PySpark | SQL | TPC-DI only |
| Polars, pandas, DataFusion | DataFrame | TPC-DI, TPC-H and TPC-DS |
| Dask | DataFrame | TPC-DI, TPC-H and TPC-DS, except TPC-DS Q75, which exceeded the time limit |
| PySpark | DataFrame | TPC-DI, loading, and TPC-H Q8, Q11 and Q15 |
| LakeSail | DataFrame | TPC-DI only |
| Presto, SingleStore, TimescaleDB, ParadeDB | SQL | Loaded totals for some formats, but no query arithmetic |

The TPC-DI tests ran at scale factor 3 and compared every exported warehouse table with DuckDB. The DataFrame query
tests ran at scale factor 0.01.

**Refused:** SQLite in SQL mode and cuDF in DataFrame mode stop before generating data for a benchmark with `DECIMAL`
columns. See the [SQLite](sqlite.md) and [cuDF](cudf.md) pages.

**Not tested:** every other platform. This includes all cloud platforms, and Databricks and Snowpark DataFrames.

## Queries that use floating point

BenchBox keeps each query's published formula, so some still use floating point. The stored amounts are exact in every
case.

| Benchmark | Queries | What is floating point |
|---|---|---|
| TPC-DS, TPC-DS OBT | Q4, Q66 | DuckDB, DataFusion SQL and QuestDB divide each row before adding. ClickHouse and CedarDB add exact amounts. DataFrame engines vary. |
| TPC-DS, TPC-DS OBT | Q23 | On most engines, exact totals are compared with a floating-point threshold |
| TPC-DS, TPC-DS OBT | Q1, Q6, Q24, Q30, Q32, Q44, Q65, Q81, Q92 | An amount is compared with a multiple of an average |
| TPC-H, TPC-H Skew, Data Vault | Q22 | An amount is compared with an average |
| TPC-DS, TPC-DS OBT | Q14 | An amount is compared with an average |
| TPC-DS, TPC-DS OBT | Q47, Q53, Q57, Q63, Q89 | An average is subtracted from an exact total. QuestDB keeps the average decimal. |
| TPC-DS, TPC-DS OBT | Q58 | Totals are divided by their average |
| TPC-Havoc | `11_v1`, `11_v2`, `22_v1` to `22_v10` | An amount is compared with an average or a multiple of one |
| NYC Taxi | `passenger-count-analysis`, `cross-fare-comparison`, `tip-analysis`, `revenue-by-payment-type`, `hvfhv-base-dispatch-patterns`, `hvfhv-driver-pay-analysis` | A ratio is averaged over trips |
| Read Primitives | `decimal_arithmetic` | DataFusion SQL and platforms that run the query in DuckDB, including pg_duckdb and pg_mooncake, return the unit price in floating point. pg_duckdb with `execution_engine=postgres` returns a decimal. ClickHouse returns a decimal and drops anything below one cent. DataFrame engines keep 23 decimal places. |
| Read Primitives | `statistical_variance_stddev`, `statistical_correlation`, `timeseries_trend_analysis`, `statistical_percentiles` | Statistics of exact amounts |
| H2ODB | Q9 | A statistic of exact amounts |
| Transaction Primitives | `transaction_nested_subquery_updates` | An average is multiplied by 1.5 and stored |
| Write Primitives | Approximate price sketches | The results are estimates |

When an amount is compared with an average or a multiple of one, an amount exactly equal to the threshold can fall on
the wrong side. BenchBox tested the comparisons in TPC-H Q22 and TPC-DS Q1, Q6, Q30, Q32, Q65, Q81 and Q92 on generated
data at scale factor 1, without the queries' other filters. It found no wrong row, but ties remain possible.

### QuestDB ratios

QuestDB adds exact amounts and then calculates some final ratios in floating point: TPC-H Q8 and all TPC-Havoc Q8
variants, and TPC-DS Q2, Q11, Q12, Q20, Q31, Q36, Q47, Q53, Q57, Q58, Q59, Q63, Q74, Q89 and Q98.

### ClickHouse fractional multipliers

ClickHouse reads a fractional literal as floating point, so an amount multiplied by one is not exact. This affects:

- Q11 and Q14 in TPC-H, TPC-H Skew and Data Vault
- TPC-Havoc `11_v1` to `11_v3`, `11_v5` to `11_v10`, `14_v1` to `14_v7`, `14_v9` and `14_v10`
- TPC-DS and TPC-DS OBT Q58
- Read Primitives `list_transform`

The four Write Primitives price updates store the same cents as DuckDB.
