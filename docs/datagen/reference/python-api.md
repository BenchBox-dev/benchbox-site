---
tags: [reference, data]
---

# benchbox-datagen Python API

Import the public API with `import benchbox_datagen as dg`. For installation, see
[Getting started](../getting-started.md). For workflows and benchmark-specific
scale factors, schemas, and file conventions, see
[Generating data](../generating-data.md) and the [generator catalog](../generators/index.md).

## Streaming tables

```python
generate_table(benchmark, table, scale_factor, part=1, parts=1, seed=None, options=None)
```

Returns a `TableStream` for one table or one part of it. `benchmark` and `table`
are strings, `scale_factor` is a float, and `part` and `parts` are integers with
`1 <= part <= parts`. The part number is one-based. Use `parts=1` for a table
that does not split. Stream one batch at a time to avoid holding the entire
table in memory. SSB `lineorder`
can take longer to yield the first batch of later parts because the generator
must advance past the preceding parts.

`TableStream` is returned by `generate_table`, not constructed directly. Its
`__arrow_c_stream__(requested_schema=None)` method hands the Arrow stream to a
compatible consumer via a PyCapsule; an optional requested Arrow schema is passed
through to the Arrow reader. Use a fresh stream if you need to read it again.
PyArrow is needed for this example, not for the native file writers:

```python
import benchbox_datagen as dg
import pyarrow as pa

stream = dg.generate_table("tpch", "lineitem", 0.01, part=2, parts=4)
reader = pa.RecordBatchReader.from_stream(stream)
for batch in reader:
    print(batch.num_rows)
```

Unknown benchmarks and tables, unsupported scales, invalid part numbers, and
invalid generator options raise `ValueError`. For `generate_table` and
`write_tables`, a seed is an unsigned 64-bit integer. Seeded generators default
to 42 when `seed=None`; unseeded generators reject an explicit seed.

### Generator options

`options` is a dictionary with string keys. Use the same options for generation
and for any metadata calls that describe the result. `None` and `{}` both use
the benchmark's defaults. Unknown options, wrong value types, out-of-range
values, and nonempty options for other table generators raise `ValueError`.

| Benchmark | Options and defaults |
| --- | --- |
| `vector_search` | `dimensions`: integer from 1 to 1,048,576, default 128. Changes both vector columns and the `vectors` count, but not the count of `vector_queries`. |
| `tsbs_devops` | `num_hosts`: positive integer, default `max(10, floor(100 * scale_factor))`. `duration_days`: 1–36,500, default 2. `interval_seconds`: 1 through the duration in seconds, default 10. `start_time`: ISO 8601 string or `datetime`, default `2024-01-01 00:00:00`; timezone offsets are ignored. The full timestamp series must fit in years 1–9999. |
| `tpch_skew` | `preset`: `none`, `light`, `moderate`, `heavy`, `extreme`, or `realistic`. With no options the default is `moderate`. With overrides but no preset, the starting point is the unskewed custom configuration, with `skew_factor=0.5`, `distribution_type="zipfian"`, attribute and join skew enabled, and temporal skew disabled. |

For `tpch_skew`, individual options override the preset. `distribution_type`
accepts `zipfian`, `normal`, `exponential`, and `uniform`. The Boolean switches
are `enable_attribute_skew`, `enable_join_skew`, `enable_temporal_skew`, and
`enable_hot_periods`. The numeric options are:

- `skew_factor`, `customer_nation_skew`, `customer_segment_skew`,
  `supplier_nation_skew`, `supplier_region_skew`, `part_brand_skew`,
  `part_type_skew`, and `part_container_skew`.
- `order_priority_skew`, `order_status_skew`, `shipmode_skew`, `returnflag_skew`,
  `customer_order_skew`, `part_popularity_skew`, `supplier_volume_skew`, and
  `partsupp_skew`.
- `lineitem_per_order_skew`, `order_date_skew`, `order_recency_skew`,
  `ship_date_seasonality`, `hot_period_intensity`, `concentration_start`, and
  `concentration_end`.

Numeric values must be in `[0, 1]`, and `concentration_start` must not exceed
`concentration_end`. Some legacy fields are accepted but do not change the data:
`skew_factor`, `supplier_region_skew`, `order_status_skew`, `partsupp_skew`,
`lineitem_per_order_skew`, `order_recency_skew`, `enable_hot_periods`,
`hot_period_intensity`, `concentration_start`, and `concentration_end`.

## Writing files

See [output formats](../output-formats.md), [physical layout](../data-layout.md),
[distributed generation](../distributed-generation.md) and [refresh sets](refresh-sets.md) for worked examples.

