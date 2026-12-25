# Organized data generation

BenchBox can write benchmark data already sorted, partitioned or split into files. Use it to test how an engine behaves when the data layout helps it skip data.

The behaviour on this page was added **after 0.6.0**. Use a checkout that includes it, and run the commands as `uv run -- benchbox ...`. Release 0.6.0 has `--presort`, but not `--file-layout`.

This page covers the `benchbox` command. For the `write_tables` function of the standalone library, see [Sorting, clustering and partitioning](../datagen/data-layout.md). For plain generation, see [Data Generation](../usage/data-generation.md).

> [!WARNING]
> Some DataFrame queries fail on `--presort parquet-sorted` TPC-H data. At scale 0.01, `polars-df` failed Q15, and `pandas-df` failed Q1, Q8 and Q14. Both pass all 22 queries on plain data.

## Plain or organized

**Plain** data is what you get by default. Rows stay in the order the generator made them.

**Organized** data has a layout you asked for. BenchBox writes it that way while it generates it. Use organized data when you want to measure the effect of the layout. Use plain data for your baseline, in a separate `--output` folder.

Many engines keep the smallest and largest value of each column for parts of a file. A query with a filter can then skip the parts that cannot match. This works only when similar values sit close together.

| Layout | What it does | Try it when |
| --- | --- | --- |
| Sort | Orders rows by one or more columns | Queries filter on one leading column, such as a date |
| Z-order or Hilbert | Keeps rows close on several columns at once | Queries filter on different columns |
| Hive partitioning | Writes one directory for each value of a column | A column has few values and queries filter on it |
| Several files | Splits a table into more than one file | You want to test reading many files |

Only the tables you give a layout are organized. The other tables stay in text files, unless you also set `--table-format`.

## What it does not do

- It does not convert data you already have. If you ask for a new layout, BenchBox generates the data again.
- It does not sort across separately generated parts. You cannot combine a layout with `--datagen-part`.
- It does not create indexes or set an engine's own keys.
- It does not promise faster queries. It changes the files so that you can measure the effect.
- It does not work with the legacy data generators.

## Ask for a layout

There are three ways to ask. You can combine them. Each needs `benchbox run`; `benchbox datagen` has no `--presort` or `--file-layout` option. The examples use `--phases generate`, which writes data and runs no queries.

| You want | Use |
| --- | --- |
| The default sort for TPC-H or TPC-DS | `--presort` |
| Your own sort or clustering columns | A tuning file with `--tuning` |
| Partition directories or a file count | `--file-layout` |

### Default sort with `--presort`

`--presort` takes `parquet-sorted`, `delta-sorted` or `iceberg-sorted`. It works with `tpch` and `tpcds` only. TPC-H sorts `lineitem` by `l_shipdate`. TPC-DS sorts `store_sales` by `ss_sold_date_sk`. A tuning file with sort columns replaces these defaults.

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --non-interactive \
  --phases generate --presort parquet-sorted --file-layout parts=4 --output ./data-parts
```

```text
data-parts/tpch_sf001/lineitem/part-00000.parquet
data-parts/tpch_sf001/lineitem/part-00001.parquet
data-parts/tpch_sf001/lineitem/part-00002.parquet
data-parts/tpch_sf001/lineitem/part-00003.parquet
data-parts/tpch_sf001/orders.tbl
...
```

### Your own columns with a tuning file

Save this as `sorted.yaml`:

```yaml
table_tunings:
  lineitem:
    table_name: lineitem
    sorting:
      - {name: l_shipdate, type: DATE, order: 1}
      - {name: l_orderkey, type: INTEGER, order: 2, sort_order: DESC}
```

`order` is the column's position in the sort key. `sort_order` is `ASC` (the default) or `DESC`, in capitals.

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --non-interactive \
  --phases generate --tuning sorted.yaml --output ./data-sorted
```

```text
data-sorted/tpch_sf001/customer.tbl
data-sorted/tpch_sf001/lineitem.parquet
data-sorted/tpch_sf001/orders.tbl
...
```

> [!NOTE]
> `--tuning tuned` also organizes data. Its DuckDB template for TPC-H has sort columns, so `customer`, `lineitem`, `orders`, `part`, `partsupp` and `supplier` are written as sorted Parquet.

### Z-order and Hilbert clustering

Clustering has no layout option of its own. List the columns under `clustering` in a tuning file. The platform must accept clustering keys. DuckDB and DataFusion refuse them, so these examples use ClickHouse, with its dependencies installed. Save this as `cluster.yaml`:

