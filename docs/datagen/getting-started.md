---
tags: [data, python]
---

# Getting started with benchbox-datagen

Generate all eight TPC-H tables as Parquet files and check their row counts. You need Python 3.11 or later and a writable working directory. You do not need a database, BenchBox or PyArrow for this example.

## Install the library

In a fresh virtual environment, install the version used in this guide:

```bash
python -m pip install benchbox-datagen==0.4.8
```

The distribution uses a hyphen. The Python import uses an underscore. If pip cannot find a matching wheel, compare your Python version, OS and processor with the [published files](https://pypi.org/project/benchbox-datagen/0.4.8/#files). A source build also needs a Rust toolchain and network access for pinned dependencies.

## Write a small dataset

Use a new output directory. The scale factor 0.01 keeps the example small; it does not mean every table has exactly 1% of its scale-one rows.

```python
import benchbox_datagen as dg

files = dg.write_tables("tpch", scale_factor=0.01, output_dir="data/tpch", format="parquet")
for file in files:
    print(file.table, file.rows, file.path)
```

You should see eight entries, including `customer` and `lineitem`. The writer returns file statistics, not the rows themselves. By default each table has one file and Parquet uses Snappy compression.

## Check the result

Continue in the same Python session:

```python
from pathlib import Path

assert {f.table: f.rows for f in files} == dg.row_counts("tpch", 0.01)
assert all(Path(f.path).stat().st_size == f.bytes for f in files)
```

These checks compare the reported counts with the scale model and the sizes with the files on disk. They do not verify every value. To inspect actual rows, install `pyarrow` in the same environment and read the first batch:

```python
import pyarrow.parquet as pq

customer = next(f for f in files if f.table == "customer")
print(next(pq.ParquetFile(customer.path).iter_batches(batch_size=3)))
```

Next, [select individual tables or stream data without writing files](generating-data.md).
