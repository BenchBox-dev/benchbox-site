---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: platform-deep-dives
type: deep-dive
tags: databricks, delta-lake, scd-type-2, merge, cdc, write-primitives, benchmarking, portability
meta_description: "We tested whether Databricks AUTO CDC really replaces ~200 lines of MERGE for SCD Type 2: honest line counts, portable SQL, BenchBox numbers, and lock-in."
---

# SCD Type 2: Declarative CDC vs Portable SQL MERGE

> We reconstruct the portable SQL that Databricks' declarative CDC replaces, count it honestly, measure it in BenchBox 0.6.0 on DuckDB 2.0.1, and weigh convenience against portability.

**TL;DR**: Databricks' AUTO CDC (formerly `APPLY CHANGES INTO`) genuinely removes boilerplate and a class of Slowly Changing Dimension bugs, and that convenience is real. It runs only on Databricks declarative pipelines, while the equivalent portable SQL runs unchanged across standard-DML engines such as DuckDB, PostgreSQL, Snowflake, and BigQuery (verified here on DuckDB 2.0.1). For a basic Type 2 update, that portable SQL is 20 lines, not 200. The honest trade-off is convenience versus portability, not lines of code.

---

## Introduction

A widely shared claim about Databricks' declarative change data capture (CDC) is that it replaces "~200 lines of MERGE logic" with a few declarative lines that handle inserts, updates, deletes, history, and record open and close automatically. Slowly Changing Dimension (SCD) Type 2 maintenance (closing the current version of a changed row and opening a new version, keyed on a business key) is the workload most often cited.

We wanted to test that claim fairly rather than restate it. So we did four things: reconstructed the real portable SQL the declarative form replaces, counted it honestly, measured the portable form in BenchBox 0.6.0 on DuckDB 2.0.1 alongside native `MERGE INTO`, and characterized the declarative form from Databricks' primary documentation. We did not have a Databricks workspace to run a declarative pipeline, so everything we say about the declarative side is documentation-grounded and labeled as such. We never present it as a BenchBox measurement. Every number and behavior claim here traces to a dated entry in our verification log[^log].

Two axes matter for this comparison, and we try to be honest about both: ergonomics and maintainability (lines of code, edge cases handled for you), and portability and lock-in (which engines can run it at all).

## The two forms, side by side

### Declarative: AUTO CDC

The declarative form is concise. Databricks' own SCD Type 2 example reads[^cdc]:

```sql
CREATE OR REFRESH STREAMING TABLE users_history;
CREATE FLOW apply_cdc AS AUTO CDC INTO users_history
FROM stream(main.cdc_tutorial.users_cdf)
KEYS (userId)
APPLY AS DELETE WHEN operation = "DELETE"
SEQUENCE BY sequenceNum
COLUMNS * EXCEPT (operation, sequenceNum)
STORED AS SCD TYPE 2;
```

That is two statements, eight lines as shown, with about six to seven lines of actual CDC logic, and it is genuinely doing a lot (more on that below). A naming note: this API was called `APPLY CHANGES INTO` and is now `AUTO CDC`, with the same syntax[^cdc]. It is part of what Databricks now calls Lakeflow Spark Declarative Pipelines, the product formerly known as Delta Live Tables[^dlt].

### Portable: UPDATE plus INSERT

The portable form is the SCD Type 2 operation in BenchBox's Write Primitives benchmark[^op]. SCD Type 2 produces two row events per changed business key: one `UPDATE` to close the old version, and one `INSERT` to open the new one. Even on engines that support native `MERGE INTO` (including DuckDB 2.0.1), a single standard `MERGE` statement cannot emit both an update and an insert for the same matched source key without duplicating the staged rows. The canonical portable idiom is therefore an `UPDATE` followed by an `INSERT`:

