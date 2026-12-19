---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: building-benchbox
post_number: 28
requires_release: 0.6.1
hold: "Publication withheld until v0.6.1 with SF 1+ measurements"
type: architecture-design
tags: benchbox, methodology, parquet, variant, duckdb, spark, datafusion, semi-structured
meta_description: "BenchBox's experimental semi_structured benchmark turns Ramona C. Truta's Parquet VARIANT study into a repeatable run with checked answers and recorded layouts."
---

# Parquet VARIANT benchmark, built on Ramona C. Truta's study

> Turning a careful Parquet VARIANT study into a repeatable BenchBox benchmark with oracle-checked answers, recorded layouts, and three engines reading the same bytes.

**TL;DR**: Ramona C. Truta measured Parquet VARIANT across DataFusion and DuckDB with her `sqlbenchdag` harness, holding bytes, threads, and answers constant. BenchBox 0.6.0 adds an experimental `semi_structured` benchmark following her design[^pr5073]: every query is checked against an independent oracle, the physical layout is recorded in the result JSON, and `fixed_mix_seconds` scores only complete runs. Spark 4 and DataFusion read the same Parquet files as DuckDB. Events are synthetic, DataFusion cannot yet read the `mixed` layout, and SQL for eight document platforms is generated but not executed. This post reports no timings because smoke runs are not results.

---

Event data (logs, webhooks, telemetry, social feeds) arrives as nested JSON whose fields drift over time. You can store it as JSON text, flatten it into typed columns, or write it as Parquet VARIANT: a binary column type that keeps nested structure while optionally promoting chosen fields into typed subcolumns (shredding).

Which choice wins depends on how the file was written and which engine reads it. Rather than designing a benchmark from scratch, BenchBox builds on a study that already got the experimental controls right.

## The inspiration: a study that held the bytes constant