### `FileStat`

The writers return a list of read-only `FileStat` records, not paths alone.
These objects are not constructed directly.

| Attribute | Type | Meaning |
| --- | --- | --- |
| `table` | `str` | Logical table name or generator-specific file label. |
| `path` | `str` | Output path, including the supplied output directory. |
| `rows` | `int` | Rows in the file, or lines for source files such as TPC-DI. |
| `bytes` | `int` | Encoded size, including compression when used. |
| `layout_hash` | `str \| None` | Digest of the applied table layout, if any. |

### `write_tables`

```python
write_tables(
    benchmark, scale_factor, output_dir, format="parquet", compression=None,
    threads=None, parts=1, seed=None, options=None, tables=None, part=None, layout=None,
)
```

Generates and encodes the selected tables on disk. `output_dir` accepts a string
or string-valued path-like object. `threads=None` uses the available CPUs;
an explicit count must be positive. `seed` and `options` work as for
`generate_table`. The result is `list[FileStat]` in benchmark table order.

- `format="parquet"` defaults to Snappy; supported codecs are `none`, `snappy`,
  `gzip`, and `zstd`.
- `format="tbl"` selects the benchmark's native delimited format, including
  its suffix and header conventions. It defaults to uncompressed. Set
  `compression="gzip"` or `compression="zstd"` to compress while writing,
  appending `.gz` or `.zst`. To set a level, pass
  `compression={"codec": "zstd", "level": 9}`. Gzip levels are 0–9 (default
  6); Zstandard defaults to 3 and accepts library-supported levels up to 22.
  Levels are not supported for Parquet or uncompressed output.
- `tables=None` writes all tables. A sequence of names selects a subset, matched
  case-insensitively; repeats are ignored. An empty selection or unknown table
  is rejected before output is written.
- `parts=1` writes one file per table under the default layout. With `parts > 1`,
  splittable tables use a one-based suffix, for example `lineitem.tbl.2`.
  `part=None` selects every part. Otherwise pass an integer or a nonempty
  sequence of distinct integers in `1..parts`, inclusive. An unsplittable table
  is written without a part suffix, only by a selection that includes part 1.
  Without a custom layout, selected files are identical to those from the full
  multipart write.

`layout` maps table names to dictionaries. Omitted or empty layouts leave
output unchanged and `layout_hash` as `None`. The supported write settings are:

| Key | Behavior |
| --- | --- |
| `sort` | Sequence of column names or `{"column": name, "direction": "asc", "nulls": "last"}` dictionaries. Defaults are ascending and nulls last; `desc` and `first` are also accepted. Applies to Parquet and delimited output. |
| `clustering` | Parquet only, mutually exclusive with `sort`. Pass `{"method": "zorder", "columns": [...]}` for 1–16 columns, or `"hilbert"` for 2–16. |
| `partition_by` | Sequence of names or `{"column": name, "transform": transform}` dictionaries. Transforms are `identity` (default), `year`, `month`, `day`, `hour`, `bucket(N)`, and `truncate(W)`. Requires `hive_partitioning=True`. |
| `hive_partitioning` | Defaults to `False`. When enabled, writes physical directories such as `<table>/<key>=<value>/part-00000.<ext>`. |
| `drop_partition_columns` | Defaults to `True` for Hive partitioning; drops identity partition columns from the files, not the directory names. |
| `max_open_files` | Optional positive integer for Hive partitioning. The Hive writer opens at most one output file at a time. |
| `parquet` | A dictionary supporting `row_group_rows`. Other recognized fields (`data_page_size_bytes`, `statistics`, `page_index`, `bloom_filters`, `column_encodings`, `dictionary_columns`) are reserved; non-default requests for them are rejected at write time. |

Sorting, clustering, and partitioning add work compared with the default
streaming write. The canonical layout and its digest are recorded in Parquet
metadata when a layout applies. Invalid settings raise `ValueError`, including
unsupported combinations such as Parquet layout options with delimited output.
Disk errors raise `OSError`; encoding failures raise `RuntimeError`.

```python
files = dg.write_tables(
    "tpch", 0.01, "out/tpch", format="tbl", compression="zstd",
    tables=["lineitem"], parts=4, part=[1, 3],
)
for file in files:
    print(file.path, file.rows, file.bytes)
```

### `write_refresh`

```python
write_refresh(benchmark, scale_factor, output_dir, sets=1, rng_seed=None)
```

