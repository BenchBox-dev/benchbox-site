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

- This page needs BenchBox 0.6.1 or later. BenchBox 0.6.0 does not have `--file-layout`.
- The examples need the DuckDB and ClickHouse packages, and Delta Lake and Iceberg output needs `table-formats`: `uv add benchbox --extra duckdb --extra clickhouse --extra table-formats`.
- Sorted, clustered and partitioned Iceberg output also needs `uv add "pyiceberg[sql-sqlite]"`. The `table-formats` extra of BenchBox 0.6.1 does not include it, and the error message does not name it.
- Organized output needs the native data generator, which is the default.
- Use `benchbox run`. The `benchbox datagen` command has no sorting or layout options.
- `--phases generate` creates data without running queries. Remove it, or name more phases, to load and query the data.
- `--output` is the root folder. The examples write their tables under `<output>/tpch_sf001/`.

## Sort

`--presort` sorts the default column of the benchmark: `lineitem.l_shipdate` for TPC-H and `store_sales.ss_sold_date_sk` for TPC-DS. If you also pass `--table-format`, name the same format in both. Leave it out on Polars and pandas.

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

A sort or partition setting applies only to the named tables. Other tables keep their ordinary row order.

Without a layout, BenchBox can write native Delta Lake and Iceberg tables directly. When you sort, cluster or partition only some tables, it writes the other tables as delimited files first and then converts them. The converted tables hold the same rows, but the delimited files stay in the output directory, so allow extra disk space. Parquet output does not have this limit. Some other workloads also need conversion, so keep the `deltalake` or `pyiceberg` package installed.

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

The platform must support clustering tuning. DuckDB does not, and BenchBox rejects the file for it. These examples use ClickHouse. Only the generate phase is shown, which needs the ClickHouse packages but no running server. The key sections are turned off because BenchBox rejects foreign keys for ClickHouse.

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

For a plain split on one machine, use `--file-layout parts=N` without a sort or partition setting. This works with native delimited files and Parquet. For example, generate and load TPC-H in one command:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --phases generate,load \
  --table-format parquet --file-layout parts=2 --output ./data/plain-parts --non-interactive
```

Omit `--table-format parquet` for delimited files. Small tables such as `nation` and `region` stay whole. BenchBox records the files in the dataset manifest and loads them without a separate verification command.

The part count does not start workers. To assign slices yourself or retry one slice, use [Generate selected parts](../reference/cli/datagen.md#generate-selected-parts) instead. That workflow requires `--verify-parts` before loading.

When you also sort, cluster or partition, `parts=N` applies only to the tables you organize. With partitions, the number of files can differ from N.

The files of a sorted table hold consecutive ranges of the sort column. Read in the order of their numbers, they give the whole table in sorted order.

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

New CoffeeShop Iceberg tables store `order_lines.order_time` as a time of day with microsecond precision. Older converted tables can contain strings. Reuse does not change their type. To switch, generate into a fresh directory and check readers that expect strings before retiring the old data. Do not force a rewrite of the old directory.

### Benchmarks

- TPC-H, TPC-DS, SSB, TPC-H Skew, H2O.ai, AMPLab, ClickBench, CoffeeShop, TSBS DevOps, vector search and the synthetic Join Order benchmark support organized output.
- `--presort` has default columns only for TPC-H and TPC-DS. For the others, use `partition=` or a tuning file.
- Benchmarks built on TPC-H data, such as the primitives benchmarks and TPC-Havoc, organize the TPC-H tables.
- Data Vault layouts apply only to its TPC-H source files, not to the hub, link and satellite tables, so name TPC-H tables.
- Downloaded source data, such as NYC Taxi or larger FlightData scales, is not organized. BenchBox warns that the layout applies only to synthetic data.
- TPC-DS OBT can split Parquet files, its default, or delimited files in generation order. For delimited files, add `--benchmark-option output_format=dat` to `benchbox run`. It does not support sorting, clustering or partitioning. See [TPC-DS OBT source files](#tpc-ds-obt-source-files) before requesting several files.
- TPC-DI takes layouts for its input files only. See [TPC-DI input files](#tpc-di-input-files).

### TPC-DS OBT source files

BenchBox 0.6.1 installs `benchbox-datagen` 0.5.1, which can split TPC-DS OBT files while it generates them:

```bash
benchbox run --platform duckdb --benchmark tpcds_obt --scale 0.01 --phases generate,load \
  --table-format parquet --file-layout parts=2 --output ./data/obt-parts --non-interactive