```sql
-- 1. Close the current version of each changed business key
UPDATE scd2_ops_dim_customer
SET is_current = false,
    valid_to = (SELECT MIN(s.effective_ts) FROM scd2_ops_stage_customer s
                WHERE s.c_custkey = scd2_ops_dim_customer.c_custkey AND s.change_type = 'changed')
WHERE scd2_ops_dim_customer.is_current = true
  AND EXISTS (SELECT 1 FROM scd2_ops_stage_customer s
              WHERE s.c_custkey = scd2_ops_dim_customer.c_custkey
                AND s.change_type = 'changed'
                AND s.row_hash <> scd2_ops_dim_customer.row_hash);

-- 2. Open a new current version for changed keys, and insert brand-new keys
INSERT INTO scd2_ops_dim_customer
SELECT (SELECT MAX(sk) FROM scd2_ops_dim_customer) + ROW_NUMBER() OVER (ORDER BY s.c_custkey),
       s.c_custkey, s.c_name, s.c_address, s.c_acctbal, s.c_mktsegment, s.row_hash,
       true, s.effective_ts, DATE '9999-12-31'
FROM scd2_ops_stage_customer s
WHERE (s.change_type = 'new'
       OR (s.change_type = 'changed'
           AND EXISTS (SELECT 1 FROM scd2_ops_dim_customer d
                       WHERE d.c_custkey = s.c_custkey AND d.is_current = false AND d.valid_to = s.effective_ts)))
  AND NOT EXISTS (SELECT 1 FROM scd2_ops_dim_customer d2
                  WHERE d2.c_custkey = s.c_custkey AND d2.is_current = true);
```

This is portable standard SQL. It uses a business key (`c_custkey`), a current-version flag (`is_current`), validity timestamps (`valid_from` and `valid_to`), and a change-detection fingerprint (`row_hash`) to decide what changed. Because the write SQL uses standard DML (`UPDATE` plus `INSERT`), it runs unchanged on engines that support standard `UPDATE`: DuckDB (which we verify below), PostgreSQL, Snowflake, and BigQuery.

In BenchBox 0.6.0's Write Primitives catalog and execution filters, engine-specific boundaries are explicit[^op][^chfilter]:

- **DataFusion** is marked unsupported for all three SCD Type 2 operations (`platform_overrides: {"datafusion": null}`), so BenchBox skips them.
- **ClickHouse** has no standard correlated `UPDATE` statement (row changes go through `ALTER TABLE ... UPDATE` mutations). BenchBox's ClickHouse execution filter (`clickhouse_write_primitives.py`) explicitly excludes `merge_scd_type2_basic` and `merge_scd_type2_no_change`, while leaving the insert-only path (`merge_scd_type2_new_keys_only`) enabled.
- **SingleStore and BigQuery** run the same write SQL unchanged, while BenchBox supplies dialect-specific `platform_overrides` on the post-write validation queries (`SELECT 1 FROM DUAL ...` on SingleStore and `SELECT 1 FROM (SELECT 1 AS _one) AS _t ...` on BigQuery) because those dialects require a `FROM` clause on filtered scalar `SELECT` statements.

The same standard-DML scoping applies to the harness setup that seeds the dimension and change batch (it also uses string concatenation and `CAST`), so the portability claim is about standard-DML engines end to end, not just the write SQL.

### The honest line count

Here is where the "200 lines" claim deserves scrutiny. The portable basic Type 2 above is 20 lines of SQL, measured from the registry, not hand-counted[^log] (two of those lines are a `NOT EXISTS` guard that makes the insert idempotent on re-run). The declarative form is about 6 to 7 lines. So the real ratio for a basic Type 2 is closer to 3 to 1 than 11 to 1.

Where does "200" come from? It is Databricks' own figure, but it is a range and it is about something larger. Their April 2026 post compares "~6-10 lines of declarative pipeline definition" to "40-200+ lines of custom pipeline logic"[^blog]. That upper bound describes full custom CDC pipeline logic, including the ordering, deduplication, and late-data handling that a production pipeline needs, not a basic close-and-insert. A separate "1,500 lines" figure that circulates is a named customer testimonial in the same post, not an official Databricks metric[^blog]. Worth noting too: Databricks has removed the full SCD Type 2 MERGE example from its own MERGE documentation and now points readers to AUTO CDC[^merge], so the side-by-side line count can no longer be sourced to one official code block.

## What the declarative form does for you

The convenience is real, and it is worth being specific about it. Beyond fewer lines, AUTO CDC handles several things automatically that the portable form leaves to you[^scd]:

- **Out-of-order events.** `SEQUENCE BY` orders CDC events by a sequencing column, so late or reordered records still produce a correct history.
- **Deletes.** `APPLY AS DELETE WHEN <condition>` closes a record on a delete event.
- **Column projection.** `COLUMNS * EXCEPT (...)` keeps bookkeeping columns out of the tracked attributes.
- **Record versioning.** SCD Type 2 automatically maintains `__START_AT` and `__END_AT` columns for each version.

