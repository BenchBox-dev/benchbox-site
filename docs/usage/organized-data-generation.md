---
tags: [intermediate, guide, data-generation]
---

# Organized data generation

BenchBox normally writes each table in the order the generator produces it. Organized output changes how rows are ordered or how they are split into files. You ask for it with options. Without them you get plain output.

This page covers the `benchbox` command. For the `write_tables` function of the standalone library, see [Sorting, clustering and partitioning](../datagen/data-layout.md). For plain generation and reuse, see [Data Generation](data-generation.md).

## When organized output helps

Many engines keep the minimum and maximum value of each column for parts of a file. A query with a filter can skip the parts that cannot match. This works only when similar values sit close together.

| Layout | What it does | Use it when |
| --- | --- | --- |
| Sort | Orders rows by one or more columns | Queries filter on one leading column, such as a date |
| Z-order or Hilbert | Orders rows so that several columns stay close together | Queries filter on different columns |
| Hive partitioning | Writes one folder for each value of a column | A column has few values and queries filter on it |
| Several files | Splits a table into more than one file | You want to test reading many files |

Organized output changes the physical layout that you measure. Do not compare a run on organized data with a run on plain data as if only the platform differed.

## Before you start

- Organized output needs the native data generator, which is the default.
- Use `benchbox run`. The `benchbox datagen` command has no sorting or layout options.
- `--phases generate` creates data without running queries. Remove it, or name more phases, to load and query the data.
- `--output` is the root folder. The examples write their tables under `<output>/tpch_sf001/`.

## Sort

`--presort` sorts the default column of the benchmark: `lineitem.l_shipdate` for TPC-H and `store_sales.ss_sold_date_sk` for TPC-DS. Name the same format in `--presort` and `--table-format`.

```bash
# Parquet
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --phases generate \
  --table-format parquet --presort parquet-sorted --output ./data/sorted-parquet --non-interactive

# Delta Lake
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --phases generate \
  --table-format delta --presort delta-sorted --output ./data/sorted-delta --non-interactive

# Iceberg
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --phases generate \
  --table-format iceberg --presort iceberg-sorted --output ./data/sorted-iceberg --non-interactive
```

Organized Delta Lake and Iceberg tables are written under `organized/<format>/<random folder>/<table>`, so take the path from the dataset manifest, `_datagen_manifest.json`, instead of building it yourself.

Only the tables that you organize are written by the organized path. Other tables are written as usual. For Delta Lake and Iceberg, BenchBox still converts those other tables from delimited files, so keep the `deltalake` or `pyiceberg` package installed.

To choose other columns or a descending order, list them under `sorting` for each table in a tuning file and pass it with `--tuning`.

## Z-order and Hilbert

Z-order and Hilbert clustering have no command option of their own. You list the columns under `clustering` in a tuning file. Save this as `cluster.yaml`:

```yaml
primary_keys:
  enabled: false
foreign_keys:
  enabled: false
table_tunings:
  lineitem:
    table_name: lineitem
    clustering:
    - name: l_shipdate
      type: DATE
      order: 1
    - name: l_partkey
      type: INTEGER
      order: 2
```

The platform must support clustering tuning. DuckDB does not, and BenchBox rejects the file for it. These examples use ClickHouse, and its dependencies must be installed. Only the generate phase is shown. The key sections are turned off because BenchBox rejects foreign keys for ClickHouse.

Z-order is the default method:

```bash
# Parquet
benchbox run --platform clickhouse --benchmark tpch --scale 0.01 --phases generate \
  --table-format parquet --tuning cluster.yaml --output ./data/zorder-parquet --non-interactive

# Delta Lake
benchbox run --platform clickhouse --benchmark tpch --scale 0.01 --phases generate \
  --table-format delta --tuning cluster.yaml --output ./data/zorder-delta --non-interactive

# Iceberg
benchbox run --platform clickhouse --benchmark tpch --scale 0.01 --phases generate \
  --table-format iceberg --tuning cluster.yaml --output ./data/zorder-iceberg --non-interactive
```

