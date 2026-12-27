---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: platform-deep-dives
type: deep-dive
tags: [databricks, delta-lake, scd-type-2, merge, cdc, write-primitives, benchmarking, portability]
meta_description: "How much SQL does SCD Type 2 actually take? We compare Databricks AUTO CDC against 20 lines of portable SQL, measure scaling on DuckDB 2.0.1, and weigh lock-in."
---

# SCD Type 2: declarative CDC vs portable SQL

> For a basic Slowly Changing Dimension Type 2 update, portable SQL takes 20 non-comment lines, not 200. Databricks AUTO CDC genuinely eliminates production CDC edge cases, trading engine portability for serverless pipeline convenience.

**TL;DR**: Slowly Changing Dimension (SCD) Type 2 (keeping full row history on every change) is often cited as requiring ~200 lines of hand-written SQL. For a basic close-and-insert batch, the portable SQL is 20 non-comment lines and runs unchanged across engines with standard SQL `UPDATE` and `INSERT` (verified in BenchBox 0.6.0 on DuckDB 2.0.1). Databricks' AUTO CDC (formerly `APPLY CHANGES INTO`) handles streaming ordering, deletes, and versioning in ~7 lines, but runs only on Databricks serverless pipelines. The real trade-off is convenience versus portability.

---

## Test the 200-line SCD Type 2 claim against real SQL

Maintaining Slowly Changing Dimension (SCD) Type 2 history, closing the current version of a changed row and opening a new version keyed on a business key, is a common benchmark for declarative change data capture (CDC). Databricks' documentation and blog contrast ~6-10 lines of declarative pipeline code against 40-200+ lines of custom pipeline logic.[^blog]

We reconstructed the portable SQL for a basic SCD Type 2 update, counted its non-comment lines from the BenchBox 0.6.0 registry, and timed it on DuckDB 2.0.1 alongside native `MERGE INTO`. Because we did not run a Databricks workspace, every statement about AUTO CDC below comes from Databricks' primary documentation rather than a BenchBox timing run.

Two axes separate the approaches: ergonomics (lines of code and edge cases absorbed automatically) and portability (which engines can run the query).

## Compare the declarative and portable SQL side by side

### Read the eight-line AUTO CDC definition

Databricks' SCD Type 2 example reads from a Change Data Feed (`users_cdf`) stream:[^cdc]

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

That is two statements and eight lines (six to seven lines of CDC logic). Databricks renamed `APPLY CHANGES INTO` to `AUTO CDC` with identical syntax inside Lakeflow Spark Declarative Pipelines (formerly Delta Live Tables).[^cdc][^dlt]

### Inspect the portable UPDATE and INSERT pair

BenchBox's Write Primitives benchmark implements SCD Type 2 with two standard SQL statements: an `UPDATE` to close changed rows and an `INSERT` to open new versions.[^op] Even on engines with native `MERGE INTO` (including DuckDB 2.0.1), one standard `MERGE` statement cannot emit both an update and an insert for the same matched source key without duplicating staged rows.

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

This SQL tracks a business key (`c_custkey`), a current flag (`is_current`), validity timestamps (`valid_from`, `valid_to`), and a change fingerprint (`row_hash`). It runs unchanged on engines with standard SQL `UPDATE` and `INSERT`, including DuckDB, PostgreSQL, Snowflake, BigQuery, and SingleStore. Engines without standard correlated `UPDATE` (an `UPDATE` whose `WHERE` clause references a staging table) have explicit limits in BenchBox 0.6.0: DataFusion skips all three SCD Type 2 operations, and ClickHouse runs only the insert-only path while excluding correlated updates via `ALTER TABLE ... UPDATE` rules.[^op][^chfilter]

### Count the SQL lines on equal terms

Counted from BenchBox's YAML registry, the portable basic Type 2 above is **20 non-comment SQL lines** (including two lines for the `NOT EXISTS` guard that makes re-runs safe without inserting duplicate rows). Against 6 to 7 lines of AUTO CDC, the ratio for a basic close-and-insert is roughly 3 to 1, not 11 to 1.

Databricks' own April 2026 blog compares "~6-10 lines of declarative pipeline definition" to "40-200+ lines of custom pipeline logic."[^blog] That upper bound covers full production CDC pipelines: out-of-order sequencing, deduplication, and late-data handling. (A separate "1,500 lines" figure in the same post is a customer quote, not a Databricks benchmark metric.[^blog] Databricks' current `MERGE` docs now point SCD Type 2 readers straight to AUTO CDC.[^merge])

## Account for the CDC edge cases AUTO CDC absorbs

AUTO CDC's advantage is less about line count than about eliminating error-prone pipeline boilerplate:[^scd]

