# Organized data generation

BenchBox can write benchmark data already sorted, partitioned or split into files. Use it to test how an engine behaves when the data layout helps it skip data.

The behaviour on this page was added **after 0.6.0**. Use a checkout that includes it, and run the commands as `uv run -- benchbox ...`. Release 0.6.0 has `--presort`, but not `--file-layout`.

> [!WARNING]
> Some DataFrame queries fail on `--presort parquet-sorted` TPC-H data. At scale 0.01, `polars-df` failed Q15, and `pandas-df` failed Q1, Q8 and Q14. Both pass all 22 queries on plain data.

## Plain or organized

**Plain** data is what you get by default. Rows stay in the order the generator made them.

**Organized** data has a layout you asked for. BenchBox writes it that way while it generates it. Use organized data when you want to measure the effect of the layout. Use plain data for your baseline.

Organized generation does not:

- Convert data you already have. If you ask for a new layout, BenchBox generates the data again.
- Sort across separately generated parts. You cannot combine a layout with `--datagen-part`.
- Create indexes or set an engine's own keys.

Only the tables you give a layout are organized. The other tables stay in text files, unless you also set `--table-format`.

## Ask for a layout

There are three ways to ask. You can combine them.

| You want | Use |
| --- | --- |
| The default sort for TPC-H or TPC-DS | `--presort` |
| Your own sort columns | A tuning file with `--tuning` |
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

The partition column is stored in the directory name, not inside the files. Then load and query it as usual:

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

A `clustering` key orders rows by several columns at once, using Z-order or Hilbert. DuckDB and DataFusion refuse it.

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

`benchbox datagen` has no `--presort` or `--file-layout` option.

## What is supported

### Benchmarks

| Request | Benchmarks |
| --- | --- |
| `--presort` | `tpch`, `tpcds` |
| `--file-layout` or a tuning file | `tpch`, `tpcds`, `ssb`, `tpch_skew`, `clickbench`, `coffeeshop`, `h2odb`, `amplab`, `joinorder_synthetic`, `tsbs_devops`, `vector_search` |

`read_primitives`, `write_primitives` and `tpchavoc` also accept a layout on the TPC-H tables they use. For `datavault`, a layout changes only the TPC-H source files, not the Data Vault tables. `tpcds_obt` refuses it. `nyctaxi` accepts it but ignores it for downloaded data, with the message `Downloaded source data is not sorted, clustered or partitioned`.

TPC-DI is not covered by this page yet.

### File formats and engines

Organized data can be Parquet, Delta Lake or Apache Iceberg. Delta and Iceberg output is under `organized/` in the data directory.

Hive partition directories (Parquet) load only on `duckdb`, `polars`, `polars-df`, `pandas` and `pandas-df`. For other engines, BenchBox stops before it generates:

```bash
benchbox run --platform sqlite --benchmark tpch --scale 0.01 --non-interactive \
  --phases generate --file-layout partition=orders.o_orderstatus --output ./data-x
```

```text
❌ sqlite cannot load Hive-partitioned Parquet; use one of duckdb, pandas,
pandas-df, polars, polars-df, or add --presort delta-sorted or iceberg-sorted
```

With `delta-sorted` or `iceberg-sorted`, the table format records the partitions.

### Compression

Organized Parquet uses Zstandard. To change it, name the codec in `--table-format`. This also writes every other table as Parquet:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --non-interactive \
  --phases generate --presort parquet-sorted --table-format parquet:gzip --output ./data-gzip
