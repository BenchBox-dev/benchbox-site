---
tags: [data, python]
---

# Distributed generation

Split a table when the dataset must be created on multiple workers. For one machine, try the threaded writer first. More parts do not guarantee a faster run. These recipes use the standalone library's plain layout, not the BenchBox CLI.

## Splitting into parts

Keep the generator version, options, scale, seed, output settings and total number of parts identical on every worker. Number parts from 1. A split file has a suffix such as `lineitem.tbl.3`. An unsplit table has no part suffix and belongs to part 1.

| Generator | Split rule |
| --- | --- |
| TPC-H and TPC-H skew | All except `nation` and `region` |
| TPC-DS | At least 1,000,000 **source** rows. At scale 1 only `customer_demographics` and `inventory` split. Store and catalog sales and returns join at 10; web sales and returns at 100. |
| SSB | All except `date` |
| Vector Search | Only `vectors` |
| CoffeeShop | Only `order_lines` |
| Other synthetic table generators | Every table |

Inspect `dg.part_ranges("tpch", 0.01, 4)` for half-open source-row intervals. One source row can yield several output rows. Workers may have unequal workloads: part 1 gets the unsplit tables, and later SSB `lineorder` parts take longer to start because their cursor advances past earlier rows.

## Writing selected parts

This local example simulates two workers with two cores each. In a cluster, run one iteration per worker with separate staging directories on shared storage.

```python
import benchbox_datagen as dg

workers, cores = 2, 2
parts = workers * cores
outputs = []
for worker in range(workers):
    start = worker * cores + 1
    outputs.extend(dg.write_tables(
        "tpch", 0.01, f"data/worker-{worker}", format="tbl",
        threads=cores, parts=parts, part=range(start, start + cores),
    ))
assert sum(f.rows for f in outputs if f.table == "lineitem") == dg.row_counts("tpch", 0.01)["lineitem"]
```

`part` accepts an integer or a nonempty sequence of unique numbers in range, with `parts > 1`. Duplicate or out-of-range part numbers and empty selections raise `ValueError`. Omit `part` to write all parts. For an organized table use [a single layout-aware write](data-layout.md) instead.

Track successful outputs by logical part, not machine. Retry into a fresh directory and publish only one complete attempt per part. Before combining files, check coverage of 1 through N, unique filenames and total counts by table. The union matches a single full `parts=N` write byte for byte. Compared with a single **unpartitioned** write, concatenating uncompressed text in numeric order reproduces the bytes; for Parquet read and compare the rows instead. Never concatenate Parquet file bytes.

## Spark

Use Spark's `mapInArrow` to send part numbers to tasks and stream batches back to Spark's Parquet writer. Install matching versions of `benchbox-datagen` and `pyarrow` on every executor. Use a new shared output location accessible to every worker (the path below is a local example).

The local example was tested with PySpark 4.0.1, Java 17, pandas 2.3 and PyArrow 27. Set `JAVA_HOME` to the supported JDK before starting Spark. With Java 27 this combination failed during startup with `getSubject is not supported`.

```python
import benchbox_datagen as dg
import pyarrow as pa
from pyspark.sql import SparkSession

spark = SparkSession.builder.getOrCreate()
parts = 4

def batches(frames):
    for frame in frames:
        for part in frame.column(0).to_pylist():
            stream = dg.generate_table("tpch", "lineitem", 0.01, part=part, parts=parts)
            yield from pa.RecordBatchReader.from_stream(stream)

schema = """l_orderkey long, l_partkey long, l_suppkey long, l_linenumber long,
l_quantity decimal(15,2), l_extendedprice decimal(15,2), l_discount decimal(15,2),
l_tax decimal(15,2), l_returnflag string, l_linestatus string, l_shipdate date,
l_commitdate date, l_receiptdate date, l_shipinstruct string, l_shipmode string,
l_comment string"""
ids = spark.range(1, parts + 1, numPartitions=parts)
rows = ids.mapInArrow(batches, schema)
rows.write.parquet("data/spark-lineitem")
assert spark.read.parquet("data/spark-lineitem").count() == dg.row_counts("tpch", 0.01)["lineitem"]
```

Here Spark manages task commits, file sizes and names. A retry may run on another executor. Check types and rows, not physical digests or BenchBox part manifests. For an unsplit table use `parts=1` and adapt the schema. If consumers need exact generator filenames or bytes, run `write_tables` with disjoint selections instead.