For Hilbert, add two options. A method without a mode is refused.

```bash
# Parquet
benchbox run --platform clickhouse --benchmark tpch --scale 0.01 --phases generate \
  --table-format parquet --tuning cluster.yaml \
  --sorted-ingestion-mode auto --sorted-ingestion-method hilbert \
  --output ./data/hilbert-parquet --non-interactive

# Delta Lake
benchbox run --platform clickhouse --benchmark tpch --scale 0.01 --phases generate \
  --table-format delta --tuning cluster.yaml \
  --sorted-ingestion-mode auto --sorted-ingestion-method hilbert \
  --output ./data/hilbert-delta --non-interactive

# Iceberg
benchbox run --platform clickhouse --benchmark tpch --scale 0.01 --phases generate \
  --table-format iceberg --tuning cluster.yaml \
  --sorted-ingestion-mode auto --sorted-ingestion-method hilbert \
  --output ./data/hilbert-iceberg --non-interactive
```

Clustering columns must be integer, boolean, decimal, date, timestamp or text. Z-order takes 1 to 16 columns. Hilbert takes 2 to 16. One table cannot be both sorted and clustered.

## Hive partitioning

`--file-layout partition=TABLE.COLUMN` writes one folder for each value of the column, such as `lineitem/l_returnflag=A/`. Repeat `partition=` to add a column. Separate settings with commas.

```bash
# Parquet
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --phases generate \
  --table-format parquet --file-layout partition=lineitem.l_returnflag \
  --output ./data/hive-parquet --non-interactive

# Delta Lake
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --phases generate \
  --table-format delta --file-layout partition=lineitem.l_returnflag \
  --output ./data/hive-delta --non-interactive

# Iceberg
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --phases generate \
  --table-format iceberg --file-layout partition=lineitem.l_returnflag \
  --output ./data/hive-iceberg --non-interactive
```

A column with many distinct values creates many folders. BenchBox stops above 1,024 partitions. Set `max-partitions=N` to change the limit.

If a tuning file lists `partitioning` columns and you give no `partition=` setting, BenchBox sorts by those columns and writes no partition folders.

## Several files for one table

`parts=N` splits a table into files that each hold at most the table's rows divided by N. It needs `--presort`, a tuning file that orders the table, or `partition=`. With partitions, the number of files can differ from N.

```bash
# Parquet
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --phases generate \
  --table-format parquet --presort parquet-sorted --file-layout parts=4 \
  --output ./data/parts-parquet --non-interactive

# Delta Lake
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --phases generate \
  --table-format delta --presort delta-sorted --file-layout parts=4 \
  --output ./data/parts-delta --non-interactive

# Iceberg
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --phases generate \
  --table-format iceberg --presort iceberg-sorted --file-layout parts=4 \
  --output ./data/parts-iceberg --non-interactive
```

## What is supported

### Formats

Parquet, Delta Lake and Iceberg can be organized. Delta Lake output cannot hold typed `TIME` columns, which CoffeeShop `order_lines` has. Use Parquet or Iceberg for that benchmark.

### Benchmarks

- TPC-H, TPC-DS, SSB, TPC-H Skew, H2O.ai, AMPLab, ClickBench, CoffeeShop, TSBS DevOps, vector search and the synthetic Join Order benchmark support organized output.
- `--presort` has default columns only for TPC-H and TPC-DS. For the others, use `partition=` or a tuning file.
- Benchmarks built on TPC-H data, such as the primitives benchmarks and TPC-Havoc, organize the TPC-H tables.
- Data Vault layouts apply only to its TPC-H source files, not to the hub, link and satellite tables, so name TPC-H tables.
- Downloaded source data, such as NYC Taxi or larger FlightData scales, is not organized. BenchBox warns that the layout applies only to synthetic data.
- TPC-DS OBT and TPC-DI are refused.

### Platforms

