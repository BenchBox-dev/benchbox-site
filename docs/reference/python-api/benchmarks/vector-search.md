---
tags: [reference, python-api, custom-benchmark]
---

# Vector Search API

<!-- markdownlint-disable MD024 -->

Python API reference for the Vector Search benchmark.

## Overview

Vector Search generates `vectors` (the synthetic corpus) and `vector_queries`
(100 query vectors). The timed queries use probe 1 for Q1–Q5 and probe 2 for Q6.
Only an indexed run of Q5 on DuckDB or PostgreSQL reports recall, scored over all
100 probes. See [measuring approximate search](../../../benchmarks/vector-search.md#measuring-approximate-search-on-duckdb).
For runnable scenarios (exact vs ANN, filters, width and scale sweeps, result analysis), see the [scenario cookbook](../../../benchmarks/vector-search.md#scenario-cookbook).

| Query | What it returns |
| --- | --- |
| `Q1` | Top 10 by cosine similarity |
| `Q2` | Top 10 by L2 distance, ascending |
| `Q3` | Top 10 by cosine similarity within one category |
| `Q4` | Top 100 by cosine similarity |
| `Q5` | Approximate top 10 by cosine similarity using DuckDB VSS |
| `Q6` | Top 20 by cosine similarity within three categories |

## `benchbox.VectorSearch`

<span id="benchbox.vector_search.VectorSearch"></span>

Creates a Vector Search benchmark that generates synthetic embedding data and serves six similarity-search queries.

**Import:** `from benchbox import VectorSearch` · **Extras:** none

### Parameters

| Name | Type | Default | Meaning |
| --- | --- | --- | --- |
| `scale_factor` | `float` | `1.0` | Modeled data volume. Must be positive; values of 1 or more must be whole numbers. At SF 0.01, 128 dimensions give 10,000 vectors but 1,536 give 812. See [counts by width](../../../benchmarks/vector-search.md#scale-factors). |
| `output_dir` | `str`, `Path` or `None` | `None` | Directory for generated data files. When `None`, the directory is `benchmark_runs/datagen/vector_search_<sf token>` under the current directory (for example `vector_search_sf001` for 0.01), or under `$BENCHBOX_OUTPUT_DIR/datagen` when that variable is set. |
| `dimensions` | `int` | `128` | Keyword-only embedding width, 1 to 1,048,576. BenchBox 0.6.0 limits generation to 65,536 dimensions. For a larger valid width, the default backend raises an error at generation. With `datagen_backend="native"`, the constructor raises it instead. |
| `datagen_backend` | `str` or `None` | `None` | Leave unset or pass `"native"`. `"legacy"` is refused: BenchBox 0.5.1 was the last release with the legacy generator. |
| `**kwargs` | keyword arguments | none | `verbose` (`bool` or `int`) and `quiet` (`bool`) set the log level. |

The constructor creates no files. `generate_data()` records the embedding
width in the dataset identity. Changing `dimensions` in the same directory
requires regeneration, as does a manifest without width information or
matching row counts. After upgrading from a benchbox-datagen release before
0.4.4, regenerate older caches and reload the database.

### Returns

A `VectorSearch` instance. It subclasses `BaseBenchmark`; see [Base Benchmark API](../base.md) for the shared interface. The dimension count is used by the generator and by `get_create_tables_sql()`; the instance has no `dimensions` attribute.

### Raises

- `ValueError` when `scale_factor` is zero or negative, is 1 or more and not a whole number, or when `dimensions` is outside the supported range.
- `TypeError` when `scale_factor` is not a number, or `dimensions` is passed by position.

### Example

```python
from pathlib import Path
from tempfile import TemporaryDirectory

import duckdb
from benchbox import VectorSearch
from benchbox.platforms.duckdb import DuckDBAdapter

with TemporaryDirectory() as folder, duckdb.connect() as conn:
    bench = VectorSearch(scale_factor=0.01, output_dir=folder, dimensions=8)
    print(sorted(bench.generate_data()))
    adapter = DuckDBAdapter()
    adapter.create_schema(bench, conn)
    adapter.load_data(bench, conn, Path(folder))
    rows = conn.execute(bench.get_query("Q1")).fetchall()
    bench.validate_query_result("Q1", rows)
    print(len(rows), sorted(bench.get_queries()))
```

The first call lists `vector_queries` and `vectors`. The last prints the
number of exact neighbors and available query IDs:

```text
10 ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6']
```

The DuckDB adapter needs the `duckdb` package.

### Compatibility

`benchbox.vector_search.VectorSearch` is the same class. `get_data_source_benchmark()` returns `None`: the benchmark generates its own data.

## Constructor

<span id="benchbox.vector_search.VectorSearch.__init__"></span>

`VectorSearch(scale_factor=1.0, output_dir=None, *, dimensions=128, datagen_backend=None, **kwargs)`. The arguments are in the Parameters table above.

## Data methods

### generate_data(tables=None, output_format="memory")

<span id="benchbox.vector_search.VectorSearch.generate_data"></span>

`generate_data(tables=None, output_format="memory") -> dict` writes the data files to `output_dir` and returns a mapping from table names to generated paths. Use the returned paths rather than assuming a filename or compression suffix.

| Name | Type | Default | Meaning |
| --- | --- | --- | --- |
| `tables` | `list[str]` or `None` | `None` | Subset of `"vectors"` and `"vector_queries"`. `None` generates both. An unknown name raises `ValueError`. |
| `output_format` | `str` | `"memory"` | Ignored: files are always written. |

The delimited files have a header row. `vectors` has `id`, `embedding`,
`category` and `doc_id`. `vector_queries` has `query_id` and `query_vector`,
with 100 rows. For counts and version-specific sizing, see
[Scale factors](../../../benchmarks/vector-search.md#scale-factors).

### get_schema(dialect="duckdb")

<span id="benchbox.vector_search.VectorSearch.get_schema"></span>

`get_schema(dialect="duckdb") -> dict` returns a mapping from table name to a definition with `name` and `columns`. The keys are `vectors` and `vector_queries`. `dialect` has no effect, and the embedding column has the type `FLOAT_ARRAY` whatever the dimensions.

### get_create_tables_sql(dialect="duckdb", tuning_config=None)

<span id="benchbox.vector_search.VectorSearch.get_create_tables_sql"></span>

`get_create_tables_sql(dialect="duckdb", tuning_config=None) -> str` returns the `CREATE TABLE` statements for both tables, with the embedding column sized to `dimensions`. The embedding column type per dialect:

| Dialect | Type for 8 dimensions |
| --- | --- |
| `duckdb` | `REAL[8]` |
| `postgresql` | `VECTOR(8)` |
| `snowflake` | `VECTOR(FLOAT, 8)` |
| `clickhouse` | `Array(Float32)` |
| `bigquery` | `ARRAY<FLOAT64>` |
| `spark`, `databricks`, `doris`, `starrocks`, `lakesail`, `pyspark`, `velox` | `ARRAY<REAL>` |
| `singlestore` | `VECTOR(8, F32)` |
| other | `REAL[8]` |

With `tuning_config=None`, no keys are emitted. A `UnifiedTuningConfiguration()` with its default primary-key setting adds `PRIMARY KEY` to `vectors.id` and `vector_queries.query_id`.

The emitted types describe schema SQL, not adapter loading support. For
example, `VECTOR(FLOAT, 8)` does not imply direct Snowflake `COPY INTO` support
for vector columns.

## Query methods

### get_query(query_id, \*, params=None, dialect=None, platform_version=None)

<span id="benchbox.vector_search.VectorSearch.get_query"></span>

`get_query(query_id, *, params=None, dialect=None, platform_version=None) -> str`
returns one SQL template. Q5 requires the benchmark's temporary DuckDB index
and probe; it is not a standalone SQL example.

| Name | Type | Default | Meaning |
| --- | --- | --- | --- |
| `query_id` | `str` | required | `"Q1"` to `"Q6"`, case-insensitive (`"q1"` works). An integer is rejected, although the signature allows `int`. |
| `params` | `None` | `None` | Queries are static. Any value other than `None`, even `{}`, raises `ValueError`. |
| `dialect` | `str` or `None` | `None` | SQL target, for example `postgresql`. Defaults to DuckDB. |
| `platform_version` | `str` or `None` | `None` | Engine version for compatibility checks, for example `3.3.15` for StarRocks. |

An unknown ID or non-null `params` raises `ValueError`. A query excluded by
the requested dialect or version raises `QuerySkippedError`, a `ValueError`
subclass, with a reason.

### get_queries(dialect=None, platform_version=None)

<span id="benchbox.vector_search.VectorSearch.get_queries"></span>

`get_queries(dialect=None, platform_version=None) -> dict[str, str]` returns a
mapping keyed by query ID, omitting unsupported queries. DuckDB and PostgreSQL
have six templates. Other dialects omit Q5. `get_queries(dialect="starrocks", platform_version="3.3.15")`
also omits Q2. Without a version the StarRocks preview includes Q2.

These are SQL renderings, not a list of platforms that can load the data and
run the benchmark. See [Vector Search platform support](../../../benchmarks/vector-search.md#platform-support).

### get_all_queries(dialect=None, platform_version=None)

<span id="benchbox.vector_search.VectorSearch.get_all_queries"></span>

`get_all_queries()` accepts the same arguments and returns the same mapping as `get_queries()`.

### validate_query_result(query_id, rows)

<span id="benchbox.vector_search.VectorSearch.validate_query_result"></span>

`validate_query_result(query_id, rows) -> None` checks the structure of rows that a query returned, for use after you execute a query yourself. It does not check which vectors were returned.

| Name | Type | Default | Meaning |
| --- | --- | --- | --- |
| `query_id` | `str` | required | `"Q1"` to `"Q6"`. |
| `rows` | sequence of sequences | required | Rows as `(id, metric)`: the id and the similarity or distance. |

It passes when there are at most as many rows as the query's limit (10 for `Q1`, `Q2`, `Q3` and `Q5`, 100 for `Q4`, 20 for `Q6`), each row has exactly two columns, the ids are unique, every metric is a finite number, and the metrics are descending (ascending for `Q2`). An empty list passes.

Raises `ValueError` otherwise, for example `Q1 similarity results are not descending`, `Q1 returned duplicate id 3` or `Unknown vector-search query: Q9`.

## Inherited members

Every other member comes from `BaseBenchmark`: platform runs (`run_with_platform`), logging, `output_dir`, `scale_factor` and the loading configuration. See [Base Benchmark API](../base.md).