Our portable operation, by contrast, is a single ordered batch by design. It does not reorder out-of-sequence events or process delete markers; if you needed those, you would add window functions and extra predicates, and that is exactly the kind of code that grows toward the 40-200+ range. This is the declarative form's genuine advantage: it removes a class of SCD Type 2 bugs (incorrect ordering, missed record closing) that hand-written logic has to handle explicitly.

## Portability and lock-in

The other axis is where the trade-off bites. AUTO CDC requires a streaming source and runs on a Lakeflow declarative pipeline (the Pro, Advanced, or serverless edition)[^cdc]. As of 2026 you no longer have to hand-author a pipeline: you can create and refresh standalone streaming tables from a Databricks SQL warehouse, and the system auto-provisions a serverless pipeline to do the processing[^standalone]. That is a real improvement in ergonomics. But the processing still happens on a Databricks serverless pipeline, not on warehouse compute, and not on any other engine. It is not a standalone statement you can run against an ordinary table, and it does not run on DuckDB, PostgreSQL, Snowflake, BigQuery, or ClickHouse.

The portable form runs on the standard-DML engines in that list (and ClickHouse runs the insert-only path unchanged while BenchBox skips the correlated-update ops via its execution filter). Historically, DuckDB lacked `MERGE INTO`, so BenchBox skipped the entire MERGE category on DuckDB. DuckDB added native `MERGE INTO` support in 1.5+, and BenchBox removed its DuckDB MERGE skip before 0.6.0. Today, `benchbox run --platform duckdb --benchmark write_primitives` runs both native `MERGE INTO` operations and the portable `UPDATE` + `INSERT` SCD Type 2 operations out of the box. The reason BenchBox still expresses SCD Type 2 as `UPDATE` + `INSERT` is structural, not a DuckDB workaround: every changed key needs two row events (close old + insert new), and two standard DML statements remain the most portable way to express that across engines.

## What we measured

We measured the portable form (and a native `MERGE INTO` upsert reference) on DuckDB 2.0.1 only. We have no Databricks workspace, so we ran no AUTO CDC pipeline and we claim no declarative timing or cost.

First, we verified that all four operations execute cleanly through the standard BenchBox 0.6.0 CLI on DuckDB 2.0.1:

```bash
benchbox run --platform duckdb --benchmark write_primitives --scale 0.01 \
  --phases generate,load,power \
  --queries merge_scd_type2_basic,merge_scd_type2_no_change,merge_scd_type2_new_keys_only,merge_simple_upsert_small \
  --non-interactive
```

All 12 measurement executions (3 iterations per operation after 1 warmup) passed with 0 failures (`1.9 ms` average, `1.7 ms` geometric mean).

To isolate pure write time across 100x dimension growth (excluding setup and reset between iterations), we then ran the same four operations through BenchBox 0.6.0's `WritePrimitives.execute_operation` API on DuckDB 2.0.1 (Apple M4, 16 GB RAM, in-memory, 2026-12-27)[^log]. We loaded real TPC-H data with DuckDB's `dbgen`, seeded the dimension and a fixed 60-row mixed change batch (20 changed, 20 unchanged, 20 brand-new business keys), warmed up each operation twice, and reset the dimension between timed runs.

![Portable SCD Type 2 vs native MERGE median write times on DuckDB 2.0.1 across SF 0.01, SF 0.1, and SF 1.0](../images/scd2_duckdb_scaling.png)

At SF 0.01 (dimension of 1,500 current rows, median of 30 runs):

| Operation | median (ms) | min (ms) | p90 (ms) | validation |
| --- | ---: | ---: | ---: | --- |
| `merge_scd_type2_basic` (close old + insert new) | 2.890 | 2.468 | 3.291 | passed (30/30) |
| `merge_scd_type2_no_change` (idempotent re-run) | 1.749 | 1.333 | 2.213 | passed (30/30) |
| `merge_scd_type2_new_keys_only` (insert only) | 1.090 | 0.899 | 1.704 | passed (30/30) |
| `merge_simple_upsert_small` (native `MERGE INTO` ref) | 0.869 | 0.746 | 1.039 | passed (30/30) |

At SF 0.1 (dimension of 15,000 current rows, 10x larger, median of 15 runs):

| Operation | median (ms) | min (ms) | p90 (ms) | validation |
| --- | ---: | ---: | ---: | --- |
| `merge_scd_type2_basic` (close old + insert new) | 3.198 | 2.948 | 3.371 | passed (15/15) |
| `merge_scd_type2_no_change` (idempotent re-run) | 1.841 | 1.790 | 2.089 | passed (15/15) |
| `merge_scd_type2_new_keys_only` (insert only) | 1.180 | 1.074 | 1.257 | passed (15/15) |
| `merge_simple_upsert_small` (native `MERGE INTO` ref) | 0.912 | 0.752 | 1.016 | passed (15/15) |

