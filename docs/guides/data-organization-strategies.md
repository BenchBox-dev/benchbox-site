# Data Organization Strategies

This guide explains how to generate pre-organized benchmark datasets in BenchBox for
zone-map pruning, data-skipping, and clustering experiments.

## Overview

BenchBox can write organized outputs in the formats below. The
[Organized data generation](../usage/organized-data-generation.md) guide covers
all layouts, supported benchmarks and platforms.

- `parquet-sorted`
- `delta-sorted`
- `iceberg-sorted`

Organization is controlled by tuning config (sort/partition/cluster columns),
`--file-layout`, or built-in sort defaults for `tpch` and `tpcds`.

## Quick Start

Run TPC-H with a sorted Parquet output:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --presort parquet-sorted --non-interactive
```

Run TPC-H with Delta output:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --presort delta-sorted --non-interactive
```

Run TPC-H with Iceberg output:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --presort iceberg-sorted --non-interactive
```

## How Organization Is Applied

The native generator sorts or clusters rows while it writes them.

If no tuning file provides explicit columns, default sorted keys are used:

- `tpch`: `lineitem.l_shipdate`
- `tpcds`: `store_sales.ss_sold_date_sk`

TPC-DI works differently. Its warehouse tables cannot be organized, but you can
sort, cluster or split its input files for evaluation. See
[TPC-DI input files](../usage/organized-data-generation.md#tpc-di-input-files).

## Tuning Config Mapping

Unified tuning fields map to data organization as follows:

- `table_tunings.<table>.sorting` -> sort columns and order
- `table_tunings.<table>.partitioning` -> partition-aware sort prefix
- `table_tunings.<table>.clustering` -> cluster-by columns

## Notes

- Organized Delta and Iceberg tables are written by the native generator. Tables
  that you do not organize are still converted and need `deltalake` or
  `pyiceberg`.