Writes `sets` sequential refresh sets starting at set 1 and returns a
`list[FileStat]` for the files actually written. `sets` must be at least 1 and
`output_dir` accepts a string or path-like object. Only `tpch` and `tpcds` are
supported:

- TPC-H writes `orders.tbl.u<N>`, `lineitem.tbl.u<N>`, and `delete.<N>` per set.
  The scale must support a whole-number refresh stream: the base order count
  must be divisible by 100 and the set must have at least one order. TPC-H does
  not accept `rng_seed`.
- TPC-DS writes source and delete files, skipping files for tables with no
  rows in a set. Below scale 1, positive fractional scales are allowed. At or
  above 1, use `1`, `10`, `100`, `300`, `1000`, `3000`, `10000`, `30000`, or
  `100000`. `rng_seed` is a signed 32-bit integer, defaulting to `19620718`.

This generates rows and writes to disk. Unsupported requests raise
`ValueError` and filesystem failures raise `OSError`. A failed or cancelled
run removes newly created files, but does not restore overwritten files.

```python
refresh_files = dg.write_refresh("tpch", 0.01, "out/refresh", sets=2)
```

### `write_source_files`

```python
write_source_files(benchmark, scale_factor, output_dir, threads=None, options=None)
```

Returns `list[FileStat]`. `output_dir` accepts a string or path-like object.
An explicit `threads` value must be positive and does not change output content.
This writer is for `tpcdi` and `tpcds_obt` only; use `write_tables` for ordinary
table benchmarks.

- **`tpcdi`:** Requires a whole-number scale factor from 3 through `2**32 - 1`
  and takes no options. `threads=None` uses the available CPUs. Writes the
  476-file source tree, including the three batch
  directories, audit files, FINWIRE files, and generator report. `FileStat.table`
  is the file stem. Files are buffered in memory before they are written, so
  peak memory grows with scale. Scale 3 takes about 270 MiB on disk.
- **`tpcds_obt`:** Builds `tpcds_sales_returns_obt` directly from the TPC-DS
  generators, with one row per sales line, the matching return if any, and
  dimension attributes. It uses the TPC-DS table scale rules, including the
  minimum scale of `0.009`. It holds dimension tables in memory and writes data
  plus `tpcds_sales_returns_obt_manifest.json`. `threads=None` uses the available
  CPUs up to 8. Large Parquet outputs can be
  split across files. No input database or materialized TPC-DS files are needed.

TPC-DS one-big-table options:

| Key | Values and default |
| --- | --- |
| `dimension_mode` | `full` (715 columns, default) or `minimal` (424 columns). |
| `channels` | Sequence of case-insensitive channel names, without duplicates, in the requested output order. The default or an empty sequence selects `store`, `web`, then `catalog`. |
| `format` | `parquet` (default) or `dat` (pipe-delimited with no header, empty fields for nulls). |
| `compression` | `none`, `snappy` (default), `gzip`, or `zstd` for Parquet. |
| `discard_output` | `False` by default. `True` generates and encodes for measurement but writes no files; the returned data statistics are for the discarded output, and there is no manifest record. |

Invalid options, scales, or benchmarks raise `ValueError`. Filesystem errors
raise `OSError`; encoding or failed coverage checks raise `RuntimeError`. The
coverage check requires every item to sell and every day of 1998–2002 to have a
sale when using all channels, `full` mode, and scale 1 or higher.

```python
di_files = dg.write_source_files("tpcdi", 3, "out/tpcdi", threads=2)
obt_files = dg.write_source_files(
    "tpcds_obt", 0.01, "out/obt", options={"dimension_mode": "minimal"},
)
```

## Planning and inspecting generation

These functions do not write files. Unknown benchmarks and invalid scales,
options, or unsupported benchmark/function combinations raise `ValueError`.
Source-file benchmarks do not support the table metadata functions, apart from
TPC-DI counts through `row_counts`.

