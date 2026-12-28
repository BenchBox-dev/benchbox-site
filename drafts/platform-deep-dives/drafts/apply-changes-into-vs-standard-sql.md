---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: platform-deep-dives
type: deep-dive
tags: [databricks, delta-lake, scd-type-2, merge, cdc, write-primitives, benchmarking, portability]
meta_description: "How much SQL does SCD Type 2 actually take? Compare declarative AUTO CDC against 20 lines of portable SQL, measure DuckDB 2.0.1 scaling, and weigh portability."
---

# SCD Type 2: declarative CDC vs portable SQL

A basic Type 2 history update took 20 lines of SQL once the incoming changes were classified. Preparing those changes is the harder comparison. On DuckDB, our fixed 60-row batch took 2.89 ms against 1,500 customers and 4.44 ms against 150,000.

**TL;DR**: A basic Slowly Changing Dimension (SCD) Type 2 close-and-insert takes 20 non-comment lines of standard SQL once changes are staged, not 200. Declarative `AUTO CDC` handles streaming ordering, deletes, and versioning in ~8 lines on Databricks pipelines (and Apache Spark 4.3 targets), trading dialect portability for pipeline ergonomics.

---

## Test the 200-line SCD Type 2 claim against real SQL

Maintaining Slowly Changing Dimension (SCD) Type 2 history, closing the current version of a changed row and opening a new version keyed on a business key, is a common benchmark for declarative change data capture (CDC). Databricks' documentation and blog contrast ~6-10 lines of declarative pipeline code against 40-200+ lines of custom pipeline logic.[^blog]

We counted the non-comment SQL lines of BenchBox 0.6.0's portable Type 2 operations and timed them across 100x dimension growth on DuckDB 2.0.1. Because we did not run a Databricks workspace, every statement about Databricks `AUTO CDC` below comes from Databricks' primary documentation rather than a BenchBox timing run.

## Compare the declarative and portable SQL side by side

### Read the eight-line AUTO CDC definition

Databricks' SCD Type 2 example reads directly from a raw Change Data Feed (`users_cdf`) stream:[^cdc]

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

That is two statements and eight lines. Databricks renamed `APPLY CHANGES INTO` to `AUTO CDC` with identical syntax inside Lakeflow Spark Declarative Pipelines (formerly Delta Live Tables).[^cdc][^dlt]

### Inspect the portable UPDATE and INSERT pair

BenchBox's Write Primitives benchmark implements SCD Type 2 with two standard SQL statements: an `UPDATE` to close changed rows and an `INSERT` to open new versions.[^op] Even on engines with native `MERGE INTO`, one standard `MERGE` statement cannot emit both an update and an insert for the same matched source key without duplicating staged rows.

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

This SQL uses standard correlated `UPDATE` and `INSERT` syntax targeting SQL warehouses and databases (we executed and validated it on DuckDB 2.0.1; engines without correlated updates have explicit limits in BenchBox 0.6.0, with DataFusion skipping all three SCD Type 2 operations and ClickHouse running only the insert-only path).[^op][^chfilter]

### Count the write SQL, then add staging

Counted from BenchBox's YAML registry, the portable basic Type 2 write above is **20 non-comment SQL lines** (including two lines for the `NOT EXISTS` guard that keeps re-runs idempotent). However, the two examples do not start from identical inputs: `AUTO CDC` consumes a raw change feed, whereas BenchBox's portable SQL starts from a staged table that already carries `change_type`, `row_hash`, and `effective_ts`.

Databricks' April 2026 blog compares "~6-10 lines of declarative pipeline definition" to "40-200+ lines of custom pipeline logic."[^blog] That upper bound reflects full staging plus production CDC handling (deduplication, out-of-order sequencing, and late data), not just the final close-and-insert statements.

## Account for the CDC edge cases AUTO CDC absorbs

`AUTO CDC`'s value is less about line count than about absorbing error-prone streaming pipeline logic:[^scd]

- **Out-of-order events**: `SEQUENCE BY` orders late or shuffled events so version windows stay accurate.
- **Deletes**: `APPLY AS DELETE WHEN <condition>` closes active records on delete markers.
- **Column projection**: `COLUMNS * EXCEPT (...)` strips bookkeeping columns from tracked attributes.
- **Version columns**: SCD Type 2 maintains `__START_AT` and `__END_AT` timestamps automatically.

BenchBox's portable operation assumes one pre-classified, ordered batch with no delete markers. Adding event reordering, deduplication, and deletes in plain SQL pushes length into the 40-200+ line range.

## Weigh declarative pipeline scope against SQL portability

On Databricks, `AUTO CDC` requires a streaming source and runs on Lakeflow Spark Declarative Pipelines configured for **serverless, Pro, or Advanced** pipeline editions.[^cdc] Standalone streaming tables can also be created and refreshed from a Databricks SQL warehouse via an auto-provisioned serverless pipeline.[^standalone] Open-source **Apache Spark 4.3** also added `AUTO CDC` SCD Type 2 support on suitable declarative targets (`SPARK-58321`, `SPARK-58261`).[^spark43]

Outside declarative Spark pipelines, plain `UPDATE` plus `INSERT` remains the portable pattern for engines that support standard SQL DML without a streaming pipeline runtime.

## Measure how portable SCD Type 2 scales on DuckDB

We verified all three SCD Type 2 operations through the BenchBox 0.6.0 CLI on DuckDB 2.0.1:

```bash
benchbox run --platform duckdb --benchmark write_primitives --scale 0.01 \
  --phases generate,load,power \
  --queries merge_scd_type2_basic,merge_scd_type2_no_change,merge_scd_type2_new_keys_only \
  --non-interactive
```

Next, to isolate pure write time across 100x dimension growth without setup overhead, we ran those three operations via `WritePrimitives.execute_operation` on DuckDB 2.0.1 (Apple M4, 16 GB RAM, in-memory, 2026-12-27).[^log] Each scale loaded TPC-H data via DuckDB's `dbgen`, seeded a fixed 60-row mixed change batch (20 changed, 20 unchanged, 20 new keys), ran two warmups, and reset the customer dimension between timed runs.

![Portable SCD Type 2 median write times on DuckDB 2.0.1 across SF 0.01, SF 0.1, and SF 1.0](../images/scd2_duckdb_scaling.png)

Median write times in milliseconds (30 runs at SF 0.01; 15 runs each at SF 0.1 and SF 1.0; every run passed validation):

| Operation (60-row customer change batch) | SF 0.01 (1.5k rows) | SF 0.1 (15k rows) | SF 1.0 (150k rows) | 100x growth |
| --- | ---: | ---: | ---: | ---: |
| `merge_scd_type2_basic` (close old + insert new) | 2.890 | 3.198 | 4.440 | 1.54x |
| `merge_scd_type2_no_change` (re-run, no changes) | 1.749 | 1.841 | 2.822 | 1.61x |
| `merge_scd_type2_new_keys_only` (insert only) | 1.090 | 1.180 | 2.703 | 2.48x |

Expanding the customer dimension 100x from 1,500 to 150,000 rows raised `merge_scd_type2_basic` by only 1.54x (2.890 ms to 4.440 ms). Because the change batch stays fixed at 60 rows, batch overhead dominates at SF 0.01 and SF 0.1 while dimension scans in the close-old filter and `NOT EXISTS` guard begin to register at SF 1.0. (An equivalent 60-row customer upsert control is not yet in the benchmark, so we do not quote an upsert-vs-history ratio.)

## Match the SQL pattern to your primary constraint

- **Use `AUTO CDC`** when you run Databricks Lakeflow pipelines or Spark 4.3 declarative pipelines on a streaming CDC feed with out-of-order events and deletes.
- **Use portable `UPDATE` + `INSERT`** when your stack targets engines outside Spark declarative pipelines, runs batch updates without a pipeline service, or requires explicit SQL control over validation.

## Reproduce the DuckDB timings and note the limits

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

Limits of this test:

- **No Databricks or Spark 4.3 run**: all `AUTO CDC` behavior comes from primary Databricks and Apache Spark documentation; we measured no declarative pipeline runtime or cost.
- **DuckDB-only timing proof**: runs executed on DuckDB 2.0.1 in memory over TPC-H data generated via `dbgen` (derived from TPC-H data; not an official TPC benchmark result). They do not prove unchanged execution across every SQL warehouse without running them there.
- **Staged batch scope**: the 20-line count covers the write statements on a pre-classified, ordered batch without staging, streaming deletes, or late-event reordering.

---

## References

[^log]: Measured on 2026-12-27 with BenchBox 0.6.0, DuckDB 2.0.1, Python 3.12.15, Apple M4 (10 cores, 16 GB RAM, in-memory; 2 warmups, 30 runs at SF 0.01, 15 runs each at SF 0.1 and SF 1.0).
[^cdc]: [Change data capture with AUTO CDC](https://docs.databricks.com/aws/en/ldp/cdc), Databricks documentation, re-verified 2026-12-27. Supports serverless, Pro, and Advanced pipeline editions.
[^dlt]: [What happened to Delta Live Tables (DLT)?](https://docs.databricks.com/aws/en/ldp/concepts/where-is-dlt), Databricks documentation, re-verified 2026-12-27.
[^op]: Write Primitives SCD Type 2 operations (`merge_scd_type2_basic`, `merge_scd_type2_no_change`, `merge_scd_type2_new_keys_only`), BenchBox `v0.6.0`, `benchbox/core/write_primitives/catalog/operations.yaml`.
[^chfilter]: ClickHouse Write Primitives execution filter, BenchBox `v0.6.0`, `benchbox/sql_compat/rules/execution_filter/clickhouse_write_primitives.py`.
[^scd]: [AUTO CDC INTO (pipelines) SQL reference](https://docs.databricks.com/aws/en/ldp/developer/ldp-sql-ref-apply-changes-into) and [What is change data capture?](https://docs.databricks.com/aws/en/ldp/what-is-change-data-capture), Databricks documentation, re-verified 2026-12-27.
[^blog]: [Stop hand-coding change data capture pipelines](https://www.databricks.com/blog/stop-hand-coding-change-data-capture-pipelines), Databricks blog, 2026-04-22, re-verified 2026-12-27.
[^standalone]: [Use standalone streaming tables](https://docs.databricks.com/aws/en/ldp/dbsql/streaming), Databricks documentation, re-verified 2026-12-27.
[^spark43]: [Apache Spark 4.3.0 Release Notes](https://spark.apache.org/releases/spark-release-4-3-0.html), Apache Software Foundation (`SPARK-58321`, `SPARK-58261` AUTO CDC SCD Type 2 support).