At SF 1.0 (dimension of 150,000 current rows, 100x the first, median of 15 runs):

| Operation | median (ms) | min (ms) | p90 (ms) | validation |
| --- | ---: | ---: | ---: | --- |
| `merge_scd_type2_basic` (close old + insert new) | 4.440 | 3.928 | 5.667 | passed (15/15) |
| `merge_scd_type2_no_change` (idempotent re-run) | 2.822 | 2.685 | 3.286 | passed (15/15) |
| `merge_scd_type2_new_keys_only` (insert only) | 2.703 | 2.381 | 2.955 | passed (15/15) |
| `merge_simple_upsert_small` (native `MERGE INTO` ref) | 1.119 | 0.911 | 1.536 | passed (15/15) |

Two observations stand out on DuckDB 2.0.1:

1. **Sublinear scaling across 100x dimension growth.** Growing the dimension 100x (1,500 to 150,000 rows) increased `merge_scd_type2_basic` by only 1.54x (2.890 ms to 4.440 ms), and `merge_scd_type2_no_change` by 1.61x (1.749 ms to 2.822 ms). The change batch stays fixed at 60 rows, so fixed batch overhead dominates at SF 0.01 and SF 0.1 while dimension scans in the close predicate and anti-join begin to register at SF 1.0 (notice `merge_scd_type2_new_keys_only` climbs from 1.180 ms to 2.703 ms as its `NOT EXISTS` check scans 150,000 rows).
2. **History tracking costs more than a single upsert.** Native `MERGE INTO` (`merge_simple_upsert_small`) runs in 0.869 ms to 1.119 ms across the same scales, roughly 3x to 4x faster than `merge_scd_type2_basic`. That gap is expected: `merge_simple_upsert_small` overwrites in one statement without closing old versions, computing surrogate keys, or verifying one-current-row-per-key history invariants.

These are single-machine, DuckDB-only numbers, presented as illustration of the portable operation working and validating, not as a platform ranking.

## Convenience versus portability

So which form should you reach for? We will not give a verdict, because it genuinely depends on the constraint you are optimizing for.

The declarative form is a strong fit when your stack is Databricks-centric, when you are ingesting a streaming CDC feed with out-of-order events and deletes, and when removing boilerplate and a class of SCD Type 2 bugs is worth more than running anywhere else. Six declarative lines that handle ordering and record closing correctly are a real maintainability win.

The portable form is a strong fit when portability is the point: benchmarking the same workload across engines, running without a pipeline runtime, keeping full control of the SQL, or avoiding vendor lock-in. It is also the only option when "the same operation, everywhere" is a hard requirement, which is exactly why BenchBox models SCD Type 2 this way.

## Methodology and limitations

Anyone can reproduce both the CLI check and the isolated operation-API measurement on BenchBox 0.6.0. For the isolated per-operation write timings:

```python
import statistics
import duckdb
from benchbox import WritePrimitives

scale_factor, iterations = 0.01, 30
con = duckdb.connect(":memory:")
con.execute(f"INSTALL tpch; LOAD tpch; CALL dbgen(sf={scale_factor});")
wp = WritePrimitives(scale_factor=scale_factor, quiet=True)
wp.setup(con, force=True)
for _ in range(2):
    wp.reset(con)
    wp.execute_operation("merge_scd_type2_basic", con)
runs = []
for _ in range(iterations):
    wp.reset(con)
    runs.append(wp.execute_operation("merge_scd_type2_basic", con))
assert all(r.validation_passed for r in runs)
print(statistics.median(r.write_duration_ms for r in runs))
```

Each `execute_operation` call times only the write statements, then runs validation and cleanup; `wp.reset(con)` restores the dimension to its seed state before the next iteration. The 90th percentile uses linear interpolation.

Limitations we want to be clear about:

- **No Databricks run.** The declarative side is documentation-grounded only; we assert no AUTO CDC timing or cost.
- **Single machine, DuckDB only, in-memory.** The numbers illustrate the portable operation working on DuckDB 2.0.1, not a cross-engine comparison.
- **Basic Type 2 only.** Our line count compares one concrete portable implementation to one documented declarative example. Both are basic Type 2 and exclude the production hardening that the 40-200+ range covers.