```

```text
customer.parquet  lineitem.parquet  nation.parquet  orders.parquet  ...
```

`--compression` compresses the text files of the other tables. It does not change the codec of organized files. It accepts `zstd`, `gzip` and `none`.

### Column types

Organized files keep typed columns, such as `BIGINT`, `DECIMAL(15,2)`, `DATE` and `VARCHAR`.

- Clustering works on integer, Boolean, decimal, date, timestamp and string columns. Z-order takes 1 to 16 columns and Hilbert takes 2 to 16.
- A table cannot have both a sort and a clustering key.
- A text column that holds nulls or empty strings cannot be a Parquet partition column. Choose another column, or write Iceberg.
- Delta Lake cannot store a `TIME` column.

## What BenchBox refuses

Each of these stops the run with an error.

| Request | Message |
| --- | --- |
| `--file-layout parts=4` with nothing to order | `--file-layout parts=N needs --presort, a tuning file with file ordering, or partition=` |
| `--presort` on another benchmark | `--presort sorted modes are currently supported for tpcds, tpch benchmarks` |
| `--presort delta-sorted --table-format parquet` | `--presort delta-sorted writes delta files but --table-format asks for parquet; name the same format in both` |
| Vortex with a layout | `Vortex files cannot be sorted, clustered or partitioned during generation; use --table-format parquet, delta or iceberg, or remove the file layout` |
| A misspelled column | `Unknown column 'nope' in table_partition_configs for table 'lineitem'. Available: [...]` |
| Too many partitions | `partition_by for table "lineitem" produces more than max_partitions=10 partitions; choose keys with fewer distinct values or raise the limit` |
| `--datagen-backend legacy` | `Data organization requires the native datagen backend (--datagen-backend native); legacy generators do not support organized output.` |
| Delta with a `TIME` column (CoffeeShop `order_lines`) | `Delta Lake output does not support typed TIME columns on table 'order_lines' (['order_time']); use Parquet or Iceberg instead` |

## Run it again

**Same request.** BenchBox reuses the data and prints `Reusing benchmark data`.

**Changed layout.** BenchBox generates the data again and replaces the files it wrote before.

**Damaged or missing files.** BenchBox notices and regenerates. Organized Parquet files that are still intact are kept. Plain text files are written again.

**Start over.** Add `--force datagen`.

### Files BenchBox did not write

An extra file in a data folder is left alone, and reuse still works. DuckDB loads only the files BenchBox recorded for the dataset, so an extra Parquet file in a partition directory is not counted.

If a new layout would replace a folder that holds such a file, BenchBox refuses. `--force datagen` does not override this:

```text
❌ Benchmark execution failed: Refusing to replace
data-parts/tpch_sf001/lineitem/mine.parquet: this dataset's manifest does not
list it. Move it away or generate into a fresh directory.
```

Move the file away, or use a new `--output` directory.

### Interrupted runs

If a run stops part way, run it again. BenchBox prints a warning with `-v` and regenerates:

```text
WARNING - Data generation did not finish (.benchbox-generation-in-progress is present); regenerating
```

A run killed while it sorts leaves the old files in place. To go back after an interrupted layout change, run the old command again. Intact files are kept.

Sorting uses temporary files in the output directory. Leave free disk space there for them.

## Measured limits

**PENDING-MEASUREMENT: none of the 44 cells below has a certified result yet.**

Each row compares plain and organized generation. Result is pass or fail against the limit.

| Benchmark | Scale | Machine | Plain time | Organized time | Peak memory | Limit | Result |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `tpch` | 1 | Linux x86-64 | | | | | |
| `tpch` | 1 | Apple silicon | | | | | |
| `tpch` | 10 | Linux x86-64 | | | | | |
| `tpch` | 10 | Apple silicon | | | | | |
| `tpcds` | 1 | Linux x86-64 | | | | | |
| `tpcds` | 1 | Apple silicon | | | | | |
| `tpcds` | 10 | Linux x86-64 | | | | | |
| `tpcds` | 10 | Apple silicon | | | | | |
| `ssb` | 1 | Linux x86-64 | | | | | |
| `ssb` | 1 | Apple silicon | | | | | |
| `ssb` | 10 | Linux x86-64 | | | | | |
| `ssb` | 10 | Apple silicon | | | | | |
| `tpch_skew` | 1 | Linux x86-64 | | | | | |
| `tpch_skew` | 1 | Apple silicon | | | | | |
| `tpch_skew` | 10 | Linux x86-64 | | | | | |
| `tpch_skew` | 10 | Apple silicon | | | | | |
| `clickbench` | 1 | Linux x86-64 | | | | | |
| `clickbench` | 1 | Apple silicon | | | | | |
| `clickbench` | 10 | Linux x86-64 | | | | | |
| `clickbench` | 10 | Apple silicon | | | | | |
| `coffeeshop` | 1 | Linux x86-64 | | | | | |
| `coffeeshop` | 1 | Apple silicon | | | | | |
| `coffeeshop` | 10 | Linux x86-64 | | | | | |
| `coffeeshop` | 10 | Apple silicon | | | | | |
| `h2odb` | 1 | Linux x86-64 | | | | | |
| `h2odb` | 1 | Apple silicon | | | | | |
| `h2odb` | 10 | Linux x86-64 | | | | | |
| `h2odb` | 10 | Apple silicon | | | | | |
| `amplab` | 1 | Linux x86-64 | | | | | |
| `amplab` | 1 | Apple silicon | | | | | |
| `amplab` | 10 | Linux x86-64 | | | | | |
| `amplab` | 10 | Apple silicon | | | | | |
| `joinorder_synthetic` | 1 | Linux x86-64 | | | | | |
| `joinorder_synthetic` | 1 | Apple silicon | | | | | |
| `joinorder_synthetic` | 10 | Linux x86-64 | | | | | |
| `joinorder_synthetic` | 10 | Apple silicon | | | | | |
| `tsbs_devops` | 1 | Linux x86-64 | | | | | |
| `tsbs_devops` | 1 | Apple silicon | | | | | |
| `tsbs_devops` | 10 | Linux x86-64 | | | | | |
| `tsbs_devops` | 10 | Apple silicon | | | | | |
| `vector_search` | 1 | Linux x86-64 | | | | | |
| `vector_search` | 1 | Apple silicon | | | | | |
| `vector_search` | 10 | Linux x86-64 | | | | | |
| `vector_search` | 10 | Apple silicon | | | | | |

## Related pages

- [`run` command reference](../reference/cli/run.md)
- [Sorting, clustering and partitioning in the standalone library](../datagen/data-layout.md)
- [Cloud sorted ingestion](../usage/cloud-sorted-ingestion.md)
- [Table formats](table-formats/index.md)
