---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: designing-new-benchmarks
post_number: 3
requires_release: 0.6.1
hold: "Publication withheld until v0.6.1 with SF 1+ measurements"
type: architecture-design
tags: [benchbox, methodology, parquet, variant, duckdb, spark, datafusion, semi-structured]
meta_description: "BenchBox's experimental semi_structured benchmark turns Ramona C. Truta's Parquet VARIANT study into a repeatable run with checked answers and recorded layouts."
---

# Parquet VARIANT benchmark, built on Ramona C. Truta's study

BenchBox's experimental `semi_structured` benchmark turns Ramona C. Truta's Parquet VARIANT study into a repeatable suite with oracle-checked answers, recorded physical layouts, and three engines reading identical bytes.[^pr5073]

**TL;DR**: Shipped experimentally in BenchBox 0.6.0 (with scale-1 measurements targeted for 0.6.1), `semi_structured` checks all 20 queries against an oracle, logs shredded layout metadata in result JSON, and runs DuckDB, Spark 4, and DataFusion over identical Parquet files.

---

Event data (logs, webhooks, telemetry, social feeds) arrives as nested JSON whose fields drift over time. You can store it as JSON text, flatten it into typed columns, or write Parquet VARIANT: a binary type that keeps nested structure while optionally promoting chosen fields into typed subcolumns (shredding). Which layout wins depends on the writer and the reader.

## Hold bytes, threads, and answers constant first