## Conclusions

The "~200 lines of MERGE" framing is partly a strawman and partly fair. For a basic Type 2 close-and-insert, the portable SQL is 20 lines, not 200, so the headline ratio is overstated. For a hardened production CDC pipeline that also handles ordering, deletes, and late data, the 40-200+ range is Databricks' own figure and is reasonable, and the declarative form absorbs that complexity for you.

The more useful way to read the comparison is convenience versus portability. AUTO CDC buys you concise, correct-by-construction SCD Type 2 on Databricks. Portable `UPDATE` + `INSERT` SQL buys you the same history-tracking workload on any standard-DML engine, including DuckDB, PostgreSQL, Snowflake, and BigQuery (with ClickHouse running the insert-only path unchanged and needing a mutation rewrite for the close-old step). Both are legitimate choices; the right one depends on whether your constraint is maintainability inside one platform or portability across many.

## Next steps

The portable operation lives in BenchBox's Write Primitives benchmark[^op], and the full evidence behind every number here is in our verification log[^log]. We would love for others to run `benchbox run --benchmark write_primitives` on PostgreSQL, Snowflake, BigQuery, or SingleStore (and to test the insert-only path or a mutation rewrite on ClickHouse) and compare. [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) to share results or discuss the methodology.

---

## References

[^log]: Verification log for this post: `drafts/platform-deep-dives/research/apply-changes-into-vs-merge-verification-2026-06-27.md` in the [benchbox-site repository](https://github.com/BenchBox-dev/benchbox-site). Contains the original June 2026 source quotes, line counts, and DuckDB 1.3.2 measurements plus the 2026-12-27 re-measurement on BenchBox 0.6.0 with DuckDB 2.0.1 (Python 3.12.15, Apple M4, 10 cores, 16 GB RAM, in-memory; 2 warmups, 30 runs at SF 0.01, 15 runs at SF 0.1 and SF 1.0) and CLI verification. All Databricks documentation URLs below were re-verified returning HTTP 200 on 2026-12-27.
[^cdc]: [Change data capture with AUTO CDC](https://docs.databricks.com/aws/en/ldp/cdc), Databricks documentation, re-verified 2026-12-27. "The `AUTO CDC` APIs replace the `APPLY CHANGES` APIs and have the same syntax."
[^dlt]: [What happened to Delta Live Tables (DLT)?](https://docs.databricks.com/aws/en/ldp/concepts/where-is-dlt), Databricks documentation, re-verified 2026-12-27.
[^op]: Write Primitives SCD Type 2 operations (`merge_scd_type2_basic`, `merge_scd_type2_no_change`, `merge_scd_type2_new_keys_only`) and `merge_simple_upsert_small`, BenchBox `v0.6.0`, `benchbox/core/write_primitives/catalog/operations.yaml`.
[^chfilter]: ClickHouse Write Primitives execution filter, BenchBox `v0.6.0`, `benchbox/sql_compat/rules/execution_filter/clickhouse_write_primitives.py`. Excludes `merge_scd_type2_basic` and `merge_scd_type2_no_change` under `_NO_CORRELATED_MUTATION` while keeping `merge_scd_type2_new_keys_only` enabled.
[^scd]: [AUTO CDC INTO (pipelines) SQL reference](https://docs.databricks.com/aws/en/ldp/developer/ldp-sql-ref-apply-changes-into) and [What is change data capture?](https://docs.databricks.com/aws/en/ldp/what-is-change-data-capture), Databricks documentation, re-verified 2026-12-27.
[^blog]: [Stop hand-coding change data capture pipelines](https://www.databricks.com/blog/stop-hand-coding-change-data-capture-pipelines), Databricks blog, 2026-04-22, re-verified 2026-12-27. Official figure: "~6-10 lines of declarative pipeline definition" versus "40-200+ lines of custom pipeline logic". The "1,500 lines" figure is a customer testimonial, not an official metric.
[^merge]: [Upsert into a Delta Lake table using merge](https://docs.databricks.com/aws/en/delta/merge), Databricks documentation, re-verified 2026-12-27. The SCD section points to AUTO CDC rather than a hand-written SCD Type 2 MERGE example.
[^standalone]: [Use standalone streaming tables](https://docs.databricks.com/aws/en/ldp/dbsql/streaming), Databricks documentation, re-verified 2026-12-27. "You can create and refresh standalone streaming tables from a Databricks SQL warehouse... Instead, streaming tables rely on serverless pipelines for both creation and refresh."

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