- **Out-of-order events**: `SEQUENCE BY` orders late or shuffled events so version windows stay accurate.
- **Deletes**: `APPLY AS DELETE WHEN <condition>` closes active records on delete markers.
- **Column projection**: `COLUMNS * EXCEPT (...)` strips bookkeeping columns from tracked attributes.
- **Version columns**: SCD Type 2 maintains `__START_AT` and `__END_AT` timestamps automatically.

BenchBox's portable operation assumes one ordered batch with no delete markers. Adding event reordering, deduplication, and deletes in plain SQL requires window functions and staging passes that push code length into Databricks' 40-200+ line range.

## Weigh serverless pipeline lock-in against engine portability

AUTO CDC requires a streaming source and executes on a Databricks Lakeflow declarative pipeline (Pro, Advanced, or serverless).[^cdc] You can now create and refresh standalone streaming tables from a Databricks SQL warehouse, which auto-provisions a serverless pipeline behind the scenes.[^standalone] Even with that ergonomic upgrade, the statement runs only inside Databricks.

Portable `UPDATE` plus `INSERT` runs across engines with standard SQL `UPDATE` and `INSERT`, and runs alongside native `MERGE INTO` in BenchBox 0.6.0 on DuckDB (`benchbox run --platform duckdb --benchmark write_primitives`). Because every changed key emits two row events (close old, open new), two standard statements remain the most portable way to express SCD Type 2 across SQL dialects.

## Measure how portable SCD Type 2 scales on DuckDB

First, we verified all four operations through the BenchBox 0.6.0 CLI on DuckDB 2.0.1:

```bash
benchbox run --platform duckdb --benchmark write_primitives --scale 0.01 \
  --phases generate,load,power \
  --queries merge_scd_type2_basic,merge_scd_type2_no_change,merge_scd_type2_new_keys_only,merge_simple_upsert_small \
  --non-interactive
```

All 12 timed executions (3 iterations per operation after 1 warmup) passed with zero failures (`1.9 ms` average, `1.7 ms` geometric mean).

Next, to isolate pure write time across 100x dimension growth without setup overhead, we ran the same four operations via `WritePrimitives.execute_operation` on DuckDB 2.0.1 (Apple M4, 16 GB RAM, in-memory, 2026-12-27).[^log] Each scale loaded TPC-H data via DuckDB's `dbgen`, seeded a fixed 60-row mixed change batch (20 changed, 20 unchanged, 20 new keys), ran two warmups, and reset the dimension between timed runs.

![Portable SCD Type 2 vs native MERGE median write times on DuckDB 2.0.1 across SF 0.01, SF 0.1, and SF 1.0](../images/scd2_duckdb_scaling.png)

Median write times in milliseconds (30 runs at SF 0.01; 15 runs each at SF 0.1 and SF 1.0; every run passed validation):

| Operation | SF 0.01 (1.5k rows) | SF 0.1 (15k rows) | SF 1.0 (150k rows) | 100x growth |
| --- | ---: | ---: | ---: | ---: |
| `merge_scd_type2_basic` (close old + insert new) | 2.890 | 3.198 | 4.440 | 1.54x |
| `merge_scd_type2_no_change` (re-run, no changes) | 1.749 | 1.841 | 2.822 | 1.61x |
| `merge_scd_type2_new_keys_only` (insert only) | 1.090 | 1.180 | 2.703 | 2.48x |
| `merge_simple_upsert_small` (native `MERGE INTO` ref) | 0.869 | 0.912 | 1.119 | 1.29x |

*(At SF 1.0, p90 timings stayed tight: `5.667 ms` for basic Type 2, `3.286 ms` for no-change, `2.955 ms` for new-keys-only, and `1.536 ms` for native `MERGE INTO`.)*

Two results stand out:

1. **Sublinear scaling over 100x dimension growth.** Expanding the dimension from 1,500 to 150,000 rows raised `merge_scd_type2_basic` by only 1.54x (2.890 ms to 4.440 ms). Because the change batch stays fixed at 60 rows, batch overhead dominates at SF 0.01 and SF 0.1 while dimension scans in the close-old filter and `NOT EXISTS` check begin to register at SF 1.0.
2. **History tracking costs 3-4x more than a simple upsert.** Native `MERGE INTO` runs in 0.869 to 1.119 ms across the same scales because it overwrites in one statement without closing old rows, assigning generated row IDs, or checking the rule that each key has at most one active row.

## Match the SQL pattern to your primary constraint

The "~200 lines of MERGE" claim is overstated for a basic close-and-insert (20 non-comment SQL lines), and realistic for a hardened streaming CDC pipeline that handles ordering, deletes, and late data (40-200+ lines). Choose based on your binding constraint:

- **Use AUTO CDC** when your stack is Databricks-centric, your source is a streaming CDC feed with out-of-order events and deletes, and removing pipeline maintenance bugs matters more than running outside Databricks.
- **Use portable `UPDATE` + `INSERT`** when you need the same SQL across DuckDB, PostgreSQL, Snowflake, or BigQuery, want to run without a pipeline service, or need full control over validation and execution.

## Reproduce the DuckDB timings and note the limits

Reproduce the isolated write timings on BenchBox 0.6.0:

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
runs = [wp.reset(con) or wp.execute_operation("merge_scd_type2_basic", con) for _ in range(iterations)]
assert all(r.validation_passed for r in runs)
print(statistics.median(r.write_duration_ms for r in runs))
```

Each `execute_operation` call times only the write statements before running validation and cleanup. Limits of this test:

- **No Databricks run**: all AUTO CDC behavior comes from Databricks documentation re-verified on 2026-12-27; we measured no AUTO CDC timing or cost.
- **Single-machine DuckDB in-memory**: runs used DuckDB 2.0.1 on TPC-H data generated via `dbgen` (derived from TPC-H data; not an official TPC benchmark result).
- **Basic Type 2 scope**: the 20-line comparison covers a single ordered batch without streaming deletes or late-event reordering.

## Run the Write Primitives benchmark on your engine

The portable operations live in BenchBox's Write Primitives benchmark[^op]. Run `benchbox run --benchmark write_primitives` on PostgreSQL, Snowflake, BigQuery, or SingleStore and [open an issue](https://github.com/BenchBox-dev/BenchBox/issues) to share your numbers or discuss the methodology.

---

## References

[^log]: Measured on 2026-12-27 with BenchBox 0.6.0, DuckDB 2.0.1, Python 3.12.15, Apple M4 (10 cores, 16 GB RAM, in-memory; 2 warmups, 30 runs at SF 0.01, 15 runs each at SF 0.1 and SF 1.0, linear interpolation for p90). All Databricks documentation URLs below returned HTTP 200 on 2026-12-27.
[^cdc]: [Change data capture with AUTO CDC](https://docs.databricks.com/aws/en/ldp/cdc), Databricks documentation, re-verified 2026-12-27. "The `AUTO CDC` APIs replace the `APPLY CHANGES` APIs and have the same syntax."
[^dlt]: [What happened to Delta Live Tables (DLT)?](https://docs.databricks.com/aws/en/ldp/concepts/where-is-dlt), Databricks documentation, re-verified 2026-12-27.
[^op]: Write Primitives SCD Type 2 operations (`merge_scd_type2_basic`, `merge_scd_type2_no_change`, `merge_scd_type2_new_keys_only`) and `merge_simple_upsert_small`, BenchBox `v0.6.0`, `benchbox/core/write_primitives/catalog/operations.yaml`.
[^chfilter]: ClickHouse Write Primitives execution filter, BenchBox `v0.6.0`, `benchbox/sql_compat/rules/execution_filter/clickhouse_write_primitives.py`. Excludes `merge_scd_type2_basic` and `merge_scd_type2_no_change` under `_NO_CORRELATED_MUTATION` while keeping `merge_scd_type2_new_keys_only` enabled.
[^scd]: [AUTO CDC INTO (pipelines) SQL reference](https://docs.databricks.com/aws/en/ldp/developer/ldp-sql-ref-apply-changes-into) and [What is change data capture?](https://docs.databricks.com/aws/en/ldp/what-is-change-data-capture), Databricks documentation, re-verified 2026-12-27.
[^blog]: [Stop hand-coding change data capture pipelines](https://www.databricks.com/blog/stop-hand-coding-change-data-capture-pipelines), Databricks blog, 2026-04-22, re-verified 2026-12-27. Official figure: "~6-10 lines of declarative pipeline definition" versus "40-200+ lines of custom pipeline logic". The "1,500 lines" figure is a customer testimonial, not an official metric.
[^merge]: [Upsert into a Delta Lake table using merge](https://docs.databricks.com/aws/en/delta/merge), Databricks documentation, re-verified 2026-12-27. The SCD section points to AUTO CDC rather than a hand-written SCD Type 2 MERGE example.
[^standalone]: [Use standalone streaming tables](https://docs.databricks.com/aws/en/ldp/dbsql/streaming), Databricks documentation, re-verified 2026-12-27. "You can create and refresh standalone streaming tables from a Databricks SQL warehouse... Instead, streaming tables rely on serverless pipelines for both creation and refresh."

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
