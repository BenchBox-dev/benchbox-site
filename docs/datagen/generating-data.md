---
tags: [data, python]
---

# Generating data

Choose a [generator](generators/index.md), a scale factor and an output path. If another program can consume Arrow directly, you can skip the files entirely.

## Inspect before writing

Use the same scale and options for inspection and generation. For example, changing the embedding width changes both the schema and the number of vectors:

```python
import benchbox_datagen as dg

options = {"dimensions": 64}
counts = dg.row_counts("vector_search", 0.01, options=options)
assert counts["vectors"] == 19_865
assert counts["vector_queries"] == 100
```

`table_names` lists the table identifiers. For a table generator, `table_scales` describes source rows and IDs, while `key_ranges` reports key bounds. These need not equal output row counts: a single order can generate several lines. For TPC-DI, even `row_counts` generates the data to count lines, without writing files.

## Write only the tables you need

```python
files = dg.write_tables(
    "vector_search", 0.01, "data/probes", tables=["vector_queries"],
    options=options, seed=42, threads=2,
)
assert len(files) == 1 and files[0].rows == counts["vector_queries"]
```

Selection does not generate related tables automatically. Names are case-insensitive, repeated names count once and the returned files follow generator order. An empty list or an unknown table fails before writing. Omitting `threads` lets the writer use all available CPUs.

## Stream a table

Install `pyarrow` for this example. The generator exposes the Arrow C stream interface. Consume batches as they arrive rather than collecting the entire table in memory:

```python
import pyarrow as pa

stream = dg.generate_table("vector_search", "vectors", 0.01, options=options, seed=42)
reader = pa.RecordBatchReader.from_stream(stream)
print(reader.schema)
assert sum(batch.num_rows for batch in reader) == counts["vectors"]
```

Open another stream to read the data again. The same scale, options and seed select the same dataset. Seeded synthetic generators default to 42. Do not pass a seed to TPC-H. A seed is not a substitute for recording the generator version.

## When tables are not the right unit

Use `write_source_files` for the TPC-DI staging tree or the TPC-DS one big table and its manifest. Use `write_refresh` for supported TPC-H and TPC-DS update sets. See the [Python API](reference/python-api.md) for arguments, restrictions and return values.
