---
tags: [data, python]
---

# Sorting, clustering and partitioning

Use `layout` on the standalone `write_tables` call to organize new files physically. It does not change an existing dataset, configure a database index or enable a BenchBox CLI flag. Start with a fresh directory and choose keys that match the filters you expect to apply.

## Sort rows and tune row groups

```python
import benchbox_datagen as dg

files = dg.write_tables(
    "tpch", 0.01, "data/sorted", tables=["lineitem"], parts=3,
    layout={"lineitem": {
        "sort": ["l_shipdate", {"column": "l_orderkey", "direction": "desc"}],
        "parquet": {"row_group_rows": 4096},
    }},
)
print([(f.path, f.rows, f.layout_hash) for f in files])
```

A string means ascending order with nulls last. A dictionary accepts `direction` (`asc` or `desc`) and `nulls` (`first` or `last`). Scalar keys work with Parquet and delimited files. Equal keys retain generation order. Read multipart output in returned order, not lexicographic filename order, to preserve the global sort. Parquet row groups record sorting columns.

## Cluster on several columns

For queries that filter different combinations of columns, replace the sort with a clustering key. This orders nearby values together rather than promising a conventional sort on any one column.

```python
layout = {"lineitem": {"clustering": {
    "method": "hilbert", "columns": ["l_orderkey", "l_shipdate"],
}}}
clustered = dg.write_tables("tpch", 0.01, "data/clustered", tables=["lineitem"], layout=layout)
```

Clustering requires Parquet. Use `zorder` with 1–16 columns or `hilbert` with 2–16. Each column contributes 64 bits. Integers, Booleans, dates, microsecond timestamps and decimals with precision up to 18 have exact encodings. Wider decimals contribute the high 64 bits for their declared precision; strings contribute the first eight UTF-8 bytes. Rows with any null clustering key come last. Do not assume distinct values always produce distinct keys.

## Write Hive partitions

```python
files = dg.write_tables(
    "tpch", 0.01, "data/hive", tables=["lineitem"],
    layout={"lineitem": {
        "partition_by": ["l_returnflag", "l_linestatus"],
        "hive_partitioning": True,
        "sort": ["l_shipdate", "l_orderkey"],
    }},
)
assert sum(f.rows for f in files) == dg.row_counts("tpch", 0.01)["lineitem"]
```

The writer creates paths like `lineitem/l_returnflag=N/l_linestatus=O/part-00000.parquet`. It escapes path components using Hive conventions and maps nulls to `__HIVE_DEFAULT_PARTITION__`. Identity keys are dropped from the files by default. Read the dataset with Hive partition discovery or set `drop_partition_columns` to `False` to retain them. A sort now applies **within** each partition.

For a transformed key, use e.g. `{"column": "l_shipdate", "transform": "year"}`. Supported transforms are `identity`, `year`, `month`, `day`, `hour`, `bucket(N)` and `truncate(W)`. Check that the transform matches the column type. Physical partitioning supports Parquet and text.

With `parts=N`, each partition splits at the ceiling of total table rows divided by N. Partitions never merge, so four nonempty partitions produce at least four files even if N is two. The writer visits partitions in logical order with one output file open at a time. A supplied `max_open_files` must be positive. Do not use selected `part` writes to assemble an organized layout independently.

## Verify the layout

An absent or empty layout preserves the original bytes and leaves `FileStat.layout_hash` unset. For an applied layout, inspect the canonical JSON in `benchbox.layout_spec` and its SHA-256 in `benchbox.layout_hash` in Parquet metadata. Compare the latter with `FileStat.layout_hash`. The hash identifies the instructions, not the contents.

Unknown tables or columns, combining sort and clustering, nonpositive sizes or buckets, and Parquet settings on text output raise `ValueError` before output creation. Partition keys without Hive mode and reserved Parquet controls (page size, statistics, page index, Bloom filters, encodings and dictionary columns) do not enable those features. The writer refuses them rather than reporting an unapplied layout. See the [API reference](reference/python-api.md) for the accepted structure.
