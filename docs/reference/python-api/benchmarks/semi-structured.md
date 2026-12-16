---
tags: [reference, python-api, semi-structured, experimental]
---

# Semi-Structured Benchmark API

Python API reference for the experimental Semi-Structured benchmark.

Semi-Structured compares Parquet VARIANT layouts, JSON text and typed nested columns on identical synthetic events. It has one table, `events`, and 20 queries (SS01 to SS20), plus SS21 for the domain profiles. For the design, the layouts and the walkthroughs, see the [Semi-Structured benchmark page](../../../benchmarks/semi-structured.md).

> [!WARNING]
> This API is experimental. Names, options and result fields can change between releases.

## `benchbox.SemiStructured`

Creates a Semi-Structured benchmark. `generate_data()` writes verified Parquet files in the chosen layout. The class has three further workflows: `run_writes()`, `read_external()` and `run_documents()`.

**Import:** `from benchbox import SemiStructured` · **Extras:** `duckdb`

### Parameters

| Name | Type | Default | Meaning |
| --- | --- | --- | --- |
| `scale_factor` | `float` | `0.01` | Event count scale. One million events per unit, so 0.01 gives 10,000 events. The range that applies when the benchmark is run is in [Scale factors](../../../benchmarks/index.md#scale-factors). |
| `output_dir` | `str`, `Path` or `None` | `None` | Directory for the generated files. When `None`, the directory is `benchmark_runs/datagen/semi_structured_<sf token>` under the current directory, or under `$BENCHBOX_OUTPUT_DIR/datagen` when that variable is set. The files go in a subdirectory named by a hash of the settings, so different settings never overwrite each other. Must be a local path. |
| `layout` | `str` | `"envelope"` | Storage layout: `unshredded`, `envelope`, `deep`, `mixed`, `json` or `struct`. |
| `codec` | `str` | `"zstd"` | Parquet compression: `zstd`, `snappy` or `uncompressed`. |
| `row_group_size` | `int` | `65536` | Requested rows per Parquet row group. The minimum is 2048. |
| `clustered` | `bool` | `False` | Sort the files by predicate bucket. |
| `events` | mapping or `None` | `None` | Event generator settings. See the keys below. |
| `force_regenerate` | `bool` | `False` | Rewrite the files even when valid files from an earlier run exist. |
| `**kwargs` | keyword arguments | none | `verbose` (`bool` or `int`) and `quiet` (`bool`) set the log level. Other keywords are stored as attributes and are not validated. |

The `events` mapping takes these keys. Any key you leave out takes its default. The number of events comes from `scale_factor`, so `events` cannot set it.

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `seed` | `int` | `42` | Seed of the event generator. |
| `profile` | `str` | `"events"` | Event domain: `events`, `read`, `write`, `telemetry`, `clickstream`, `metadata` or `ai`. A domain profile adds fields and the query SS21. |
| `sparsity` | `float` | `0.1` | Probability that an event has `payload.text`. From 0 to 1. |
| `drift` | `float` | `0.01` | Probability that `payload.amount` is not a number. From 0 to 1. |
| `depth` | `int` | `4` | Depth of the `payload.nested` object. At least 1. |
| `vocabulary` | `int` | `100` | Number of dynamic attribute keys. At least 1. |
| `kinds` | `int` | `10` | Number of event types. At least 1. |
| `evolution` | `bool` | `False` | Add new fields to the second half of the events. |
| `selectivity` | `float` | `0.01` | Fraction of events the paired filters select. From 0 to 1. |

The constructor creates no files. Data is written by `generate_data()`.

### Returns

A `SemiStructured` instance. It subclasses `BaseBenchmark`; see [Base Benchmark API](../base.md) for the shared interface.

### Raises

- `ScaleFactorOutOfRangeError` when `scale_factor` is outside the supported range, or is 1 or more and not a whole number.
- `ValueError` when `layout` or `codec` is not one of the listed values, or `row_group_size` is below 2048: `Invalid Parquet layout, codec or row group size (minimum 2048)`.
- `ValueError` when an `events` value is out of range, for example `Unknown event profile: 'nope'`.
- `TypeError` when `events` has a key that is not in the table above.

### Example

```python
from benchbox import SemiStructured

workload = SemiStructured(
    scale_factor=0.01,
    output_dir="semi_structured_data",
    layout="deep",
    codec="zstd",
    row_group_size=4096,
    events={"seed": 7, "profile": "telemetry", "sparsity": 0.2},
)
files = workload.generate_data()
print([path.name for path in files])
print(len(workload.get_queries()))
print(workload.get_schema()["events"]["columns"][1]["type"])
```

Output:

```text
['events.parquet']
21
VARIANT
```

Invalid settings are refused when the object is built:

```python
from benchbox import SemiStructured

for arguments in ({"layout": "parquet"}, {"row_group_size": 1024}, {"events": {"profile": "nope"}}):
    try:
        SemiStructured(**arguments)
    except ValueError as error:
        print(error)
```

Output:

```text
Invalid Parquet layout, codec or row group size (minimum 2048)
Invalid Parquet layout, codec or row group size (minimum 2048)
Unknown event profile: 'nope'
```

## Methods

### `generate_data()`

`generate_data() -> list[Path]` writes the Parquet files for the chosen layout under `output_dir`, with a manifest. It returns the file paths. `benchmark.tables["events"]` holds the same paths.

The `mixed` layout writes several files, some unshredded and some deep. Files from an earlier run with the same settings are verified and reused, unless `force_regenerate=True`.

### `run_writes()`

`run_writes() -> dict[str, dict]` measures how costly it is to write the events into each layout. It uses temporary targets in the data directory and reopens every output to verify it. It takes no arguments and uses the benchmark's `codec` and `row_group_size`.

The result has one entry for each step: `ndjson_to_native`, `native_to_unshredded`, `native_to_shredded`, `shredded_to_shredded`, `new_shredding_layout_rewrite`, `heterogeneous_append`, `parquet_to_native_checkpoint` and `nested_update`. Each entry has `duration_seconds`, `rows`, `rows_per_second`, `input_bytes`, `logical_bytes`, `output_bytes`, `compression_ratio`, `write_amplification`, `write_amplification_basis`, `durability`, `physical_layout` and `post_write_buffer_memory_bytes`.

Write amplification is output file size divided by input size. It is not device I/O. The memory figure is a sample taken after the write, not peak usage.

Raises `ValueError` when the benchmark has no events, or when DuckDB is 1.x: `The write suite needs DuckDB 2.x to verify unshredded output`.

```python
from benchbox import SemiStructured

workload = SemiStructured(layout="mixed", events={"profile": "write", "seed": 42})
files = workload.generate_data()
write_metrics = workload.run_writes()
print(len(files), sorted(write_metrics))
```

Output:

```text
2 ['heterogeneous_append', 'native_to_shredded', 'native_to_unshredded', 'ndjson_to_native', 'nested_update', 'new_shredding_layout_rewrite', 'parquet_to_native_checkpoint', 'shredded_to_shredded']
```

### `read_external(engine, query_ids=None, *, threads=1, iterations=3, warmup_iterations=1)`

`read_external(...) -> BenchmarkResults` reads the original Parquet files with a Spark 4 or DataFusion VARIANT reader. It verifies the files first, checks every answer against the event oracle and times each query through fetching its rows.

| Name | Type | Default | Meaning |
| --- | --- | --- | --- |
| `engine` | `str` | required | `"spark"` or `"datafusion"`. |
| `query_ids` | sequence of `str` or `None` | `None` | Queries to run. `None` means every query the engine supports on this layout. |
| `threads` | `int` | `1` | Thread count. Use the same count for every engine you compare. |
| `iterations` | `int` | `3` | Measured iterations of every query. At least 1. |
| `warmup_iterations` | `int` | `1` | Warm-up iterations before the measured ones. Not negative. |

The reader counts the events once before it times the queries. Both readers run SS01 to SS20 through one canonical `variant_get` query set. The result records the engine version, the cache policy, `unsupported_queries` and the validated queries.

Spark needs PySpark 4 and a compatible JDK. DataFusion needs the optional reader built from `bindings/datafusion_variant` in a BenchBox checkout, with Rust 1.95 or later: `uv pip install ./bindings/datafusion_variant`. The reader is built on [datafusion-variant](https://github.com/datafusion-contrib/datafusion-variant) (Apache-2.0).

Raises:

- `ValueError` when the layout is `json` or `struct`: `This reader requires a physical Parquet VARIANT`.
- `ValueError` for an unknown engine, an empty `query_ids`, a query the engine cannot run, `iterations` below 1 or a negative `warmup_iterations`.
- `ValueError` when `engine="datafusion"` and the layout is `mixed`. The binding cannot combine VARIANT columns from files with different physical shredding, and the error names that gap.
- `RuntimeError` when PySpark 4 or the DataFusion reader is missing or has the wrong version. There is no fallback to JSON or to a different engine.

```python
from benchbox import SemiStructured

workload = SemiStructured(scale_factor=0.01, layout="mixed", events={"seed": 42})
workload.generate_data()
try:
    workload.read_external("datafusion", threads=2)
except ValueError as error:
    print(error)
```

Output:

```text
datafusion cannot run any query on this layout: the binding cannot combine Variant columns from several files: UNION ALL of files with different physical shredding fails (Binary versus BinaryView Variant storage)
```

### `run_documents(adapter, connection, *, enabled=False, table="semi_structured_events", table_format=None)`

`run_documents(...) -> DocumentSuiteResult` loads the events into a native document column on another platform and runs SS01 to SS03 there. It verifies the original files, stages the logical events, loads them in batches and checks the three answers against the event oracle.

| Name | Type | Default | Meaning |
| --- | --- | --- | --- |
| `adapter` | platform adapter | required | An object with a `platform_name`. |
| `connection` | connection | required | A live connection to a provisioned test platform. |
| `enabled` | `bool` | `False` | Must be `True`. The call refuses to run otherwise. |
| `table` | `str` | `"semi_structured_events"` | New table to create. A simple lowercase identifier of up to 63 characters. |
| `table_format` | `str` or `None` | `None` | `"delta"` or `"iceberg"`. Spark needs one of them. Databricks accepts only `"delta"`. Other platforms accept none. |

The platforms are Snowflake, Databricks, Spark, Doris, ClickHouse, PostgreSQL, Redshift and BigQuery. The last four are document comparisons, not Parquet VARIANT readers. The returned `DocumentSuiteResult` has `capability`, `row_count`, `rows`, `query_seconds` and `load_seconds`.

Execution can incur charges and leaves the table for inspection. A failed PostgreSQL load rolls back and leaves no table. On the other platforms a partial load remains.

Raises `DocumentCapabilityError` (a `ValueError`) when `enabled` is not `True` or the platform has no native document integration.

> [!WARNING]
> SQL generation alone does not establish runtime support. `compile_document_sql(platform, *, table="semi_structured_events", table_format=None)` in `benchbox.core.semi_structured.documents` returns the generated statements without running them. A generated statement does not show that the platform runs it.

## `benchbox.core.semi_structured.report.build_comparison_report`

`build_comparison_report(baseline, candidate) -> dict` compares two exported result dictionaries of runs on `semi_structured` and returns matched per-query ratios, the fixed-mix ratio and storage and ingest views.

**Import:** `from benchbox.core.semi_structured.report import build_comparison_report`

| Name | Type | Meaning |
| --- | --- | --- |
| `baseline` | mapping | The parsed result JSON of the baseline run. |
| `candidate` | mapping | The parsed result JSON of the candidate run. |

The two runs must match in profile, seed, row count, event hash, thread count, cache policy, drift, scale factor, test type, timing method and fetch mode, and their measurements and result evidence must match query by query. They may differ in one axis only: `layout`, `codec`, `row_group_size`, `clustered` or `table_mode`. Two readers of identical files differ in `platform`, and the report then requires external tables.

The returned dictionary has these keys:

| Key | Content |
| --- | --- |
| `changed_axis` | The axis that differs: `layout`, `codec`, `row_group_size`, `clustered`, `table_mode`, `platform`, or `repeat` when nothing changed. |
| `baseline_layout`, `candidate_layout` | The layouts of the two runs. |
| `baseline_table_mode`, `candidate_table_mode` | `native` or `external` for each run. |
| `fixed_mix` | `baseline_seconds`, `candidate_seconds` and `baseline_over_candidate`, or `None` when either run has no complete validated mix. |
| `per_query` | For every validated query: `baseline_seconds`, `candidate_seconds`, `baseline_over_candidate` and `native_ingest_break_even`. |
| `native_ingest_break_even` | Setup seconds of each side, a `status` and the number of mixes (`payback_mixes`) a native import needs to pay back. |
| `storage_efficiency` | Bytes per row for each run and `candidate_over_baseline`. |
| `projection_reconstruction` | The SS08 (`projection`) and SS17 (`reconstruction`) entries. |
| `optimizer` | The SS19 (`flat`) and SS20 (`materialized_preprojection`) entries and `flat_over_materialized`. |
| `type_drift` | The SS15 entry. |
| `flexibility` | The SS16 (`presence`) and SS18 (`dynamic_keys`) entries. |
| `shredding` | The SS09 (`bucket`) and SS10 (`mirror`) entries, `mirror_over_bucket` and the promoted paths of each source. |

A ratio is `baseline_over_candidate`: above 1 means the candidate took less time than the baseline.

Raises `ValueError` when either result is not a valid `semi_structured` result, when the runs differ in more than one axis or in a field that must match, or when their measurement evidence does not match.

```python
import json
from pathlib import Path

from benchbox.core.semi_structured.report import build_comparison_report

baseline = json.loads(Path("envelope.json").read_text())
candidate = json.loads(Path("unshredded.json").read_text())

report = build_comparison_report(baseline, candidate)
print(report["changed_axis"])
print(report["fixed_mix"]["baseline_over_candidate"])
for query_id, row in report["per_query"].items():
    print(query_id, row["baseline_over_candidate"])
```

The `envelope.json` and `unshredded.json` files are the result files of two `benchbox run` commands that differ only in `layout`. The [benchmark page](../../../benchmarks/semi-structured.md#walkthrough-compare-two-layouts) shows both commands.

## Inherited members

`run_with_platform`, `run_benchmark`, `output_dir`, `scale_factor` and every other member come from `BaseBenchmark`. See [Base Benchmark API](../base.md) for what they do. `get_queries()` and `get_query()` return DuckDB SQL for the chosen layout. They return nothing for another dialect.