In December 2026, Ramona C. Truta published [Measuring Parquet Variant Across DataFusion and DuckDB](https://ramonactruta.substack.com/p/measuring-parquet-variant-across)[^truta] using her open-source harness [sqlbenchdag](https://github.com/rctruta/sql-benchmarks-dagster) (Apache-2.0), running six experiments over 1,000,000 real Bluesky events on DuckDB 1.5 and 2.0 alongside DataFusion with [datafusion-variant](https://github.com/datafusion-contrib/datafusion-variant) (Apache-2.0).

She varied four controls that decide any VARIANT result:

- **Shredding depth**: unshredded, a five-field envelope, and a deeper layout promoting sparse nested fields.
- **Codec and row-group size**: uncompressed, Snappy, and Zstd, from small row groups up to one per file.
- **Write cost**: producing shredded files and re-shredding files that are already shredded.
- **Storage mode**: DuckDB scanning external Parquet versus reading its own internal storage.

Both engines read identical bytes under the same thread budget and timing boundary and verified matching answers. Several results contradicted a first-principles reading of the spec, tying shredding gains to whether the reader pushes field access into Parquet subcolumns.

The shredding layouts, sweeps, write suite, and same-bytes controls come from Truta's study. The synthetic event generator and 20 queries are BenchBox's own; Truta did not review or endorse this benchmark.

## Check answers and layout before comparing times

| Control | What it prevents |
| --- | --- |
| **Oracle-checked answers** (SS01-SS20) | Scores projection, filtering, aggregation, missing/null keys, mixed types, dynamic keys, and whole-document serialization against an independent oracle. |
| **Recorded physical layout** | Covers four VARIANT layouts (`unshredded`, `envelope`, `deep`, `mixed`) plus two controls (`json` text and typed `struct`, which runs 17 of 20 queries, omitting SS15-SS17). Result JSON logs file hashes, writer, shredded paths, storage mode, threads, and DuckDB import metadata. |
| **Complete-run scoring only** | `fixed_mix_seconds` sums one median per query across SS01-SS20; any missing, failed, unvalidated, or duplicate query withholds the score. |
| **Diagnostic query pairs** | SS09 vs SS10 (shredded vs unshredded field); SS08 vs SS17 (field projection vs full JSON rebuild); SS19 vs SS20 (flat distinct count vs CTE pre-extraction). |
| **Three readers on identical bytes** | DuckDB writes and queries the files; `read_external()` runs the 20 `variant_get` queries over the exact same Parquet bytes on PySpark 4.2.0 (all four VARIANT layouts) and optional DataFusion 56.0.0 (`unshredded`, `envelope`, and `deep`; DataFusion raises `ValueError` on `mixed`) against the same oracle. |
| **Write suite** (`run_writes()`) | Times parsing, serialization, shredding, re-shredding, native import, append, layout rewrite, and nested updates so read speed is never quoted without write cost. |

## Run two layouts and diff their result JSON

Install DuckDB 2.x (required for the controlled Parquet writer), then run two layouts at scale 0.01 (10,000 synthetic events) using separate `--output` directories (or `--force all`) so each layout gets a fresh database:

```bash
benchbox run --platform duckdb --benchmark semi_structured --scale 0.01 \
  --phases generate,load,power --table-mode external \
  --benchmark-option layout=envelope --seed 42 \
  --output ./runs/ss-envelope --non-interactive

benchbox run --platform duckdb --benchmark semi_structured --scale 0.01 \
  --phases generate,load,power --table-mode external \
  --benchmark-option layout=unshredded --seed 42 --force all \
  --output ./runs/ss-unshredded --non-interactive
```

Add `--table-mode native` to import and checkpoint before querying, or `--queries SS09,SS10` to isolate the shredding pair. Copy the two emitted result files from `./runs/ss-envelope/results/` and `./runs/ss-unshredded/results/` to `envelope.json` and `unshredded.json`, then compare them:

```python
import json
from pathlib import Path
from benchbox.core.semi_structured.report import build_comparison_report

baseline = json.loads(Path("envelope.json").read_text())
candidate = json.loads(Path("unshredded.json").read_text())

report = build_comparison_report(baseline, candidate)
print(report["changed_axis"], report["fixed_mix"]["baseline_over_candidate"])
for query_id, row in report["per_query"].items():
    print(query_id, row["baseline_over_candidate"])
```

`build_comparison_report` raises a `ValueError` if more than one axis differs (`layout`, `codec`, `row_group_size`, `clustered`, or `table_mode`) or if seed, threads, or cache policy mismatch. It reports `fixed_mix` (`None` if either run missed any query) and `native_ingest_break_even` when comparing external against native mode.

Use scale 0.01 to verify the pipeline; use scale 1 (1,000,000 events) with fixed seed, threads, cache policy, and repetitions for timing comparisons (see the [semi-structured benchmark guide](../benchmarks/semi-structured.md)).

## Check four current limits before testing

- **Experimental**: events, queries, options, and result fields may change between releases.
- **Synthetic events**: events are synthetic and modeled on Bluesky rather than identical to its live schema; real Bluesky replay is planned for a later release.
- **Optional DataFusion reader and DuckDB 1.5**: the optional in-process `datafusion-variant` reader requires DataFusion 56.0.0 and Rust 1.95 (separate from BenchBox's standard DataFusion 55.0.0 adapter); it validates all 20 queries on `unshredded`, `envelope`, and `deep`, and raises `ValueError` on `mixed` (PySpark 4.2.0 validates all four VARIANT layouts). DuckDB 1.5 cannot reliably disable automatic shredding, so use DuckDB 2.x.
- **Document-platform SQL coverage**: through the BenchBox SQLGlot fork ([benchbox-sqlglot#246](https://github.com/BenchBox-dev/benchbox-sqlglot/pull/246)), BenchBox generates native document SQL for Snowflake, Databricks, Spark, Doris, ClickHouse, PostgreSQL, Redshift, and BigQuery covering setup, a probe, and SS01-SS03 (not the complete 20-query workload). Those queries have not yet been executed on provisioned platforms, and the last four target native document columns rather than Parquet VARIANT.

For measured DataFusion and DuckDB timings today, read Truta's study and published result archives.[^truta]

---

## References

[^truta]: [Measuring Parquet Variant Across DataFusion and DuckDB](https://ramonactruta.substack.com/p/measuring-parquet-variant-across) - Ramona C. Truta, published December 10, 2026; harness: [sqlbenchdag](https://github.com/rctruta/sql-benchmarks-dagster)
[^pr5073]: [BenchBox pull request 5073](https://github.com/BenchBox-dev/BenchBox/pull/5073) - Add the experimental `semi_structured` Parquet VARIANT benchmark
