---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: building-benchbox
post_number: 28
requires_release: 0.6.0
type: architecture-design
tags: benchbox, methodology, parquet, variant, duckdb, spark, datafusion, semi-structured
meta_description: "BenchBox's experimental semi_structured benchmark turns Ramona C. Truta's Parquet VARIANT study into a repeatable run with checked answers and recorded layouts."
---

# A Parquet VARIANT benchmark, built on Ramona C. Truta's study

> Ramona C. Truta's study of Parquet VARIANT showed that the result depends on the layout, the codec, the row-group size, the storage mode and the reader. The new experimental `semi_structured` benchmark in BenchBox makes that method a run you can repeat on your own machine.

**TL;DR**: Truta measured Parquet VARIANT on DataFusion and DuckDB with her sqlbenchdag harness, holding the bytes, the thread budget and the answers constant. BenchBox 0.6.0 adds an experimental `semi_structured` benchmark that follows her design[^pr5073]. It checks every query answer against an independent oracle, records the layout that was written, and reports a fixed-mix score only for complete runs. Spark 4 and DataFusion read the same files as DuckDB. Events are synthetic, DataFusion cannot read the mixed layout, and the SQL for eight document platforms is generated but not run. This post has no timings: smoke-scale runs are not results.

---

## Introduction

Event data (logs, webhooks, telemetry, social feeds) arrives as nested JSON, and the fields in it change. You can keep it as JSON text, flatten it into typed columns, or store it as Parquet VARIANT, a column type that keeps the nested structure in a binary form and can promote chosen fields into typed subcolumns. That promotion is called shredding.

Which choice is cheaper depends on how the file was written and which engine reads it. The question this post answers is how to measure that fairly, and what BenchBox now offers for it. The benchmark builds on a study that did the careful part first.

## The inspiration: a study that held the bytes constant

In December 2026 Ramona C. Truta published [Measuring Parquet Variant Across DataFusion and DuckDB](https://ramonactruta.substack.com/p/measuring-parquet-variant-across)[^truta]. She pointed her open-source harness, [sqlbenchdag](https://github.com/rctruta/sql-benchmarks-dagster) (Apache-2.0), at 1,000,000 real Bluesky events and ran six experiments on single-node engines. The DataFusion reader in her study builds on [datafusion-variant](https://github.com/datafusion-contrib/datafusion-variant) (Apache-2.0), and the DuckDB side covers DuckDB 1.5 and 2.0.

She varied the variables that decide a VARIANT result:

- **Shredding depth.** Unshredded, a five-field envelope, and a deeper layout that also promotes sparse nested fields.
- **Codec and row-group size.** Uncompressed, Snappy and Zstandard, and row groups from small to one per file.
- **Write cost.** What shredding costs to produce, including re-shredding a file that is already shredded.
- **Storage mode.** DuckDB scanning external Parquet versus DuckDB reading its own native storage.

She also held the comparison fair. The engines read identical bytes, with the same thread budget and the same timing boundary, and returned identical answers. She checked that her writer did not handicap either reader. Several results contradicted what a first-principles reading of the spec predicts, and her conclusion ties the benefit of shredding to whether the reader pushes field access down into the Parquet subcolumns.

That is the reason a benchmark is worth building on it. A VARIANT number without its layout, its reader and its storage mode is hard to interpret. Her study is the evidence. Her measurements and conclusions stay on her page, and we point readers there for numbers.

Where the credit stops: the BenchBox shredding layouts, the codec and row-group sweeps, the write measurements, the external-versus-native DuckDB comparison and the same-bytes, same-answers controls come from her work. The events and the queries are BenchBox's own, and their envelope keys mirror the Bluesky events she measured. She did not review or endorse this benchmark, and any mistake in it is ours.

## What BenchBox added, and why

A study reports what happened once. A benchmark has to make the same method cheap to rerun by someone else, so each addition below closes one way a VARIANT comparison goes wrong.

| Addition | What it prevents |
| --- | --- |
| Answers checked against an oracle | A fast engine that returns wrong rows, or two engines that disagree with no way to say which is right |
| Recorded physical layout | A run labeled "shredded" whose files were not, or a native import assumed to keep the shredding |
| Fixed-mix score, complete runs only | A total that quietly leaves out failed or skipped queries |
| External versus native import | Reporting the scan cost or the post-import cost alone, with no payback point |
| Three readers on the same files | Engine comparisons on different bytes |
| A write suite | Read cost quoted without the cost of getting data into the layout |

**Oracle-checked answers.** The benchmark has 20 scored queries, SS01 to SS20, over projection, filtering, aggregation, missing and null keys, mixed types, dynamic keys and whole-document serialization. A seeded generator produces the events, and an independent oracle computes the right answer for every query. A query that disagrees fails the run.

**Layout evidence.** The four VARIANT layouts are `unshredded`, `envelope`, `deep` and `mixed` (some files unshredded, some deep). Two controls hold the same events without VARIANT: `json` text and typed `struct` columns. The result records the files and their hashes, the writer, the physical paths that were actually shredded, the storage mode and the thread count. After a native import it records the segment metadata separately, because a shredded source does not imply shredded native storage.

**A score that cannot hide a gap.** `fixed_mix_seconds` sums one measured median for each of SS01 to SS20. A missing, failed, unvalidated or duplicated measurement gives no score at all, and the optional domain query SS21 and the warm-ups never count.

**Questions built into the query set.** SS09 and SS10 select the same events, one through a field the envelope promotes and one through a field it does not, so the pair isolates what shredding does. SS08 and SS17 compare projecting fields with reconstructing whole documents. SS19 and SS20 are the same distinct count, flat and through a materialized pre-projection, which exposes optimizer behavior.

**Three readers, one set of files.** DuckDB runs the benchmark. `read_external()` lets Spark 4 and DataFusion read the original Parquet files and run the same 20 queries through one canonical `variant_get` query set, with every answer checked against the same oracle. Truta left Spark out of her single-node study on purpose, and this adds it as a third reader. The DataFusion reader is an optional in-process binding built on datafusion-variant.

**Writes.** `run_writes()` times parse, serialization, shredding, re-shredding, native import, append, layout rewrite and nested update, and reopens each output to verify it.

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

We want the real-data profile, starting with the Bluesky events her study used, so synthetic and real events can be compared on the same queries. We want to run the document SQL on provisioned test connections, and to give DataFusion a path through the mixed layout when the binding can combine VARIANT columns with different shredding. We also want complete runs at scale 1 and above on named hardware, published with their layout evidence.

The benchmark ships in BenchBox 0.6.0. If you run it, open an issue with your result JSON, especially if a layout or reader behaves differently from what you expected. For measured numbers on DataFusion and DuckDB, read Truta's study and her sealed capsules.

[^truta]: [Measuring Parquet Variant Across DataFusion and DuckDB](https://ramonactruta.substack.com/p/measuring-parquet-variant-across) - Ramona C. Truta, published December 10, 2026; harness: [sqlbenchdag](https://github.com/rctruta/sql-benchmarks-dagster)
[^pr5073]: [BenchBox pull request 5073](https://github.com/BenchBox-dev/BenchBox/pull/5073) - Add the experimental `semi_structured` Parquet VARIANT benchmark