```yaml
primary_keys:
  enabled: false
foreign_keys:
  enabled: false
table_tunings:
  lineitem:
    table_name: lineitem
    clustering:
      - {name: l_shipdate, type: DATE, order: 1}
      - {name: l_partkey, type: INTEGER, order: 2}
```

The key sections are turned off because the ClickHouse settings otherwise fail validation. Z-order is the default method:

```bash
benchbox run --platform clickhouse --benchmark tpch --scale 0.01 --non-interactive \
  --phases generate --table-format parquet --tuning cluster.yaml --output ./data-zorder
```

For Hilbert, add two options. A method without a mode is refused.

```bash
benchbox run --platform clickhouse --benchmark tpch --scale 0.01 --non-interactive \
  --phases generate --table-format parquet --tuning cluster.yaml \
  --sorted-ingestion-mode auto --sorted-ingestion-method hilbert --output ./data-hilbert
```

Use `--table-format delta` or `iceberg` to write the same layouts in those formats.

### Partitions and file count with `--file-layout`

`--file-layout` takes a comma-separated list:

| Setting | Meaning |
| --- | --- |
| `partition=TABLE.COLUMN` | One directory per value of the column. Repeat it to add columns or tables. |
| `parts=N` | Split into files of at most total rows divided by N, rounded up. |
| `max-partitions=N` | Refuse more than N partitions. The default is 1024. Needs `partition=`. |

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --non-interactive \
  --phases generate --file-layout partition=orders.o_orderstatus,parts=4 --output ./data-hive
```

```text
data-hive/tpch_sf001/lineitem.tbl
data-hive/tpch_sf001/orders/o_orderstatus=F/part-00000.parquet
data-hive/tpch_sf001/orders/o_orderstatus=F/part-00001.parquet
data-hive/tpch_sf001/orders/o_orderstatus=O/part-00000.parquet
data-hive/tpch_sf001/orders/o_orderstatus=O/part-00001.parquet
data-hive/tpch_sf001/orders/o_orderstatus=P/part-00000.parquet
...
```

The partition column is stored in the directory name, not inside the files. Then load and query it as usual. Keep the same layout options on the load run:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --non-interactive \
  --phases generate,load,power --file-layout partition=orders.o_orderstatus,parts=4 --output ./data-hive
```

```text
TPC-H Power Test completed: Power@Size = 15232.19
  Queries executed: 22, Successful: 22
...
```

### Physical layout or engine keys

Organized generation changes the files. An engine's tuning keys change the table inside the engine. A tuning file can hold both, and each engine accepts only the keys it can apply.

DuckDB accepts `sorting`. It refuses `partitioning`, `clustering` and `distribution` keys, so use `--file-layout partition=` for partition directories. On engines that accept a `partitioning` key, the column leads the file sort order. It becomes a directory only when `--file-layout partition=` names it.

## Order, files and parts

A sort is **global**: it covers the whole table, even when the table has several files. Read the files in name order. In the four-file example, each file starts at the ship date where the one before it ends.

With partitions, the sort applies **within each partition**, not across them.

`parts=N` is a target, not a promise of exactly N files. Partitions are never merged. The partitioned example above asked for 4 and wrote 5: two for `F`, two for `O` and one for the small `P` partition.

`--datagen-part` generates one slice of a dataset on each machine. Each slice is independent, so no global order is possible. BenchBox refuses the combination:

```bash
benchbox run --benchmark tpch --scale 0.01 --non-interactive --phases generate \
  --presort parquet-sorted --datagen-part 1/4 --output ./data-x
```

```text
❌ --presort not supported with --datagen-part: part mode does not support it
yet
```

## What is supported

### Benchmarks

| Request | Benchmarks |
| --- | --- |
| `--presort` | `tpch`, `tpcds` |
| `--file-layout` or a tuning file | `tpch`, `tpcds`, `ssb`, `tpch_skew`, `clickbench`, `coffeeshop`, `h2odb`, `amplab`, `joinorder_synthetic`, `tsbs_devops`, `vector_search` |

`read_primitives`, `write_primitives` and `tpchavoc` also accept a layout on the TPC-H tables they use. For `datavault`, a layout changes only the TPC-H source files, not the Data Vault tables. `tpcds_obt` refuses it. `nyctaxi` accepts it but ignores it for downloaded data, with the message `Downloaded source data is not sorted, clustered or partitioned`.

