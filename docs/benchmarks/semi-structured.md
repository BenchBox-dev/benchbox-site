---
tags: [advanced, concept, semi-structured, experimental]
---

<!-- Copyright 2026 Joe Harris / BenchBox Project. Licensed under the MIT License. -->

# Semi-Structured Benchmark

> **CLI name:** `semi_structured` - use `benchbox run --benchmark semi_structured`
>
> **Python API:** [Semi-Structured Benchmark API](../reference/python-api/benchmarks/semi-structured.md)

## Overview

The Semi-Structured benchmark compares ways to store and query nested events. It runs the same synthetic events through Parquet VARIANT files with different shredding layouts, through JSON text, and through typed nested columns. It checks every query answer against an independent oracle, records the layout that was actually written, and reports a fixed-mix score only when a run is complete.

> [!WARNING]
> This benchmark is experimental. Its events, queries, options and result fields can change between releases. It changes no existing benchmark and no TPC score.

Use it to ask questions like these:

- What does shredding a field change for queries that read it, and for queries that do not?
- What does the codec or the row-group size change?
- What does importing the files into a native DuckDB table cost, and when does it pay back?
- Do DuckDB, Spark and DataFusion agree on the same bytes?

## Credit

This benchmark follows Ramona C. Truta's study [Measuring Parquet Variant Across DataFusion and DuckDB](https://ramonactruta.substack.com/p/measuring-parquet-variant-across). She measured it with her [sqlbenchdag](https://github.com/rctruta/sql-benchmarks-dagster) harness (Apache-2.0). The shredding layouts, the codec and row-group sweeps, the write measurements, the external-versus-native DuckDB comparison and the same-bytes, same-answers fairness controls come from that work.