```

BenchBox reads the numbered files listed in the manifest. Do not use `--datagen-part` for this benchmark.

### TPC-DI input files

For TPC-DI, a layout changes the input files, not the warehouse tables. Use it for evaluation.

At supported whole-number scales starting at 3, the generator can split six historical inputs while it writes them. BenchBox prepares the rest of the layout when it loads the data. Incremental batches stay whole.

- `--file-layout` takes `sort=TABLE.COLUMN`, `cluster=TABLE.COLUMN` (two or more columns, Z-order) and `parts=N`. The tables are `Trade`, `TradeHistory`, `CashTransaction`, `HoldingHistory`, `WatchHistory` and `DailyMarket`. `parts=N` also splits `CustomerMgmt.xml` and the FINWIRE records.
- `--table-format parquet` or `--compression zstd` loads those six files as Parquet or Zstandard text.
- DuckDB, DataFusion, ClickHouse Local, Polars and pandas offer these options. Other platforms refuse them.
- To split plain text, use `--file-layout parts=2` without a table format or compression. If you generate and load separately, specify the same layout both times.
- A run with any of these options is a tuned, non-standard result. It has no `TPC_DI_RPS` and is never published or ranked.

### Platforms

Hive-partitioned Parquet keeps the partition values only in folder names. BenchBox accepts it for `duckdb`, `polars`, `polars-df`, `pandas` and `pandas-df`. Delta Lake and Iceberg partitions are recorded in table metadata, so that limit does not apply to them. The platform must still support the format. See [table format guides](../guides/table-formats/index.md). Managed Spark staging also refuses Hive-partitioned Parquet.

DataFrame runs on Polars and pandas accept sorted and partitioned Parquet, including data with decimal columns. On `polars`, `polars-df`, `pandas` and `pandas-df`, leave out `--table-format parquet`: BenchBox 0.6.1 refuses it there. `--presort parquet-sorted` and `--file-layout partition=TABLE.COLUMN` write Parquet without it. DataFrame runs refuse sorted or organized Delta Lake and Iceberg data before generating it. Use `--presort parquet-sorted` or a SQL platform instead.

### Refused combinations

BenchBox refuses a request that it cannot carry out. It does not silently drop the option.

| You asked for | Message |
| --- | --- |
| `max-partitions=N` without a partition | `max-partitions requires partition=TABLE.COLUMN` |
| A method without a mode | `--sorted-ingestion-method requires --sorted-ingestion-mode auto or force` |
| `--presort parquet-sorted` with another format | `--presort parquet-sorted writes parquet files but --table-format asks for delta; name the same format in both` |
| A layout with Vortex | `Vortex files cannot be sorted, clustered or partitioned during generation; use --table-format parquet, delta or iceberg, or remove the file layout` |
| `--presort` for another benchmark | `--presort sorted modes are currently supported for tpcds, tpch benchmarks` |
| `--presort` for TPC-DI | `TPC-DI does not take --presort.` followed by the input layouts that TPC-DI offers |
| `partition=` for TPC-DI | `TPC-DI input layouts do not offer partition=.` followed by the input layouts that TPC-DI offers |
| `sort=` or `cluster=` for another benchmark | `--file-layout sort= and cluster= apply to the tpcdi source files only; other benchmarks sort through --presort or a tuning file` |
| Hive Parquet on an unsupported platform | `datafusion cannot load Hive-partitioned Parquet; use one of duckdb, pandas, pandas-df, polars, polars-df, or add --presort delta-sorted or iceberg-sorted` |
| Organization with `--datagen-backend legacy` | `Data organization requires the native datagen backend (--datagen-backend native); legacy generators do not support organized output.` |

With a `partition=` setting, you can also use `--table-format delta` or `iceberg` to avoid the Parquet platform limit. `parts=N` on its own works only with delimited files and Parquet. A misspelled table or column name produces an error that lists the valid names. A text partition column that holds NULLs or empty strings cannot be used for Parquet folders. Choose another column or write Iceberg.

## Reuse and repair

Run the same command with the same `--output` to reuse the data. BenchBox checks the requested layout, the manifest and the sizes of recorded files. For Delta Lake and Iceberg it also checks the table location and commit metadata. Ordinary reuse does not read every data file to recompute its SHA-256 digest. A same-size edit can go unnoticed. TPC-DI is the exception: it checks the digest of every input file.

To check file contents, point `--verify-digests` at the directory containing `_datagen_manifest.json`:

```bash
benchbox datagen --verify-digests ./data/plain-parts/tpch_sf001
```

This check reads the files without repairing them. A missing digest, missing file or mismatch fails the check. Do not combine it with generation options. For a dataset from independent workers, [verify the parts](../reference/cli/datagen.md#generate-selected-parts) before loading.

When a file is missing or has the wrong size, repeat the generation command. BenchBox can keep matching pieces of an organized table and regenerate the others. A different layout requires new output. If the contents changed or ownership is unclear, use a fresh directory rather than trying to overwrite the old files.

## Files BenchBox will not replace

BenchBox does not overwrite a data file that its dataset manifest does not list. For example:

```text
Refusing to replace data/mine/tpch_sf001/lineitem.parquet: this dataset's manifest does not list it. Move it away or generate into a fresh directory.
```

`--force` does not override this. A listed name alone is not proof that BenchBox wrote the file now at that path. BenchBox also refuses to publish partitions through a symbolic link or into a table folder containing unrelated files. Move your files aside or choose a new `--output` folder. Keep the manifest and any recovery records until generation finishes.

## Go back to plain output

Remove `--presort`, `--file-layout` and any tuning file that sorts, clusters or partitions. For a local file database such as DuckDB, the clearest way is then to run again with a new `--output` folder. If the database was already loaded with the old layout, BenchBox stops and leaves it unchanged. To reload it, add `--platform-option force_recreate=true`, or use `--force datagen` to regenerate the files too. Both replace the benchmark database.

If you reuse the old folder, read the new manifest to find the active files. Old table versions or folders containing unrelated files can remain. Do not delete an entire `organized/` directory on the assumption that every file in it belongs to BenchBox.

## What it does not do

- It does not work with the legacy data generators.
- It does not reorganize data that already exists. It writes new output.
- It does not sort across several machines. Organized output cannot be combined with `--datagen-part`. See [Distributed generation](../datagen/distributed-generation.md) for plain parts.
- It does not create database indexes or change how a platform clusters its own tables.

## Measured limits

All 44 test cases pass. They were measured with `benchbox-datagen` 0.4.10. The times cover data generation only, not loading or queries.

For each benchmark, the test wrote plain Parquet and then the same data with one table sorted or clustered into files of limited size. Delta Lake and Iceberg output were not timed. Each time is the median of three runs. "Peak memory" is the highest memory use of the organized runs. A case passes when the data and file layout are correct and the organized runs stay within the time and memory limits.

Organized time divided by plain time ranges from about 0.5 to 2.6. Version 0.4.11 writes wide plain tables faster, so these ratios differ with that version. Times also depend on the machine.

| Benchmark | Scale | Machine | Plain | Organized | Peak memory | Time limit | Memory limit | Result |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `tpch` | 1 | Linux x86-64 | 5.0 s | 7.6 s | 870 MiB | 10 s | 3.0 GiB | pass |
| `tpch` | 1 | Apple silicon | 2.0 s | 2.5 s | 1.1 GiB | 8.0 s | 3.0 GiB | pass |
| `tpch` | 10 | Linux x86-64 | 28 s | 51 s | 1.2 GiB | 80 s | 4.0 GiB | pass |
| `tpch` | 10 | Apple silicon | 9.9 s | 19 s | 1.6 GiB | 80 s | 4.0 GiB | pass |
| `tpcds` | 1 | Linux x86-64 | 3.8 s | 4.8 s | 830 MiB | 10 s | 2.0 GiB | pass |
| `tpcds` | 1 | Apple silicon | 1.9 s | 2.2 s | 920 MiB | 8.0 s | 2.0 GiB | pass |
| `tpcds` | 10 | Linux x86-64 | 43 s | 60 s | 1.0 GiB | 80 s | 4.0 GiB | pass |
| `tpcds` | 10 | Apple silicon | 13 s | 16 s | 1.2 GiB | 80 s | 4.0 GiB | pass |
| `ssb` | 1 | Linux x86-64 | 1.9 s | 3.6 s | 467 MiB | 12 s | 1.0 GiB | pass |
| `ssb` | 1 | Apple silicon | 0.8 s | 1.3 s | 529 MiB | 12 s | 1.0 GiB | pass |
| `ssb` | 10 | Linux x86-64 | 12 s | 28 s | 689 MiB | 120 s | 2.0 GiB | pass |
| `ssb` | 10 | Apple silicon | 5.8 s | 11 s | 926 MiB | 120 s | 2.0 GiB | pass |
| `tpch_skew` | 1 | Linux x86-64 | 4.2 s | 7.8 s | 812 MiB | 20 s | 3.0 GiB | pass |
| `tpch_skew` | 1 | Apple silicon | 2.3 s | 3.8 s | 1.1 GiB | 20 s | 3.0 GiB | pass |
| `tpch_skew` | 10 | Linux x86-64 | 45 s | 103 s | 1.1 GiB | 200 s | 4.0 GiB | pass |
| `tpch_skew` | 10 | Apple silicon | 13 s | 34 s | 1.3 GiB | 200 s | 4.0 GiB | pass |
| `clickbench` | 1 | Linux x86-64 | 5.9 s | 3.3 s | 635 MiB | 12 s | 1.0 GiB | pass |
| `clickbench` | 1 | Apple silicon | 1.8 s | 1.0 s | 677 MiB | 12 s | 1.0 GiB | pass |
| `clickbench` | 10 | Linux x86-64 | 63 s | 32 s | 874 MiB | 120 s | 2.0 GiB | pass |
| `clickbench` | 10 | Apple silicon | 17 s | 9.0 s | 1.0 GiB | 120 s | 2.0 GiB | pass |
| `coffeeshop` | 1 | Linux x86-64 | 1.7 s | 3.1 s | 476 MiB | 12 s | 1.0 GiB | pass |
| `coffeeshop` | 1 | Apple silicon | 0.6 s | 1.1 s | 508 MiB | 12 s | 1.0 GiB | pass |
| `coffeeshop` | 10 | Linux x86-64 | 8.9 s | 21 s | 782 MiB | 120 s | 2.0 GiB | pass |
| `coffeeshop` | 10 | Apple silicon | 3.7 s | 9.4 s | 865 MiB | 120 s | 2.0 GiB | pass |
| `h2odb` | 1 | Linux x86-64 | 7.9 s | 7.4 s | 497 MiB | 12 s | 1.0 GiB | pass |
| `h2odb` | 1 | Apple silicon | 4.1 s | 2.2 s | 611 MiB | 12 s | 1.0 GiB | pass |
| `h2odb` | 10 | Linux x86-64 | 61 s | 61 s | 802 MiB | 120 s | 2.0 GiB | pass |
| `h2odb` | 10 | Apple silicon | 42 s | 25 s | 969 MiB | 120 s | 2.0 GiB | pass |
| `amplab` | 1 | Linux x86-64 | 3.8 s | 3.7 s | 440 MiB | 20 s | 1.0 GiB | pass |
| `amplab` | 1 | Apple silicon | 2.2 s | 1.8 s | 456 MiB | 20 s | 1.0 GiB | pass |
| `amplab` | 10 | Linux x86-64 | 31 s | 32 s | 579 MiB | 200 s | 2.0 GiB | pass |
| `amplab` | 10 | Apple silicon | 20 s | 15 s | 631 MiB | 200 s | 2.0 GiB | pass |
| `joinorder_synthetic` | 1 | Linux x86-64 | 1.8 s | 2.9 s | 448 MiB | 20 s | 1.0 GiB | pass |
| `joinorder_synthetic` | 1 | Apple silicon | 0.8 s | 1.2 s | 453 MiB | 20 s | 1.0 GiB | pass |
| `joinorder_synthetic` | 10 | Linux x86-64 | 16 s | 29 s | 557 MiB | 200 s | 2.0 GiB | pass |
| `joinorder_synthetic` | 10 | Apple silicon | 6.2 s | 11 s | 596 MiB | 200 s | 2.0 GiB | pass |
| `tsbs_devops` | 1 | Linux x86-64 | 2.9 s | 3.8 s | 541 MiB | 12 s | 1.0 GiB | pass |
| `tsbs_devops` | 1 | Apple silicon | 0.9 s | 1.2 s | 577 MiB | 12 s | 1.0 GiB | pass |
| `tsbs_devops` | 10 | Linux x86-64 | 18 s | 27 s | 576 MiB | 120 s | 2.0 GiB | pass |
| `tsbs_devops` | 10 | Apple silicon | 6.7 s | 12 s | 675 MiB | 120 s | 2.0 GiB | pass |
| `vector_search` | 1 | Linux x86-64 | 3.4 s | 2.1 s | 786 MiB | 16 s | 1.0 GiB | pass |
| `vector_search` | 1 | Apple silicon | 2.3 s | 1.3 s | 719 MiB | 12 s | 1.0 GiB | pass |
| `vector_search` | 10 | Linux x86-64 | 36 s | 42 s | 903 MiB | 160 s | 2.0 GiB | pass |
| `vector_search` | 10 | Apple silicon | 23 s | 13 s | 884 MiB | 120 s | 2.0 GiB | pass |