TPC-DI has its own rules. See [TPC-DI](#tpc-di).

### File formats and engines

Organized data can be Parquet, Delta Lake or Apache Iceberg. Organized Delta and Iceberg tables are written under `organized/` in the data directory, in a folder with a random name. Read the table path from `_datagen_manifest.json` instead of building it yourself.

Hive partition directories (Parquet) load only on `duckdb`, `polars`, `polars-df`, `pandas` and `pandas-df`. For other engines, BenchBox stops before it generates:

```bash
benchbox run --platform sqlite --benchmark tpch --scale 0.01 --non-interactive \
  --phases generate --file-layout partition=orders.o_orderstatus --output ./data-x
```

```text
❌ sqlite cannot load Hive-partitioned Parquet; use one of duckdb, pandas,
pandas-df, polars, polars-df, or add --presort delta-sorted or iceberg-sorted
```

With `delta-sorted` or `iceberg-sorted`, the table format records the partitions. The engine must still read that format. On Polars and pandas, do not add `--table-format`: these platforms refuse it, and `--presort parquet-sorted` or `--file-layout` already writes Parquet.

### Delta Lake and Iceberg engines

| Engine | Delta Lake | Iceberg |
| --- | --- | --- |
| DuckDB | Loads | Loads |
| DataFusion | Loads | Loads |
| Spark 4.1 | Loads, with `--table-format delta` | Loads, without `--table-format` |
| Spark 4.2 | Not tested | No Iceberg runtime is published for it |

BenchBox also lists these engines for one or both formats, but organized tables are **untested** on them: Databricks (Delta only), Hardcharger, Trino, Presto, EMR Serverless, Dataproc, Dataproc Serverless, Synapse Spark, Fabric Spark, Athena Spark and Quanton. Loading them as external tables on Snowflake, BigQuery, Redshift or ClickHouse Cloud is untested too.

On DuckDB and DataFusion, install the `table-formats` extra (`deltalake` and `pyiceberg`) and run all phases at once:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --non-interactive \
  --phases generate,load,power --table-format delta --presort delta-sorted --output ./data-delta
```

```bash
benchbox run --platform datafusion --benchmark tpch --scale 0.01 --non-interactive \
  --phases generate,load,power --table-format iceberg --presort iceberg-sorted --output ./data-iceberg
```

With `--table-format`, the other tables are written in that format too. Without it, they stay in text files.

### Spark

Spark needs Java and the Delta or Iceberg package that matches its version. BenchBox does not download it for you. One way to add it is `PYSPARK_SUBMIT_ARGS`. These versions are for Spark 4.1.

For Delta Lake, keep `--table-format delta`. Without it, the Spark session is not set up for Delta and the organized table fails to load.

```bash
PYSPARK_SUBMIT_ARGS="--packages io.delta:delta-spark_4.1_2.13:4.4.0 pyspark-shell" \
benchbox run --platform spark --benchmark tpch --scale 0.01 --non-interactive \
  --phases generate,load,power --table-format delta --presort delta-sorted --output ./data-spark-delta
```

For Iceberg, leave `--table-format` out. With it, BenchBox converts the other tables with `pyiceberg`, and Spark cannot load those converted tables. The organized tables themselves load.

```bash
PYSPARK_SUBMIT_ARGS="--packages org.apache.iceberg:iceberg-spark-runtime-4.1_2.13:1.12.0 pyspark-shell" \
benchbox run --platform spark --benchmark tpch --scale 0.01 --non-interactive \
  --phases generate,load,power --presort iceberg-sorted --output ./data-spark-iceberg
```

Spark may warn that it cannot read `version-hint.text` for Iceberg tables. In our runs the tables still loaded in full. Spark 4.2 often stopped partway through the queries in our tests, with plain data too.

### Compression

Organized files use Zstandard unless you name another codec with `--compression`: `zstd`, `snappy`, `gzip` or `none`. It applies to organized Parquet, Delta Lake and Iceberg files. With `gzip` or `zstd`, it also compresses the text files of the other tables.

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --non-interactive \
  --phases generate --presort parquet-sorted --compression gzip --output ./data-gzip
```

```text
customer.tbl.gz  lineitem.parquet  nation.tbl.gz  orders.tbl.gz  ...
```

For these files, BenchBox refuses a compression level (such as `gzip:6`), `bzip2`, `xz`, or two different codecs, before it writes anything.

### Column types

Organized files keep typed columns, such as `BIGINT`, `DECIMAL(15,2)`, `DATE` and `VARCHAR`.

- Clustering works on integer, Boolean, decimal, date, timestamp and string columns. Z-order takes 1 to 16 columns and Hilbert takes 2 to 16.
- A table cannot have both a sort and a clustering key.
- A text column that holds nulls or empty strings cannot be a Parquet partition column. Choose another column, or write Iceberg.
- Delta Lake cannot store a `TIME` column.

## Unsupported configurations

BenchBox refuses a request that it cannot carry out. Each of these stops the run with an error.

| Request | Message |
| --- | --- |
| `--file-layout max-partitions=10` alone | `max-partitions requires partition=TABLE.COLUMN` |
| `--sorted-ingestion-method` without a mode | `--sorted-ingestion-method requires --sorted-ingestion-mode auto or force` |
| A layout with `--datagen-part` | `--presort not supported with --datagen-part: part mode does not support it yet` |
| A compression level for organized files | `Parquet codecs (snappy, gzip, zstd, none) take no compression level` |
| A layout for TPC-DS OBT | `Benchmark 'tpcds_obt' does not support data organization (sorting, partitioning, clustering)...` |
| `--file-layout parts=4` with nothing to order | `--file-layout parts=N needs --presort, a tuning file with file ordering, or partition=` |
| `--presort` on another benchmark | `--presort sorted modes are currently supported for tpcds, tpch benchmarks` |
| `--presort delta-sorted --table-format parquet` | `--presort delta-sorted writes delta files but --table-format asks for parquet; name the same format in both` |
| Vortex with a layout | `Vortex files cannot be sorted, clustered or partitioned during generation; use --table-format parquet, delta or iceberg, or remove the file layout` |
| A misspelled column | `Unknown column 'nope' in table_partition_configs for table 'lineitem'. Available: [...]` |
| Too many partitions | `partition_by for table "lineitem" produces more than max_partitions=10 partitions; choose keys with fewer distinct values or raise the limit` |
| `--datagen-backend legacy` | `Data organization requires the native datagen backend (--datagen-backend native); legacy generators do not support organized output.` |
| Delta with a `TIME` column (CoffeeShop `order_lines`) | `Delta Lake output does not support typed TIME columns on table 'order_lines' (['order_time']); use Parquet or Iceberg instead` |

Some requests are not refused but still do not work:

- `--presort parquet-sorted` on TPC-H with `polars-df` or `pandas-df`: some queries fail, as noted at the top.
- Iceberg with `--table-format iceberg` on Spark: see [Spark](#spark).
- `--presort delta-sorted` on Spark without `--table-format delta`: the organized table does not load.

## TPC-DI

TPC-DI loads a warehouse from source files. Its warehouse tables cannot be organized: `--presort` and `--file-layout partition=` stop the run.

You can instead ask BenchBox to load a changed copy of the source files: sorted, clustered or split, or converted to Parquet. This is a separate, opt-in option for evaluating an engine. **It is never an official TPC-DI result.** A run that uses it records the input layout, reports no `TPC_DI_RPS`, is marked `not_validated`, and is refused for publication and ranking. The generated source files are not changed.

## Run it again

**Same request.** BenchBox reuses the data and prints `Reusing benchmark data`.

**Changed layout.** BenchBox generates the data again and replaces the files it wrote before.

> [!WARNING]
> A database that is already loaded is **not** reloaded just because the files changed. A later load prints `Database being reused` and queries the old rows. Use a new `--output` folder for each layout, or add `--force datagen`, which regenerates the data and deletes the existing database.

**Damaged or missing files.** BenchBox checks the SHA-256 digest of each organized file, notices and regenerates. Organized Parquet files that are still intact are kept. Plain text files are written again. For Delta Lake and Iceberg, a repair creates a new version of the table and keeps the other data files. A copied or moved Iceberg dataset is generated again.

**Start over.** Add `--force datagen`. It also deletes the existing database.

### Files BenchBox did not write

An extra file in a data folder is left alone, and reuse still works. DuckDB loads only the files BenchBox recorded for the dataset, so an extra Parquet file in a partition directory is not counted.

If a new layout would replace a folder that holds such a file, BenchBox refuses. `--force datagen` does not override this:

```text
❌ Benchmark execution failed: Refusing to replace
data-parts/tpch_sf001/lineitem/mine.parquet: this dataset's manifest does not
list it. Move it away or generate into a fresh directory.
```

Move the file away, or use a new `--output` directory.

## Go back to plain data

The safest way is to run without `--presort`, `--file-layout` and any tuning file that sorts, clusters or partitions, with a new `--output` folder.

To reuse the old folder, run without those options and add `--force datagen`:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --non-interactive \
  --phases generate --force datagen --output ./data-parts
```

BenchBox writes plain files and removes the organized Parquet files it had written. Delta Lake and Iceberg folders under `organized/` can stay on disk. Delete them yourself if you no longer need them. If you set `--tuning tuned` before, remove it too.

## Recover from an interrupted run

Run the same command again. BenchBox sees that generation did not finish and regenerates:

```text
Data generation did not finish (.benchbox-generation-in-progress is present); regenerating
```

Do not delete the marker file yourself. A run stopped while it sorts leaves the old files in place. To give up on a layout change, run the old command again. If the stopped run had started to load a database, add `--force datagen`.

Sorting uses temporary files in the output directory. Leave free disk space there for them.

## Measured limits

**PENDING-MEASUREMENT: none of the 44 cells below has a certified result yet.**

Each row compares plain and organized generation of the same data, with the same seed, columns, Zstandard compression and file count. A fixed layout for each benchmark defines "organized". Times are medians and memory is the peak of the organized runs. Result is pass or fail against both limits.

Each limit is twice the budget for plain generation of the same case, not twice the measured plain time. Times vary by machine, so compare the columns within a row, not rows from different machines.

| Benchmark | Scale | Machine | Plain time | Organized time | Organized peak memory | Time limit | Memory limit | Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `tpch` | 1 | Linux x86-64 | | | | | | |
| `tpch` | 1 | Apple silicon | | | | | | |
| `tpch` | 10 | Linux x86-64 | | | | | | |
| `tpch` | 10 | Apple silicon | | | | | | |
| `tpcds` | 1 | Linux x86-64 | | | | | | |
| `tpcds` | 1 | Apple silicon | | | | | | |
| `tpcds` | 10 | Linux x86-64 | | | | | | |
| `tpcds` | 10 | Apple silicon | | | | | | |
| `ssb` | 1 | Linux x86-64 | | | | | | |
| `ssb` | 1 | Apple silicon | | | | | | |
| `ssb` | 10 | Linux x86-64 | | | | | | |
| `ssb` | 10 | Apple silicon | | | | | | |
| `tpch_skew` | 1 | Linux x86-64 | | | | | | |
| `tpch_skew` | 1 | Apple silicon | | | | | | |
| `tpch_skew` | 10 | Linux x86-64 | | | | | | |
| `tpch_skew` | 10 | Apple silicon | | | | | | |
| `clickbench` | 1 | Linux x86-64 | | | | | | |
| `clickbench` | 1 | Apple silicon | | | | | | |
| `clickbench` | 10 | Linux x86-64 | | | | | | |
| `clickbench` | 10 | Apple silicon | | | | | | |
| `coffeeshop` | 1 | Linux x86-64 | | | | | | |
| `coffeeshop` | 1 | Apple silicon | | | | | | |
| `coffeeshop` | 10 | Linux x86-64 | | | | | | |
| `coffeeshop` | 10 | Apple silicon | | | | | | |
| `h2odb` | 1 | Linux x86-64 | | | | | | |
| `h2odb` | 1 | Apple silicon | | | | | | |
| `h2odb` | 10 | Linux x86-64 | | | | | | |
| `h2odb` | 10 | Apple silicon | | | | | | |
| `amplab` | 1 | Linux x86-64 | | | | | | |
| `amplab` | 1 | Apple silicon | | | | | | |
| `amplab` | 10 | Linux x86-64 | | | | | | |
| `amplab` | 10 | Apple silicon | | | | | | |
| `joinorder_synthetic` | 1 | Linux x86-64 | | | | | | |
| `joinorder_synthetic` | 1 | Apple silicon | | | | | | |
| `joinorder_synthetic` | 10 | Linux x86-64 | | | | | | |
| `joinorder_synthetic` | 10 | Apple silicon | | | | | | |
| `tsbs_devops` | 1 | Linux x86-64 | | | | | | |
| `tsbs_devops` | 1 | Apple silicon | | | | | | |
| `tsbs_devops` | 10 | Linux x86-64 | | | | | | |
| `tsbs_devops` | 10 | Apple silicon | | | | | | |
| `vector_search` | 1 | Linux x86-64 | | | | | | |
| `vector_search` | 1 | Apple silicon | | | | | | |
| `vector_search` | 10 | Linux x86-64 | | | | | | |
| `vector_search` | 10 | Apple silicon | | | | | | |

## Related pages

- [`run` command reference](../reference/cli/run.md)
- [Sorting, clustering and partitioning in the standalone library](../datagen/data-layout.md)
- [Cloud sorted ingestion](../usage/cloud-sorted-ingestion.md)
- [Table formats](table-formats/index.md)