The DataFusion reader is built on [datafusion-variant](https://github.com/datafusion-contrib/datafusion-variant) (Apache-2.0).

The events and the queries are BenchBox's own. Their envelope keys mirror the Bluesky events she measured.

## Key Features

- **Six layouts** - Four Parquet VARIANT layouts plus JSON text and typed nested column controls
- **20 queries** - SS01 to SS20 form the scored mix. SS21 is an optional domain query
- **Oracle-checked answers** - A query that disagrees with the event oracle fails the run
- **Physical evidence** - The result records the files, the writer, the shredded paths and the row groups
- **One fixed-mix score** - `fixed_mix_seconds`, only for complete, validated runs
- **Three readers on the same files** - DuckDB, Spark 4 and DataFusion
- **A write suite** - Parse, shredding, re-shredding, native import, append, rewrite and nested update

## Status and requirements

| Item | Value |
| --- | --- |
| Support status | `experimental` |
| Queries | 20 (SS01 to SS20), plus SS21 for the domain profiles |
| DataFrame mode | Not supported. SQL only |
| Scale factor | Standard values 0.01, 0.1, 1, 10 and 100. See [Scale factors](index.md#scale-factors) |
| Events | 1,000,000 at scale 1. 10,000 at the default scale 0.01 |
| Platform | DuckDB runs the benchmark. Spark 4 and DataFusion read the files through `read_external()` |
| Install | `pip install "benchbox[duckdb]"` |

Use DuckDB 2.x. Only 2.x has the controlled Parquet writer that writes every layout. See [the troubleshooting walkthrough](#walkthrough-troubleshooting) for DuckDB 1.5.

## Events and profiles

Each event is one row. The `events` table has two columns: `event_id` (`BIGINT`) and `data`, which holds the whole event. The type of `data` depends on the layout: `VARIANT`, `VARCHAR` for JSON text, or a `STRUCT`.

An event has these fields:

| Field | Meaning |
| --- | --- |
| `kind` | Event type, `kind_0` and up. Most events are `kind_0` |
| `user_id` | User id. Most events come from a small set of users |
| `time_us` | Event time in microseconds |
| `region` | `us`, `eu` or `apac` |
| `bucket` | Predicate bucket. Bucket 0 holds the events the paired filters select |
| `payload` | Nested object with `mirror` (a copy of `bucket`), `cid`, `nested` (code values to the configured depth), `items` (an array of `qty` objects), `amount` and optional `text`, `coupon` and `revision` |
| `attributes` | Object with one dynamic key, `attr_<n>`, and an integer value |

The envelope is the five fields `kind`, `user_id`, `time_us`, `region` and `bucket`. Some events carry deliberate hazards: `amount` is sometimes a string, `coupon` is sometimes missing and sometimes an explicit null, and `text` is present only on a fraction of events.

The `profile` option picks the event domain. The default is `events`. The other profiles are `read`, `write`, `telemetry`, `clickstream`, `metadata` and `ai`. A domain profile adds nested domain fields to the payload and adds the query SS21. The `write` profile also makes the text and the item arrays longer.

These options shape the events. Change one at a time when you study an effect.

| Option | Default | Meaning |
| --- | --- | --- |
| `seed` | `42` | Seed of the event generator |
| `profile` | `events` | Event domain and the extra query |
| `sparsity` | `0.1` | Fraction of events that contain `payload.text` |
| `drift` | `0.01` | Fraction of events whose `amount` is not a number |
| `depth` | `4` | Depth of the `payload.nested` object |
| `vocabulary` | `100` | Number of dynamic attribute keys |
| `kinds` | `10` | Number of event types |
| `evolution` | `false` | Add new fields to the second half of the stream |
| `selectivity` | `0.01` | Fraction of events the paired filters select |

## Layouts

The `layout` option picks how the events are stored. The default is `envelope`.

| Layout | What is stored |
| --- | --- |
| `unshredded` | Parquet VARIANT with no shredding. Every field sits inside the variant value |
| `envelope` | Parquet VARIANT with the five envelope fields shredded into typed columns |
| `deep` | The envelope plus the sparse text field and one nested code shredded |
| `mixed` | Several files: some `unshredded`, some `deep` |
| `json` | A JSON text column. A control, not a VARIANT |
| `struct` | Typed nested columns. A control, not a VARIANT |

The `json` and `struct` layouts are controls. They hold the same events without the VARIANT format. The `struct` layout leaves out SS15, SS16 and SS17, because converting the events to typed columns loses mixed types, the difference between missing and null, and the full document.

> [!NOTE]
> A shredded source does not imply shredded native storage. After a native import, check the native segment metadata that the result records separately.

## Storage and research options

| Option | Default | Meaning |
| --- | --- | --- |
| `codec` | `zstd` | Parquet compression: `zstd`, `snappy` or `uncompressed` |
| `row_group_size` | `65536` | Requested rows per Parquet row group. The minimum is 2048 |
| `clustered` | `false` | Sort the files by predicate bucket |

Compare row-group sizes from 16,384 through 1,048,576 rows, and check the actual row-group count (`row_groups`) in the result. A small scale can fit in a single group, whatever the requested size.

Use `profile` to study a domain. Use `evolution=true` to add fields halfway through the stream. Vary `drift`, `sparsity`, `selectivity`, `depth`, `vocabulary` or `kinds` one at a time.

## Queries

SS01 to SS20 are the scored mix. SS21 exists only for the domain profiles and never counts toward the score.

| Query | What it reads |
| --- | --- |
| SS01 | Event count per kind |
| SS02 | Distinct users per kind |
| SS03 | Events per hour |
| SS04 | The three users with the earliest first event |
| SS05 | Time span per user, widest three |
| SS06 | Count and total length of the sparse `payload.text` |
| SS07 | Filter on `bucket`, a promoted field, then `payload.cid` |
| SS08 | Projection of the five envelope fields through a materialized step |
| SS09 | Paired filter on `bucket`, which the envelope promotes |
| SS10 | Paired filter on `payload.mirror`, the same events through a residual field |
| SS11 | Count of `payload.cid` and sum of `payload.mirror` |
| SS12 | Count and sum of the deep `payload.nested.code` |
| SS13 | Unnest of `payload.items` and sum of `qty` |
| SS14 | Join of `region` to a small dimension |
| SS15 | Type drift in `payload.amount`: numbers, non-numbers and their sum |
| SS16 | Presence: missing key, explicit null or value in `payload.coupon` |
| SS17 | Serialization of whole documents |
| SS18 | Enumeration of the dynamic keys in `attributes` and the sum of their values |
| SS19 | Distinct users, flat |
| SS20 | The same distinct users through a materialized pre-projection |
| SS21 | One domain value summed per kind. Only for the profiles `read`, `write`, `telemetry`, `clickstream`, `metadata` and `ai` |

SS09 and SS10 are a pair. They select the same events, one through a field the envelope promotes and one through a field it does not. SS19 and SS20 are a pair too, for optimizer behavior. SS08 and SS17 compare projection with reconstruction. The comparison report groups these pairs.

SS17 serializes whole documents. SS18 enumerates dynamic keys and sums their values. On the VARIANT path it converts only the attributes object to JSON to do so.

## Fixed-mix scoring

`fixed_mix_seconds` is the sum of one measured median for each of SS01 to SS20. These rules apply:

- A run gets a score only when all 20 queries have measurements.
- A missing, failed, unvalidated or duplicated measurement gives no score.
- SS21 and warm-ups do not count.
- A query that skips validation does not count as measured.

The score exists to compare complete runs on one fixed set of queries. Do not read a smoke run as a speed ranking. At scale 0.01 the data is small, and external setup counts the rows once before the timed queries, so neither mode measures cold storage.

## Recorded gaps

- **DataFusion and the mixed layout.** DataFusion validates all 20 queries on the `unshredded`, `envelope`, `deep` and `mixed` layouts. On `mixed`, the files store the column differently, so DataFusion converts some of them while it reads. The query times include that conversion.
- **Synthetic events only.** The events are synthetic. The benchmark does not read real event streams. The envelope keys mirror the Bluesky events in the original study, and the values are generated.
- **DuckDB 1.5.** DuckDB 1.5 cannot reliably turn off automatic shredding. It cannot write `unshredded` or `mixed`, and it cannot run the write suite.
- **Partial runs.** A reader that skips some queries lists them in `unsupported_queries` in the result.

## Running the benchmark

This run generates 10,000 synthetic events and scans their files directly. It needs DuckDB 2.x.

```bash
benchbox run --platform duckdb --benchmark semi_structured --scale 0.01 \
  --phases generate,load,power --table-mode external \
  --benchmark-option layout=envelope --seed 42 --non-interactive
```

Use `--table-mode native` to import the same files and checkpoint before querying. External setup counts the rows. Use `--queries SS09,SS10` to run the paired promoted and residual filters alone.

Pass each option once with `--benchmark-option`. Repeat the flag for more than one option, for example `--benchmark-option codec=snappy --benchmark-option row_group_size=16384`.

For a standard comparison, use scale 1, which generates 1,000,000 events. Keep the seed, the event options, the threads, the cache policy and the number of repetitions fixed.

Each run writes a result JSON file and prints its path. The `benchmark.semi_structured` block in that file records the files and their hashes, the writer, the physical paths, the storage mode, the thread count, the validated queries, the setup costs and `fixed_mix_seconds`.

> [!IMPORTANT]
> A run needs a fresh database. A database left by an earlier run fails with `Semi-Structured requires a fresh database to prove the input layout`. Add `--force datagen` to rerun, or give each layout its own `--output` directory.

To start from Python, use the [smoke run script](https://github.com/BenchBox-dev/BenchBox/blob/68d34f02f0127a89ad070bef1c0a18cae1cc50d5/examples/getting_started/local/duckdb_semi_structured.py) or the [layout comparison script](https://github.com/BenchBox-dev/BenchBox/blob/68d34f02f0127a89ad070bef1c0a18cae1cc50d5/examples/getting_started/local/duckdb_semi_structured_layouts.py).

## Walkthrough: compare two layouts

This walkthrough compares `envelope` with `unshredded`. Both runs use the same seed and the same settings, so the layout is the only change.

**1. Run the baseline.** `--force datagen` regenerates the data and deletes the database from any earlier run.

```bash
benchbox run --platform duckdb --benchmark semi_structured --scale 0.01 \
  --phases generate,load,power --table-mode external \
  --benchmark-option layout=envelope --seed 42 --force datagen --non-interactive
```

**2. Run the candidate.** Change only the layout.

```bash
benchbox run --platform duckdb --benchmark semi_structured --scale 0.01 \
  --phases generate,load,power --table-mode external \
  --benchmark-option layout=unshredded --seed 42 --force datagen --non-interactive
```

Each run prints the path of its result JSON. Copy the two paths into the next step.

**3. Build the report.** `build_comparison_report(baseline, candidate)` takes the two exported result dictionaries.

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

**4. Read the report.**

- `changed_axis` names the one setting that differs: `layout` here. The report accepts a change in one of `layout`, `codec`, `row_group_size`, `clustered` or `table_mode`. It reports `repeat` when nothing changed, and `platform` for two readers of identical files.
- `per_query` holds a matched entry for every validated query: `baseline_seconds`, `candidate_seconds` and `baseline_over_candidate`. Each is the median of the measured iterations. A ratio above 1 means the candidate took less time than the baseline. A ratio below 1 means it took more.
- `fixed_mix` holds the same three fields for the whole mix. It is `None` when either run lacks a complete, validated mix.
- The paired views `shredding` (SS09 against SS10), `projection_reconstruction` (SS08 against SS17), `optimizer` (SS19 against SS20), `type_drift` (SS15) and `flexibility` (SS16 and SS18) reuse the per-query entries.
- `storage_efficiency` compares bytes per row. `native_ingest_break_even` reports how many mixes or executions a native import needs to pay back its setup. It reports `not_native` when both runs are external.

The report raises `ValueError` rather than compare runs that differ in more than one axis, in profile, seed, row count, event hashes, threads, cache policy, drift, scale factor, timing method or fetch mode, or whose query measurements or result evidence do not match.

## Walkthrough: DuckDB, Spark and DataFusion

`read_external()` reads the original Parquet files with Spark 4 or DataFusion. Both run SS01 to SS20 through one canonical `variant_get` query set and check every answer against the same oracle as DuckDB.

**1. Generate the files and read them with each engine.** Keep the thread count and the iteration count the same for every engine. Export each result to JSON so that you can compare it.

```python
from benchbox import SemiStructured
from benchbox.core.results.exporter import ResultExporter

workload = SemiStructured(scale_factor=0.01, layout="envelope", events={"seed": 42})
workload.generate_data()
exporter = ResultExporter(output_dir="external_results")
for engine in ("spark", "datafusion"):
    result = workload.read_external(engine, threads=2, iterations=3)
    print(engine, exporter.export_result(result)["json"])
```

Spark needs PySpark 4 and a compatible JDK. DataFusion needs the optional reader. See [the troubleshooting walkthrough](#walkthrough-troubleshooting).

**2. Run DuckDB on the same files.** Use an external table, the same thread count and the same iteration settings. The same `seed`, layout and storage options select the same files.

```bash
benchbox run --platform duckdb --benchmark semi_structured --scale 0.01 \
  --phases generate,load,power --table-mode external \
  --benchmark-option layout=envelope --seed 42 \
  --platform-option threads=2 --force datagen --non-interactive
```

**3. Compare the results.** Check these fields in each result JSON before you compare any timing:

| Field | What it tells you |
| --- | --- |
| `benchmark.semi_structured.sha256` and `logical_sha256` | Whether the engines read identical files and identical events |
| `benchmark.semi_structured.threads` | Whether the thread counts match |
| `benchmark.semi_structured.cache_policy` | The same setup rule: count the events once, then time the queries |
| `benchmark.semi_structured.table_mode` | `external` for every engine |
| `platform.name` and `platform.version` | The engine and reader versions that ran |
| `benchmark.semi_structured.validated_queries` | Which queries matched the oracle |
| `benchmark.semi_structured.unsupported_queries` | Which queries the engine skipped |
| `benchmark.semi_structured.fixed_mix_seconds` | The score. Present only when the engine validated all 20 queries |
| `queries` | One entry per query and iteration, with `ms`, `iter` and `run_type`. Warm-ups have `run_type` `warmup` |

Then let the report match the queries for you. Two readers of identical files give `changed_axis` `platform`.

```python
import json
from pathlib import Path

from benchbox.core.semi_structured.report import build_comparison_report

duckdb = json.loads(Path("duckdb.json").read_text())
spark = json.loads(Path("spark.json").read_text())

report = build_comparison_report(duckdb, spark)
print(report["changed_axis"], report["fixed_mix"] is not None)
```

Read the ratios as in the layout walkthrough: `baseline_over_candidate` above 1 means the candidate engine took less time. The report refuses runs with different files, thread counts, cache policies or measurement evidence, and it needs external tables on both sides.

Each reader counts the events once before it times the queries, times each query through fetching its rows, and runs one warm-up and three measured iterations by default. Pass `warmup_iterations=` and `iterations=` to change them. A missing engine or an unsupported query is an error. There is no fallback to JSON or to a different engine.

Tested with PySpark 4.2.0 and DataFusion 56.0.0 with `datafusion-variant` 56.0.0. Spark validates all 20 queries on the `unshredded`, `envelope`, `deep` and `mixed` layouts. DataFusion validates all 20 on the same four layouts.

## Walkthrough: troubleshooting

**DuckDB 1.5 versus 2.x.** Use DuckDB 2.x for the controlled Parquet writer. DuckDB 1.5 cannot reliably turn off automatic shredding. It cannot write `unshredded` or `mixed` and it cannot run the write suite. On 1.5, SS16 inspects the projected payload as JSON to tell missing keys from explicit nulls. Upgrade with `pip install --upgrade "duckdb>=2"`.

**Fresh databases per layout.** A run refuses a database that an earlier run left. The error is `Semi-Structured requires a fresh database to prove the input layout`. Rerun with `--force datagen`, or point each layout at its own `--output` directory. Never reuse a database from another layout.

**Spark JDK selection.** The Spark reader uses local PySpark 4 and needs a JDK that PySpark supports: Java 22 or older. When the system Java is newer, BenchBox looks for a compatible JDK and uses it for the run. If it finds none, it stops and asks you to install Java 17 or 21 and set `JAVA_HOME`. If Spark cannot bind its local address, set `SPARK_LOCAL_IP=127.0.0.1`. A PySpark version that does not match the Spark runtime is refused.

**Building the Rust reader.** DataFusion reads VARIANT through an optional in-process reader. Build it from a BenchBox checkout with Rust 1.95 or later:

```bash
uv pip install ./bindings/datafusion_variant
```

This command makes a release build. Debug builds of the reader fail. Rebuild a reader that you installed for BenchBox 0.6.1 or earlier, because it cannot read the `mixed` layout.

Stock DataFusion is unchanged. The reader needs DataFusion 56.0.0. A missing reader raises `Install the optional binding from bindings/datafusion_variant`, and a reader built for another DataFusion version asks you to rebuild it.

**The mixed layout fails in DataFusion.** A reader built from BenchBox 0.6.1 or earlier cannot read it. Build the reader again from your current checkout.

## Write suite

`run_writes()` measures the cost of getting events into each layout. It uses temporary targets and reopens every output to verify it. It needs DuckDB 2.x and returns one entry for each of these steps:

| Step | What it measures |
| --- | --- |
| `ndjson_to_native` | Parse and import events into a native DuckDB table |
| `native_to_unshredded` | Write the native table to unshredded Parquet |
| `native_to_shredded` | Write the native table to envelope-shredded Parquet |
| `shredded_to_shredded` | Rewrite shredded Parquet to the same shredding |
| `new_shredding_layout_rewrite` | Rewrite shredded Parquet to the `deep` shredding |
| `heterogeneous_append` | Append late events with a different shape |
| `parquet_to_native_checkpoint` | Import Parquet into a native table and checkpoint |
| `nested_update` | Update one nested value in a native table |

Write amplification is output file size divided by input size. It is not device I/O. The memory figure is a sample taken after the write, not peak usage.

## Document-platform SQL

`compile_document_sql` in `benchbox.core.semi_structured.documents` generates SQL for document columns on other platforms. It reads and parses the document column natively on each platform. Each platform gets the create statement, a probe query and SS01 to SS03.

| Platform | Document type | Kind |
| --- | --- | --- |
| Snowflake | `VARIANT` | VARIANT |
| Databricks | `VARIANT` on Delta | VARIANT |
| Spark | `VARIANT` on Delta or Iceberg v3 | VARIANT |
| Doris | `VARIANT` | VARIANT |
| ClickHouse | `JSON` | Document comparison |
| PostgreSQL | `JSONB` | Document comparison |
| Redshift | `SUPER` | Document comparison |
| BigQuery | `JSON` | Document comparison |

The last four are document comparisons. They are not Parquet VARIANT readers.

```python
from benchbox.core.semi_structured.documents import compile_document_sql

sql = compile_document_sql("postgresql", table="new_events")
print(list(sql))
print(sql["SS01"])
```

> [!WARNING]
> SQL generation alone does not establish runtime support. A generated statement says what BenchBox would send. It does not say the platform runs it, or returns the right answers.

`run_documents(adapter, connection, enabled=True, table="new_events")` executes the suite. Call it only on a provisioned test connection with permission to create a new table. Pass `table_format="delta"` or `"iceberg"` for Spark. Execution can incur charges and leaves the table for inspection. A failed PostgreSQL load rolls back and leaves no table. On the other platforms a partial load remains. The suite checks SS01 to SS03 against the oracle.

## Related documentation

- [Semi-Structured Benchmark API](../reference/python-api/benchmarks/semi-structured.md) - Python reference
- [Experimental benchmarks](benchbox-experimental.md) - What experimental means
- [Benchmark support status](support-status.md) - Evidence behind each status
- [DuckDB platform guide](../platforms/duckdb.md) - DuckDB settings and platform options

## External resources

- [Measuring Parquet Variant Across DataFusion and DuckDB](https://ramonactruta.substack.com/p/measuring-parquet-variant-across) - The study this benchmark follows
- [sqlbenchdag](https://github.com/rctruta/sql-benchmarks-dagster) - Her measurement harness
- [datafusion-variant](https://github.com/datafusion-contrib/datafusion-variant) - The VARIANT functions the DataFusion reader builds on
