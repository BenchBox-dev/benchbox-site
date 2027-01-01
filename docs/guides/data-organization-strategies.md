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

- Use `--file-layout parts=N` on its own to split native delimited files or
  Parquet on one machine. It does not start workers or change the row order.
  [Assigning parts to workers](../reference/cli/datagen.md#generate-selected-parts)
  is a different workflow and requires verification before loading.
- A table can be written directly as Delta Lake or Iceberg without a sort key.
  Keep `deltalake` or `pyiceberg[sql-sqlite]` installed for workloads that need conversion.
  In BenchBox 0.6.1 the `table-formats` extra does not include `sql-sqlite`, so run
  `uv add "pyiceberg[sql-sqlite]"`.
  Use the [dataset manifest](../usage/organized-data-generation.md#reuse-and-repair)
  to locate the active files and check their contents.
