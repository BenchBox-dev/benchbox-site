---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: building-benchbox
post_number: 28
requires_release: 0.6.1
hold: "Publication withheld until v0.6.1 with SF 1+ measurements"
type: architecture-design
tags: [benchbox, methodology, parquet, variant, duckdb, spark, datafusion, semi-structured]
meta_description: "BenchBox's experimental semi_structured benchmark turns Ramona C. Truta's Parquet VARIANT study into a repeatable run with checked answers and recorded layouts."
---

# Parquet VARIANT benchmark, built on Ramona C. Truta's study

> BenchBox's `semi_structured` benchmark turns Ramona C. Truta's Parquet VARIANT study into a repeatable run with oracle-checked answers, recorded layouts, and three engines reading the same bytes.

**TL;DR**: Building on Ramona C. Truta's Parquet VARIANT study, BenchBox's experimental `semi_structured` benchmark (introduced in 0.6.0, with full scale-1 measurements targeted for 0.6.1) checks all 20 queries against an oracle, records the physical layout in result JSON, and runs DuckDB, Spark 4, and DataFusion over identical Parquet files.[^pr5073]

---

Event data (logs, webhooks, telemetry, social feeds) arrives as nested JSON whose fields drift over time. You can store it as JSON text, flatten it into typed columns, or write it as Parquet VARIANT: a binary column type that keeps nested structure while optionally promoting chosen fields into typed subcolumns (shredding).

Which layout wins depends on how the file was written and which engine reads it. Rather than designing a benchmark from scratch, BenchBox builds on a study that already got the experimental controls right.

## Hold bytes, threads, and answers constant first