| Signature | Result and cost |
| --- | --- |
| `table_names(benchmark)` | `list[str]` in the benchmark's table order. A registry lookup; there is no scale argument. |
| `row_counts(benchmark, scale_factor, threads=None, options=None)` | `dict[str, int]` of exact output counts by table name. Most counts use the scale model; TPC-DS counts the six sales and returns tables by walking the generation streams. For `tpcdi`, it generates the source data to count lines by relative file path without writing it. `tpcds_obt` is unsupported. `threads=None` uses available CPUs; specify a positive integer to bound the workers used by the counting passes. |
| `table_scales(benchmark, scale_factor, options=None)` | `dict[str, dict[str, int]]` keyed by table, with `id_count` (the model's ID cardinality) and `source_rows` (generation input rows). Does not count generated output; for example, TPC-H `lineitem` has one source row per order. |
| `active_locations(benchmark, scale_factor)` | TPC-DS only. Returns `dict[str, int]` with `active_cities`, `active_counties`, and `active_states` used by the query scale model. Each is 1 below scale 1 where the scale is supported. Does not generate addresses. |
| `key_ranges(benchmark, scale_factor, options=None)` | `dict[str, dict[str, tuple[int, int]]]` keyed by table and integer key column, with inclusive `(min, max)` bounds. These are modeled key domains, not a scan or a promise that all integers occur. Returns only supported domains; for example, the TPC-DS returns tables have data-dependent keys and no entries. |
| `part_ranges(benchmark, scale_factor, parts, options=None)` | `dict[str, list[tuple[int, int]]]` of half-open `(start, end)` source-row ranges; list index 0 is part 1. Requires `parts >= 1`. Unsplittable tables have their whole range first and `(0, 0)` afterward. Plans without writing rows; the result has one entry per part per table. |
| `vector_search_vectors(scale_factor, dimensions)` | `int` count of the `vectors` table only, without generating embeddings. Both arguments are required. `dimensions` is an integer from 1 to 1,048,576. A scale factor must be positive and finite and yield a representable count. |

The vector count is `max(1, floor(1_000_000 * scale_factor * R(128) / R(dimensions)))`,
where `R` models the size of a delimited row. This keeps the modeled raw output
at about 1.34 GB per scale factor across dimensions. `vector_queries` always
has 100 rows.

```python
tables = dg.table_names("tpch")
counts = dg.row_counts("tpch", 10.0)
source_rows = dg.table_scales("tpch", 10.0)["lineitem"]["source_rows"]
locations = dg.active_locations("tpcds", 0.01)
item_keys = dg.key_ranges("tpcds", 10.0)["item"]["i_item_sk"]
first_part = dg.part_ranges("tpch", 1.0, parts=4)["lineitem"][0]
vectors = dg.vector_search_vectors(0.01, 768)
```

## Generating and ordering queries

See [query generation](query-generation.md) for caller-supplied inputs and [compatibility](compatibility.md) for reference-tool differences.

### `generate_query`

The two supported call forms take the query identifier as a string and the
contents of the template and distribution files, not their paths. This API
renders query text and parameters; it does not execute SQL or generate tables.

```python
generate_query(
    "tpch", query, template_text, distributions_text, scale_factor,
    seed=None, stream=None, default_params=False, *, permutation=None,
)
generate_query(
    "tpcds", query, template_text, distributions_text, scale_factor,
    seed=None, stream=None, default_params=False, *, dialect_text, parameters=None,
)
```

- **TPC-H:** Pass a query identifier from `"1"` to `"22"` (including the
  `"15a"` template variant), template text, and `dists.dss` text. Returns
  `(sql: str, params: list[str])`, with parameter values in substitution order.
  `default_params=True` uses the built-in qualification values; otherwise an
  explicit seed from `0` through `2147483646` is required. A seed of zero is
  rejected for queries 7 and 12. The scale factor must be finite and positive.
  `stream=None` uses stream number 0 for the `:s` substitution. The `permutation`
  argument must remain `None`; this function does not provide stream ordering.
- **TPC-DS:** Pass a query identifier from `"1"` to `"99"` (with a variant
  suffix when applicable), template text, `tpcds.idx` as bytes or text, and the
  required `dialect_text` string. Returns `(sql: str, params: dict[str, str],
  wrapped: bool)`; `wrapped` indicates that a unique-list draw cycled through
  its available values. `parameters` can be a sequence of `(name, value)` string pairs to
  replace `[NAME.n]` references before rendering. `default_params=True` and
  `permutation` are unsupported. `seed=None` means `19620718`; valid seeds
  are `0` through `2147483646`. `stream=None` uses the single-query output form.
  An explicit zero-based stream number runs all preceding streams as well, so
  later stream numbers cost more. The scale must be positive and at most
  `100000`, and integral at or above 1.

Invalid inputs or unsupported template expressions raise `ValueError`. The
TPC-DS caller supplies any replacement template needed for query 93 below
scale 1. For example, with the corresponding caller-supplied assets:

```python
from pathlib import Path

assets = Path("query-assets")
sql, values = dg.generate_query(
    "tpch", "1", (assets / "1.sql").read_text(),
    (assets / "dists.dss").read_text(), 1.0, seed=42,
)
template = (assets / "query1.tpl").read_text()
dialect = (assets / "netezza.tpl").read_text()
index = (assets / "tpcds.idx").read_bytes()
sql, values, wrapped = dg.generate_query(
    "tpcds", "1", template, index, 1.0, dialect_text=dialect,
)
```

### `generate_tpcds_streams`

```python
generate_tpcds_streams(
    templates, dialect_text, distributions, scale_factor, seed=None, streams=1, qualify=False,
)
```

Renders TPC-DS streams from a nonempty sequence of `(filename, template_text)`
string pairs, the dialect text, and `tpcds.idx` as bytes or text. Uses the same
seed and scale rules as TPC-DS `generate_query`. `streams` must be positive.
`qualify=False` uses the benchmark stream permutations; `True` follows the
supplied template order. Returns `(log, streams_list)`, with a generation log
string and a list of `(stream_number, statements)` pairs. Stream numbers start
at 0; each statement is `(filename, sql, parameters, wrapped)`, and `parameters`
is a list of `(name, value)` string pairs. This renders and retains all requested
queries and the log in memory. Invalid requests raise `ValueError`.

```python
log, streams = dg.generate_tpcds_streams(
    [("query1.tpl", template)], dialect, index, 1.0, streams=2,
)
```

### Draws and ordering

| Signature | Result and validation |
| --- | --- |
| `tsbs_query_draw(seed, query_id, dataset_hours, duration_hours, hosts, regions)` | `(hour_offset, host_index, region_index)`. Dataset and duration must be positive. |
| `nyctaxi_query_draw(seed, query_id, dataset_days, duration_days, zones)` | `(day_offset, zone_index)`. Duration must be positive; a zero-day dataset gives offset 0. |
| `tpcds_query_order(items, *, standard, seed, random_seed)` | `list[int]` with the input IDs reordered before variant expansion. `standard=True` and a non-`None` `seed` select BenchBox's deterministic swaps; otherwise the order matches `random.Random(random_seed).shuffle`. Items and integer seeds are signed 64-bit values. All arguments are required, including `seed` (which may be `None`). Does not mutate the input or the caller's random state. Does not affect DSQGEN stream order. |

The two draw helpers accept unsigned 64-bit seeds and sizes, and a string
`query_id`. They draw zero-based indices with an exclusive offset bound of
`max(1, dataset_size - query_duration)`, so a window at least as long as the
dataset starts at 0. Each effective draw bound, including entity counts, must
be in `1..2**63`, inclusive; invalid bounds or duration raise `ValueError`.
These are fixed-size draws, not data scans. Apply manual parameter overrides
*after* drawing so that an override does not shift the next draw.

```python
hour, host, region = dg.tsbs_query_draw(42, "cpu", 48, 2, 10, 3)
day, zone = dg.nyctaxi_query_draw(42, "trips", 30, 7, 265)
order = dg.tpcds_query_order([1, 2, 3], standard=False, seed=None, random_seed=42)
```

## Version and output compatibility

Use [output contracts](output-contracts.md) to check required cases and [reproducibility](../reproducibility.md) to compare actual files.

`__version__` is the installed Datagen package version as a string. It is not an
output contract ID. The contract functions read recorded digests and do not run
a generator. Contracts cover ordinary table benchmarks and both source-file
benchmarks. Benchmark arguments are matched case-insensitively; unknown names
raise `ValueError`.

| Signature | Result |
| --- | --- |
| `output_contract_manifest(benchmark)` | `dict[str, str]` mapping frozen case names to SHA-256 hex digests. Compare only the cases your application relies on; newly added cases do not invalidate existing ones. |
| `output_contract(benchmark)` | `str` aggregate digest for display or logging. It hashes case-name-sorted lines of `case`, tab, `digest`, and newline. Adding a case changes this ID even when the existing cases stay compatible. |
| `output_contracts()` | `dict[str, str]` of aggregate IDs by benchmark. |
| `released_output_contracts()` | `dict[str, dict[str, dict[str, str]]]`: released version → benchmark → case → digest. An absent case was not frozen in that release. |

Patch releases add cases without changing or removing existing ones; a changed
or missing case in a newer minor line should be checked against the consumer's
requirements.

```python
installed = dg.__version__
manifest = dg.output_contract_manifest("tpch")
contract_id = dg.output_contract("tpch")
all_ids = dg.output_contracts()
history = dg.released_output_contracts()
required = history["0.4.8"]["tpch"]
matches_release = all(manifest.get(case) == digest for case, digest in required.items())
```