Hive-partitioned Parquet keeps the partition values only in folder names. BenchBox accepts it for `duckdb`, `polars`, `polars-df`, `pandas` and `pandas-df`. Delta Lake and Iceberg partitions are recorded in table metadata, so that limit does not apply to them. The platform must still support the format. See [table format guides](../guides/table-formats/index.md). Managed Spark staging also refuses Hive-partitioned Parquet.

On Polars and pandas, leave out `--table-format parquet`. These platforms refuse the option, and `--file-layout` or `--presort` already writes Parquet.

> [!WARNING]
> Some TPC-H queries fail with decimal type errors on organized Parquet data with `polars-df` (Q15) and `pandas-df` (Q1, Q8 and Q14). Plain output does not show these failures.

### Refused combinations

BenchBox refuses a request that it cannot carry out. It does not silently drop the option.

| You asked for | Message |
| --- | --- |
| `parts=N` with nothing to order or partition | `--file-layout parts=N needs --presort, a tuning file with file ordering, or partition=` |
| `max-partitions=N` without a partition | `max-partitions requires partition=TABLE.COLUMN` |
| A method without a mode | `--sorted-ingestion-method requires --sorted-ingestion-mode auto or force` |
| `--presort parquet-sorted` with another format | `--presort parquet-sorted writes parquet files but --table-format asks for delta; name the same format in both` |
| A layout with Vortex | `Vortex files cannot be sorted, clustered or partitioned during generation; use --table-format parquet, delta or iceberg, or remove the file layout` |
| `--presort` for another benchmark, including TPC-DI | `--presort sorted modes are currently supported for tpcds, tpch benchmarks` |
| A layout or tuning organization for TPC-DI | `benchbox-datagen does not support data organization for tpcdi (sorting, partitioning, clustering); remove the organization options to generate plain tpcdi data.` |
| Hive Parquet on an unsupported platform | `datafusion cannot load Hive-partitioned Parquet; use one of duckdb, pandas, pandas-df, polars, polars-df, or add --presort delta-sorted or iceberg-sorted` |
| Organization with `--datagen-backend legacy` | `Data organization requires the native datagen backend (--datagen-backend native); legacy generators do not support organized output.` |

With `--file-layout`, you can also use `--table-format delta` or `iceberg` to avoid the Parquet platform limit. A misspelled table or column name produces an error that lists the valid names. A text partition column that holds NULLs or empty strings cannot be used for Parquet folders. Choose another column or write Iceberg.

## Reuse and repair

Run the same command with the same `--output` to reuse the data. BenchBox checks the SHA-256 digest of each organized data file.

- If nothing changed, you see `Reusing benchmark data`.
- If a file is missing or damaged, BenchBox reports that the cached data differs and regenerates what is needed. For an organized table split into several files, unchanged files keep their timestamps. Tables that you did not organize can be written again.
- For Delta Lake and Iceberg, a repair creates a new version of the same table. Old data files stay on disk.
- A copied or moved Iceberg dataset is generated again. It does not read files at its old location.
- If you change the organization options, BenchBox regenerates the data.

## Files BenchBox will not replace

BenchBox does not overwrite a data file that its dataset manifest does not list. For example:

```text
Refusing to replace ./data/mine/tpch_sf001/lineitem.parquet: this dataset's manifest does not list it. Move it away or generate into a fresh directory.
```

`--force` does not override this. Move the file away or choose a new `--output` folder. An extra file that does not collide with generated output is left in place, and reuse ignores it.

## Go back to plain output

Remove `--presort`, `--file-layout` and any tuning file that sorts, clusters or partitions. Then run again. The clearest way is to use a new `--output` folder.

You can also reuse the old folder. BenchBox then writes plain data. After Delta Lake or Iceberg output, the `organized/` folder can remain on disk. Delete it yourself if you no longer need it.

## What it does not do

- It does not work with the legacy data generators.
- It does not reorganize data that already exists. It writes new output.
- It does not sort across several machines. Organized output cannot be combined with `--datagen-part`. See [Distributed generation](../datagen/distributed-generation.md) for plain parts.
- It does not create database indexes or change how a platform clusters its own tables.

## Measured limits

**PLACEHOLDER: certified results for organized generation will be added here.**