In December 2026, Ramona C. Truta published [Measuring Parquet Variant Across DataFusion and DuckDB](https://ramonactruta.substack.com/p/measuring-parquet-variant-across)[^truta]. Using her open-source harness [sqlbenchdag](https://github.com/rctruta/sql-benchmarks-dagster) (Apache-2.0), she ran six experiments over 1,000,000 real Bluesky events on DuckDB 1.5 and 2.0 alongside DataFusion with [datafusion-variant](https://github.com/datafusion-contrib/datafusion-variant) (Apache-2.0).

She varied four controls that decide any VARIANT result:

- **Shredding depth**: unshredded, a five-field envelope, and a deeper layout promoting sparse nested fields.
- **Codec and row-group size**: uncompressed, Snappy, and Zstd, from small row groups up to one per file.
- **Write cost**: producing shredded files and re-shredding files that are already shredded.
- **Storage mode**: DuckDB scanning external Parquet versus reading its own internal storage.

Both engines read identical bytes under the same thread budget and timing boundary, returned identical answers, and verified that the writer did not handicap either reader. Several results contradicted a first-principles reading of the spec, tying shredding gains to whether the reader pushes field access into Parquet subcolumns.

The shredding layouts, codec and row-group sweeps, write suite, external-versus-native DuckDB comparison, and same-bytes controls come from Truta's study. The synthetic event generator and 20 queries are BenchBox's own; Truta did not review or endorse this benchmark, and any mistake in it is ours.

## Close six failure modes in VARIANT benchmarks

A one-off study proves what happened once; a benchmark makes the method repeatable. Each control below prevents a specific benchmarking failure:

| Control | What it prevents |
| --- | --- |
| **Oracle-checked answers** (SS01-SS20) | Scores projection, filtering, aggregation, missing/null keys, mixed types, dynamic keys, and whole-document serialization against an independent oracle so a fast engine cannot win on wrong rows. |
| **Recorded physical layout** | Covers four VARIANT layouts (`unshredded`, `envelope`, `deep`, `mixed`) plus two controls (`json` text and typed `struct`, which runs 17 of 20 queries, omitting SS15-SS17). Result JSON logs file hashes, writer, physically shredded paths, storage mode, threads, and DuckDB's internal storage metadata after import. |
| **Complete-run scoring only** | `fixed_mix_seconds` sums one median per query across SS01-SS20; any missing, failed, unvalidated, or duplicate query withholds the score (warm-ups and optional SS21 never count). |
| **Diagnostic query pairs** | SS09 vs SS10 contrasts a shredded top-level field against an unshredded one; SS08 vs SS17 contrasts field projection against rebuilding the full JSON event; SS19 vs SS20 contrasts a flat distinct count against a pre-extracted column in a CTE. |
| **Three readers on identical bytes** | DuckDB writes and queries the files, while `read_external()` runs the 20 standard `variant_get` queries on Spark 4 and DataFusion over the exact same Parquet bytes against the same oracle. |
| **Write suite** (`run_writes()`) | Times parsing, serialization, shredding, re-shredding, native import, append, layout rewrite, and nested updates, reopening outputs to verify them so read speed is never quoted without write cost. |

*(Note: DataFusion VARIANT reading uses an optional in-process `datafusion-variant` binding requiring DataFusion 56.0.0, separate from BenchBox's standard DataFusion 55.0.0 adapter.)*

## Run two layouts and diff their result JSON

Install DuckDB 2.x (required for the controlled Parquet writer), then run two layouts at scale 0.01 (10,000 synthetic events) to verify the pipeline end to end. Pass `--force datagen` on the second run so BenchBox regenerates the files and removes the earlier database:

```bash
$ benchbox run --platform duckdb --benchmark semi_structured --scale 0.01 \
    --phases generate,load,power --table-mode external \
    --benchmark-option layout=envelope --seed 42 --non-interactive

$ benchbox run --platform duckdb --benchmark semi_structured --scale 0.01 \
    --phases generate,load,power --table-mode external \
    --benchmark-option layout=unshredded --seed 42 --force datagen --non-interactive
```

Each run prints its result JSON path (containing `benchmark.semi_structured`). Add `--table-mode native` to import and checkpoint before querying, or `--queries SS09,SS10` to isolate the shredding pair.

Copy the two result paths to `envelope.json` and `unshredded.json` and pass them to `build_comparison_report`:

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

`build_comparison_report` raises a `ValueError` if more than one axis differs (`layout`, `codec`, `row_group_size`, `clustered`, or `table_mode`) or if seed, threads, or cache policy mismatch:

- **`changed_axis`**: names the single setting that differs (here `layout`).
- **`per_query`**: matched entries per validated query (`baseline_over_candidate > 1` means the candidate finished faster).
- **`fixed_mix`**: complete-mix speedup (`None` if either run missed or failed any query).
- **`native_ingest_break_even`**: when comparing external vs native mode, reports how many query mixes native import needs to repay its load time.

Use scale 0.01 to verify the pipeline; use scale 1 (1,000,000 events) with fixed seed, threads, cache policy, and repetitions for timing comparisons. See the [semi-structured benchmark guide](../benchmarks/semi-structured.md) for codec sweeps, row-group sweeps, three-reader runs, and the write suite.

## Check four current limits before testing

- **Experimental**: events, queries, options, and result fields may change between releases.
- **Synthetic events**: events are generated to match Bluesky's schema; real Bluesky replay is planned for a later release.
- **DataFusion `mixed` layout and DuckDB 1.5**: DataFusion 56.0.0 validates all 20 queries on `unshredded`, `envelope`, and `deep`, but `read_external("datafusion")` raises a `ValueError` on `mixed` (PySpark 4.2.0 validates all four VARIANT layouts). DuckDB 1.5 cannot reliably disable automatic shredding, so use DuckDB 2.x.
- **Unexecuted document-platform SQL**: through the BenchBox SQLGlot fork ([benchbox-sqlglot#246](https://github.com/BenchBox-dev/benchbox-sqlglot/pull/246)), BenchBox generates native document SQL for Snowflake, Databricks, Spark, Doris, ClickHouse, PostgreSQL, Redshift, and BigQuery. Those queries have not yet been executed on provisioned platforms, and the last four compare native document columns rather than Parquet VARIANT readers.

## Follow the path to scale-1 measurements

`semi_structured` shipped experimentally in BenchBox 0.6.0, with scale-1+ measurements targeted for 0.6.1. Next steps include:

- Adding a real Bluesky event profile so synthetic and live streams run on identical queries
- Executing generated document SQL on provisioned platforms and enabling DataFusion `mixed`-layout reads
- Publishing complete scale-1+ timings on named hardware with full layout evidence

If a layout or reader surprises you, [open an issue](https://github.com/BenchBox-dev/BenchBox/issues) with your result JSON. For measured DataFusion and DuckDB timings today, read Truta's study and her published result archives.[^truta]

[^truta]: [Measuring Parquet Variant Across DataFusion and DuckDB](https://ramonactruta.substack.com/p/measuring-parquet-variant-across) - Ramona C. Truta, published December 10, 2026; harness: [sqlbenchdag](https://github.com/rctruta/sql-benchmarks-dagster)
[^pr5073]: [BenchBox pull request 5073](https://github.com/BenchBox-dev/BenchBox/pull/5073) - Add the experimental `semi_structured` Parquet VARIANT benchmark