In December 2026, Ramona C. Truta published [Measuring Parquet Variant Across DataFusion and DuckDB](https://ramonactruta.substack.com/p/measuring-parquet-variant-across)[^truta]. She pointed her open-source harness, [sqlbenchdag](https://github.com/rctruta/sql-benchmarks-dagster) (Apache-2.0), at 1,000,000 real Bluesky events and ran six experiments on single-node engines, using [datafusion-variant](https://github.com/datafusion-contrib/datafusion-variant) (Apache-2.0) on DataFusion alongside DuckDB 1.5 and 2.0.

She varied the four controls that decide a VARIANT result:

- **Shredding depth:** unshredded, a five-field envelope, and a deeper layout promoting sparse nested fields.
- **Codec and row-group size:** uncompressed, Snappy, and Zstandard, with row groups from small batches up to one per file.
- **Write cost:** the cost of producing shredded files, including re-shredding files that are already shredded.
- **Storage mode:** DuckDB scanning external Parquet versus reading its own native storage.

She kept the comparison fair: both engines read identical bytes with the same thread budget and timing boundary, returned identical answers, and were checked so the writer did not handicap either reader. Several outcomes contradicted a first-principles reading of the spec, tying shredding's payoff to whether the reader pushes field access down into Parquet subcolumns.

A VARIANT timing means little without its layout, reader, and storage mode. Her study provides the measured numbers and conclusions; read her page for those results.

To draw the credit line cleanly: the shredding layouts, codec and row-group sweeps, write suite, external-versus-native DuckDB comparison, and same-bytes, same-answers controls come from her work. The synthetic events and 20 queries are BenchBox's own, with envelope keys modeled on the Bluesky events she measured. Truta did not review or endorse this benchmark, and any mistake in it is ours.

## What BenchBox added, and why

A study proves what happened once; a benchmark makes the same method cheap for anyone to rerun. Each piece below closes one way a VARIANT comparison goes wrong:

- **Oracle-checked answers.** Twenty scored queries (SS01 to SS20) test projection, filtering, aggregation, missing and null keys, mixed types, dynamic keys, and whole-document serialization. An independent oracle computes the expected answer for every seeded query, preventing a fast engine from scoring on wrong rows.
- **Recorded physical layout.** Four VARIANT layouts (`unshredded`, `envelope`, `deep`, and `mixed`, which combines unshredded and deep files) sit beside two non-VARIANT controls (`json` text and typed `struct` columns; typed structs support only the layout-applicable subset of queries rather than the full 20-query VARIANT mix). The result JSON records file hashes, the writer, which paths were physically shredded, storage mode, and thread count, plus native segment metadata after import so a run labeled "shredded" cannot silently rely on unshredded storage.
- **Complete-run scoring only.** `fixed_mix_seconds` sums one measured median for each of SS01 to SS20. Any missing, failed, unvalidated, or duplicate query withholds the score completely; warm-ups and the optional domain query SS21 never count.
- **Diagnostic query pairs.** SS09 and SS10 select the same events through an envelope-promoted field versus an unpromoted one, isolating shredding. SS08 and SS17 contrast field projection with whole-document reconstruction. SS19 and SS20 run the same distinct count flat and through a materialized pre-projection, exposing optimizer differences.
- **Three readers on the same files.** DuckDB writes and queries the files, and `read_external()` runs the same 20 canonical `variant_get` queries on Spark 4 and DataFusion (via an optional in-process `datafusion-variant` binding requiring DataFusion 56.0.0, separate from BenchBox's standard DataFusion 55.0.0 adapter) over the identical Parquet bytes, checked against the same oracle. Truta intentionally scoped her single-node study without Spark; this adds it as a third reader.
- **Write suite.** `run_writes()` times parsing, serialization, shredding, re-shredding, native import, append, layout rewrite, and nested updates, reopening each output to verify it so read speed is never quoted without write cost.

## Try it: one command, then two layouts

Install DuckDB 2.x, which has the controlled Parquet writer that every layout needs. This run generates 10,000 synthetic events and scans their files directly:

```bash
benchbox run --platform duckdb --benchmark semi_structured --scale 0.01 \
  --phases generate,load,power --table-mode external \
  --benchmark-option layout=envelope --seed 42 --non-interactive
```

The run prints the path of its result JSON. The `benchmark.semi_structured` block in it holds the evidence described above. Add `--table-mode native` to import the same files and checkpoint before querying, and `--queries SS09,SS10` to run the paired filters alone.

To compare two layouts, run the same command twice and change only the layout. `--force datagen` regenerates the data and removes the database from the earlier run, because the benchmark refuses to reuse one.

```bash
benchbox run --platform duckdb --benchmark semi_structured --scale 0.01 \
  --phases generate,load,power --table-mode external \
  --benchmark-option layout=envelope --seed 42 --force datagen --non-interactive
```

```bash
benchbox run --platform duckdb --benchmark semi_structured --scale 0.01 \
  --phases generate,load,power --table-mode external \
  --benchmark-option layout=unshredded --seed 42 --force datagen --non-interactive
```

Point the snippet below at the two result JSON files printed by those runs (shown here copied to `envelope.json` and `unshredded.json`) and pass both dictionaries to `build_comparison_report`:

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

`changed_axis` names the one setting that differs, here `layout`. The report accepts a change in one of `layout`, `codec`, `row_group_size`, `clustered` or `table_mode`, and it raises a `ValueError` rather than compare runs that differ in more than one axis, or that used different events, threads or cache policy. `per_query` holds a matched entry for each validated query, and a `baseline_over_candidate` ratio above 1 means the candidate took less time. `fixed_mix` is `None` when either run lacks a complete, validated mix. When one side is a native import, `native_ingest_break_even` reports how many mixes or executions the import needs to pay back its setup.

A smoke run at scale 0.01 checks that the pipeline works. It is not a speed ranking. For a comparison, use scale 1 (one million events) and keep the seed, the threads, the cache policy and the repetitions fixed. Then read the result along the axes the benchmark was built for: SS09 against SS10 for what shredding changes, SS08 against SS17 for projection against reconstruction, and the native import payback for when ingesting the files into DuckDB is worth it. The [benchmark page](../benchmarks/semi-structured.md) walks through the codec and row-group sweeps, the three-reader comparison and the write suite.

## Where it stops

- **Experimental.** The events, queries, options and result fields can change between releases. The benchmark changes no existing benchmark and no TPC score.
- **Synthetic events.** The generator produces the events. Bluesky data is postponed, so the benchmark measures the shape of such events and not a real stream.
- **DataFusion and the mixed layout.** The binding cannot combine VARIANT columns from files with different physical shredding, so `read_external("datafusion")` raises a `ValueError` that names the gap. We tested PySpark 4.2.0 and DataFusion 56.0.0: Spark validates all 20 queries on the four VARIANT layouts, and DataFusion validates all 20 on the single-file `unshredded`, `envelope` and `deep` layouts.
- **DuckDB 1.5.** It cannot reliably disable automatic shredding, so it cannot write `unshredded` or `mixed` or run the write suite.
- **Document-platform SQL is generated, not run.** Through the BenchBox SQLGlot fork's native document rewrite ([benchbox-sqlglot#246](https://github.com/BenchBox-dev/benchbox-sqlglot/pull/246)), BenchBox generates SQL for Snowflake, Databricks, Spark, Doris, ClickHouse, PostgreSQL, Redshift and BigQuery that reads the document column natively. That SQL has not been run on those platforms, and the last four are document comparisons, not Parquet VARIANT readers.
- **No performance claims.** This post reports none. A run counts as a result when it is complete, validated and recorded with its layout evidence.

## What is next

Next up: a real-data profile starting with the Bluesky events from Truta's study so synthetic and live streams can be compared on identical queries, executing the generated document SQL on provisioned platforms, adding DataFusion `mixed`-layout support once the binding handles mixed shredding across files, and publishing complete scale-1+ runs on named hardware with their layout evidence.

`semi_structured` ships in BenchBox 0.6.0. If you run it and a layout or reader surprises you, [open an issue](https://github.com/BenchBox-dev/BenchBox/issues) with your result JSON. For measured DataFusion and DuckDB numbers today, read Truta's study and her sealed capsules.

[^truta]: [Measuring Parquet Variant Across DataFusion and DuckDB](https://ramonactruta.substack.com/p/measuring-parquet-variant-across) - Ramona C. Truta, published December 10, 2026; harness: [sqlbenchdag](https://github.com/rctruta/sql-benchmarks-dagster)
[^pr5073]: [BenchBox pull request 5073](https://github.com/BenchBox-dev/BenchBox/pull/5073) - Add the experimental `semi_structured` Parquet VARIANT benchmark
