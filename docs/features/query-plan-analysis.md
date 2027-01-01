---
tags: [advanced, guide, performance]
---

# Query Plan Analysis

BenchBox supports capturing, analyzing, and comparing query execution plans across different database platforms. This feature enables:

- **Cross-platform comparison**: Understand how different databases optimize the same query
- **Regression detection**: Track plan changes between software versions
- **Optimization analysis**: Identify query optimization opportunities

## Table of Contents

- [Quick Start](#quick-start)
- [Capturing Query Plans](#capturing-query-plans)
- [Viewing Plans](#viewing-plans)
- [Comparing Plans](#comparing-plans)
- [Understanding Plan Differences](#understanding-plan-differences)
- [Programmatic Usage](#programmatic-usage)
- [Troubleshooting](#troubleshooting)

## Quick Start

The commands run a benchmark with plan capture, view a specific plan, and compare plans between two runs.

```bash
benchbox run --platform duckdb --benchmark tpch --scale 1 --capture-plans

benchbox show-plan --run benchmark_runs/latest/results.json --query-id q05

benchbox compare run_before.json run_after.json --include-plans
```

## Capturing Query Plans

### Basic Capture

Add the `--capture-plans` flag to any benchmark run:

```bash
benchbox run \
  --platform duckdb \
  --benchmark tpch \
  --scale 1 \
  --capture-plans
```

This captures a static (estimated) `EXPLAIN` plan for each query executed during the benchmark. The plan is
captured after measurement and the query is not re-executed. Add `--analyze-plans` to opt into
`EXPLAIN ANALYZE` plans with actual per-operator timing and cardinality on the engines that support it.

Plan capture applies to every adapter that provides a plan acquisition hook and a parser (see
"Capture Isolation" below). The table shows the capture statement for some common platforms. It does not say
how well a platform is tested; see [Evidence levels](#evidence-levels) for that. BigQuery is the one
side-effect engine that harvests its plan from the executed job rather than via `EXPLAIN`.

| Platform         | Default capture (estimated, no re-execution)           | With `--analyze-plans`                                          |
|------------------|--------------------------------------------------------|-----------------------------------------------------------------|
| DuckDB           | JSON (`EXPLAIN (FORMAT JSON)`)                         | `EXPLAIN (ANALYZE, FORMAT JSON)`                                |
| MotherDuck       | JSON (`EXPLAIN (FORMAT JSON)`)                         | `EXPLAIN (ANALYZE, FORMAT JSON)`                                |
| GizmoSQL         | JSON (`EXPLAIN (FORMAT JSON)`)                         | `EXPLAIN (ANALYZE, FORMAT JSON)`                                |
| PostgreSQL       | JSON (`EXPLAIN (FORMAT JSON, VERBOSE)`)                | SELECT only: `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON, VERBOSE)` |
| CedarDB          | JSON (`EXPLAIN (FORMAT JSON, VERBOSE)`)                | SELECT only: `EXPLAIN (ANALYZE, FORMAT JSON, VERBOSE)`          |
| Hardcharger      | JSON (`EXPLAIN (FORMAT JSON)`)                         | SELECT only: `EXPLAIN (ANALYZE, FORMAT JSON)`                   |
| SQLite           | Text (`EXPLAIN QUERY PLAN`, `id\|parent\|detail` rows) | Not supported                                                   |
| Redshift         | Text (`EXPLAIN`)                                       | Not supported                                                   |
| Fabric Warehouse | Text (`SET SHOWPLAN_TEXT ON`)                          | Not supported                                                   |
| DataFusion       | Text (indented `EXPLAIN` output)                       | Not supported                                                   |

DuckLake uses the DuckDB capture path. Citus, ParadeDB, pg_duckdb, pg_mooncake and TimescaleDB use the
PostgreSQL capture path. Sharing a capture path or parser does not mean the engine has been tested.

Plans are captured using platform-specific commands and parsed into a unified logical representation.

### Evidence Levels

The table combines the [fixture inventory](https://github.com/BenchBox-dev/BenchBox/blob/bbae801566402a7773118ab6b0257430ce560259/tests/fixtures/query_plans/PROVENANCE.md)
with local checks and recorded plan replays for [BenchBox's comparison changes](https://github.com/BenchBox-dev/BenchBox/pull/5520).
Evidence applies only to the engine, execution mode and query shapes listed.

- **Live run**: capture ran against a running engine and the parsed plan was checked.
- **Recorded**: BenchBox parsed output saved from a real engine. This checks the parser, not a new
  connection to the engine.
- **Constructed**: tests parse samples written from documented or expected output. No engine produced them.
- **Unverified**: the capture path for this engine and mode has not been verified. A shared parser
  is not enough to establish support.
- **No capture**: the route records no plan.

SQL routes (`--platform` values):

| Routes | Evidence and limits |
|--------|---------------------|
| `trino`, `presto`, `clickhouse-server` | **Recorded and live run.** Trino 484, Presto 0.299 and ClickHouse 25.8.33.6 recordings; live plan assertions passed in a [scheduled CI run](https://github.com/BenchBox-dev/BenchBox/actions/runs/52188813131) |
| `duckdb`, `sqlite`, `postgresql`, `datafusion`, `cedardb`, `questdb` | **Recorded.** Field changes, export and reload. PostgreSQL does not print the limit value; SQLite's plan omits most expressions |
| `clickhouse-local`, `databend`, `doris`, `singlestore`, `spark` | **Recorded.** chDB 3.7.2, Databend v1.2.881, Doris 4.0.3 (capture uses `EXPLAIN SHAPE PLAN`), SingleStore 10.8.1, Spark 4.2.0 local mode |
| `gizmosql`, `hardcharger` | **Live run, single node only.** One filtered, grouped scan on GizmoSQL 1.42.5 and Hardcharger 2.15.1, estimated and analyzed. No distributed plans |
| `bigquery`, `firebolt`, `redshift`, `snowflake`, `synapse` | **Unverified capture.** Tests use constructed examples. Replaying published output can check individual fields, not the current driver or complete plan |
| `fabric_dw` | **Constructed, unverified.** A Warehouse XML plan does not verify the text format requested by the adapter |
| `ducklake` | **Live run, local catalog only.** DuckDB 2.0.1 with DuckLake. A filtered, grouped scan retained its table name and distinguished a changed predicate |
| `pyspark` | **Live run, local mode only.** PySpark 4.2.0 on a Parquet view. The scan, filter, group key and aggregate survived export and reload |
| `lakesail` | **Recorded.** TPC-H Q1–Q22 SQL plans. Q8 needed saved operator details because the recorded text was cut short |
| `paradedb`, `timescaledb` | **Live run, one-off local check.** PostgreSQL 18.6, 29–30 December 2026: all 12 kinds of query change detected. A custom scan without visible child steps cannot establish equality |
| `pg-duckdb` | **Live run, one-off local check.** PostgreSQL 18.1 with pg_duckdb 1.1.0, 29 December 2026. Filter, grouping, `HAVING`, join and limit queries, with and without `ANALYZE`: all 10 repeats matched and all 10 changed queries differed |
| `pg-mooncake` | **Live run, one-off local check.** pg_mooncake on PostgreSQL 18.0, 29–30 December 2026: all 12 kinds of query change detected |
| `citus` | **Live run, single node only. Not comparable.** PostgreSQL 17.6 with Citus 13.2-1, 29 December 2026. BenchBox reads the plans but refuses to compare them, because Citus prints one worker task by default. No multi-node check; `citus.explain_all_tasks` is untested |
| `motherduck` | **Unverified capture.** |
| `velox` | **Recorded, partial.** [Spark 4.0.2 with Gluten 1.6.0](https://github.com/BenchBox-dev/BenchBox/actions/runs/51698081949/job/159812590664) produced an extended plan and native physical plan fragments. This does not verify a complete native capture |
| `athena`, `starburst`, `clickhouse-cloud`, `clickhouse` (deprecated), `databricks`, `databricks-df` | **Unverified capture.** The Photon examples below came from DataFrame runs, not SQL capture |
| `athena-spark`, `dataproc`, `dataproc-serverless`, `emr-serverless`, `fabric-lakehouse`, `fabric-spark`, `glue`, `influxdb`, `quanton`, `snowpark-connect`, `starrocks`, `synapse-spark` | **No capture.** |

DataFrame routes:

| Routes | Evidence and limits |
|--------|---------------------|
| `polars`, `datafusion` | **Recorded and tested on real frames.** Polars reports the optimized plan, which does not show GPU or streaming execution |
| `lakesail` | **Recorded.** Spark Connect plans from pysail 0.7.3 |
| `pyspark` | **Live run, local mode only.** PySpark 4.2.0. A separate DataFrame check on the Parquet view reproduced the same plan and distinguished a changed filter |
| `pandas`, `dask`, `cudf` | **No capture.** |
| `databricks`, `databricks-df` | **Recorded parser checks only.** Photon Q1 and Q3 plans from DataFrame runs. The DataFrame adapter factory cannot select these routes |
| `athena-spark`, `dataproc`, `dataproc-serverless`, `emr-serverless`, `fabric-spark`, `glue`, `quanton`, `snowpark-connect`, `synapse-spark` | **Unavailable.** Listed as DataFrame platforms, but the DataFrame adapter factory cannot select them |

### Performance Impact

The default capture issues a static `EXPLAIN` that does not execute the query, so its overhead is on the order
of milliseconds per query (typically ~1-5 ms). The capture runs after all timed queries finish, so it never
inflates measured query times, with or without `--analyze-plans`.

`--analyze-plans` opts into post-measurement `EXPLAIN ANALYZE` on the engines that support it (see the
capture table above). Each captured SELECT is re-run once, so the overhead is approximately
**1× query cost** per captured plan, outside the measured window: a 2-second query costs about 2 extra
seconds of capture time. `--no-analyze-plans` forces the estimated default explicitly.

- **PostgreSQL** (DML — INSERT/UPDATE/DELETE/MERGE): always uses `EXPLAIN (FORMAT JSON, VERBOSE)` without ANALYZE, even
  with `--analyze-plans`, so writes are never executed twice. Overhead is low (~1-5 ms, estimated plan only).
  Note: PostgreSQL `EXPLAIN` does not accept `COPY`, so COPY statements are not plan-captured.
- **SQLite, Redshift, Fabric Warehouse, DataFusion**: BenchBox captures estimated plans only, ~1-5 ms per query.

The actual values shown for an analyzed plan do not mean the same thing on every engine, and none replaces
the measured query time:

| Engine | Meaning of values in an analyzed plan |
|--------|---------------------------------------|
| DuckDB, GizmoSQL (local) | Time for that step only, summed over threads |
| PostgreSQL | Milliseconds per loop, including child steps |
| CedarDB | Rows per operator; CedarDB times pipelines, not operators |
| MotherDuck, Hardcharger | Row counts only; the meaning of their timings is not verified |

For PostgreSQL wrappers, these values do not describe work inside an embedded DuckDB plan.

In all cases:

- Benchmark timing measurements are unaffected (plan capture runs after the timed execution)
- Failed plan captures are recorded as plan capture errors and counted in `plan_capture_failures`; they don't halt execution unless strict plan capture is enabled

### Capture Isolation (the canonical post-measurement phase)

Query plan capture is a **fully separate, fully isolated** concern from the timed measurement run.
There is exactly **one capture path** for every EXPLAIN-based engine: a single post-measurement
phase that runs after all timed queries of *every* test type (power, throughput, maintenance,
combined) complete. After measurement, BenchBox issues one `EXPLAIN` pass over the
successfully-executed queries on the measurement connection and merges the resulting
`plan_fingerprint` / `query_plan` back into each query result. This means:

- **A deferred phase for every adapter that opts in.** `plan_capture_phase_eligible` is a *timing*
  mechanism: it says that the adapter's plan is captured in this deferred post-measurement phase instead of
  inline with the timed query. It is not a capability claim. Whether a plan is actually produced depends on the
  adapter providing an `EXPLAIN` acquisition hook (`get_query_plan`) and a parser (`get_query_plan_parser`).
  Adapters that provide both include DuckDB, MotherDuck, PostgreSQL, Redshift, SQLite, DataFusion, ClickHouse,
  Athena, Presto/Trino/Starburst, Spark, Databricks, Snowflake, Firebolt, Doris, SingleStore, Databend,
  Azure Synapse and Fabric. A missing hook, a missing parser, an `EXPLAIN` failure or a parse failure is
  recorded as a plan capture error for that query and counted in `plan_capture_failures`; with strict plan
  capture (`--plan-config strict:true`) it raises instead.
- **No EXPLAIN on the measurement path.** Capture never interleaves with a timed query or holds the
  connection between measured queries — the `EXPLAIN` pass runs strictly after the timed loop, so
  measured per-query execution times are never inflated by capture cost, for any test type.
- **Static `EXPLAIN` by default; `analyze_plans` is the one capture-detail knob.** Without a flag, capture
  issues a static (estimated) `EXPLAIN` after measurement and never re-executes a query.
  `--analyze-plans` opts into a post-measurement `EXPLAIN (ANALYZE)` re-run of each SELECT where the engine
  supports it (see the capture table above), so captured plans carry actual row counts and, on some engines,
  timing (~1× extra query cost, outside the measured window). `--no-analyze-plans` forces the
  estimated default. The structural `plan_fingerprint` is identical either way (it excludes timing and
  estimates by design); the measured execution times in the result bundle remain the authoritative timings.
  **Note:** only engines whose `EXPLAIN` has an ANALYZE mode honour the knob. SQLite
  (`EXPLAIN QUERY PLAN`), DataFusion, Redshift (plain `EXPLAIN`) and Fabric Warehouse (`SHOWPLAN_TEXT`)
  captures are always static, estimated plans, and `analyze_plans` is a no-op for them.
- **DML runs exactly once.** Even with `--analyze-plans`, an INSERT/UPDATE/DELETE/MERGE/COPY (or
  CTAS / `SELECT ... INTO`) query is never re-executed: the shared `is_dml_query` write guard downgrades it
  to a plain, non-`ANALYZE` `EXPLAIN`.
- **Capture scope.** BenchBox skips warmups. A single plan can represent repeated executions;
  check the recorded iteration, run and stream before matching it to a timing. `--plan-config queries:<ids>`
  restricts *which* queries are captured in DataFrame mode and on DataFusion SQL. In v0.6.1, DuckDB,
  SQLite and most other SQL platforms ignore it and capture every query. To limit capture there, use
  `--queries <ids>`, which also limits which queries run.

The single genuine exception is **BigQuery**: it has no `EXPLAIN` statement (the real plan and
stage timing are only available from the executed `QueryJob`), so it sets
`plan_capture_phase_eligible = False` and harvests its plan from the completed job rather than
through the isolated phase. `analyze_plans` is a no-op for it.

#### Side-effect engines: classification and policy

Engines are classified by one test: can a standalone `EXPLAIN` reproduce the plan
(isolatable), or is the plan only available as a side effect of the executed
query (side-effect-only)?

| Engine | Class | Reason |
|---|---|---|
| BigQuery | Side-effect-only (the one exception) | No `EXPLAIN`; plan/stage timing live on the executed `QueryJob` |
| Snowflake | Isolatable (`EXPLAIN USING JSON`) | Separate statement |
| Spark / Databricks | Isolatable (`EXPLAIN EXTENDED`) | Static plan; Spark can shorten fields |
| Azure Synapse | Isolatable (`EXPLAIN` XML) | Separate statement |
| Firebolt | Isolatable (`EXPLAIN`) | Separate statement |
| Fabric Warehouse | Isolatable (`SET SHOWPLAN_TEXT ON`) | Separate session setting |
| LakeSail | Isolatable (`EXPLAIN EXTENDED`) | Static plan |

For BigQuery, BenchBox reads the plan from the already-executed job's `query_plan`,
so capture keeps actual-execution detail and never runs the query a second time
(which would cost money). If the completed job exposes no plan stages, capture
reports `explain_failed`. Every other engine with plan capture uses the isolated path.

#### Mid-run data mutation: reconstructing the plan

Post-measurement capture does not keep the plan the optimizer used while the query ran. It issues a fresh
`EXPLAIN` for each recorded query after the timed loop and attaches the resulting plan to the result row, so
the plan is *reconstructed* against the data state at the moment of capture. For a **read-only** workload that
is the exact data state every query was measured against, so captured plans and their cardinality estimates
match what the optimizer saw. Standard TPC-H/TPC-DS **power** and **throughput** sets are `SELECT`-only, so
this is always true for them.

A workload that **mutates data mid-run** would otherwise break that guarantee. In **combined mode**
the order is *power → throughput → maintenance*: the maintenance step (TPC-H RF1/RF2 inserts+deletes,
TPC-DS data maintenance) changes table cardinalities, so a single capture pass at the very end would
`EXPLAIN` the power/throughput read queries against the **post-maintenance** data — describing a plan
the optimizer never chose during measurement.

BenchBox resolves this by capturing **before the mutation**. A capture *checkpoint* runs at the start
of the maintenance phase — after the read phases, before any maintenance write — so the
power/throughput plans are EXPLAINed against the pre-maintenance state they were measured against.
The maintenance writes themselves are then captured in the final post-measurement pass (downgraded to
a plain, non-`ANALYZE` `EXPLAIN`, so they are never re-executed). Each query is still captured exactly once,
and plans are attached to result rows once, at the end. The checkpoint runs strictly between phases —
never inside a timed query or a concurrent throughput stream — so measured timings are unaffected.

Capture is driven by the recorded-query buffer (every distinct query that succeeded during the timed
run), and each captured plan is attached to its result row by the exact recorded query - including the
TPC power/throughput drivers, which carry the recorded query's key through their result rows, so each
seed-varied stream attaches its own plan rather than falling back to an id-only match. A row that
somehow lacks the key (a bespoke driver that cannot supply one) falls back to matching by bare query id,
which only succeeds when that id maps to a single executed SQL variant.

The `.plans.json` companion holds one entry per `(query, stream, test_type)`. Streams are never
deduplicated or last-writer-wins collapsed, so every stream's plan and fingerprint survive a result-file
round trip (`show-plan`, `compare --include-plans`). Each entry records the `iteration` and `run_type`
of the execution it was captured from, and a reloaded result attaches the plan (SQL included) only to the
row with that iteration and run type. There are no per-iteration `@N` keys.

When DataFrame executions that share one companion entry captured different plans, the entry also carries
`fingerprint_varied: true` and `fingerprint_variants`, a list of `{fingerprint, iteration, run_type}` objects with one
item per distinct fingerprint. The entry's own `plan` and `fingerprint` are those of the last execution captured. The
Results Explorer shows the variants as a plan-stability warning above the plan, and shows a capture-failure message in
place of the plan when a companion holds only plan capture errors.

> **Bespoke DML query sets.** A *bespoke* query set that runs an `INSERT`/`UPDATE`/`DELETE` partway
> through and then more `SELECT`s has no maintenance phase boundary and no pre-mutation checkpoint. Its
> mid-run mutations are captured against the **end-of-run** state, so the later reads are explained after
> every mutation has been applied. Keep data-mutating steps in a maintenance phase (or a separate run) when
> you need read-query plans and fingerprints to reflect their measured data state.

### Captured Fields

Each query result includes three plan-related fields when `--capture-plans` is active:

| Field | Type | Description |
|-------|------|-------------|
| `query_plan` | `QueryPlan \| None` | Parsed logical plan tree; `None` if capture failed or was skipped |
| `plan_fingerprint` | `str \| None` | SHA-256 of the plan's normalized logical structure; `None` when `query_plan` is `None` |
| `plan_capture_time_ms` | `float \| None` | Wall-clock milliseconds spent on plan capture (excludes the *timed* benchmark execution; see note below) |

`plan_fingerprint` is `None` when `query_plan` is `None`. Both are `None` when `--capture-plans` is
not set or when the query was excluded by `--plan-config`.

> **`plan_capture_time_ms` is the full capture cost, including the `EXPLAIN` statement — not parse-only.**
> Plan capture runs in a separate post-measurement phase, so it never affects the timed benchmark
> result. With the default static `EXPLAIN` the value is small (~milliseconds), because no query runs. With
> `--analyze-plans` on an engine that supports it, `EXPLAIN ANALYZE` **re-executes
> the query**, so `plan_capture_time_ms` is roughly the query's own runtime plus parsing (~1× query cost).

### DataFrame Plan Capture

`--capture-plans` also applies to DataFrame-mode runs. Support differs by engine:

The table shows what BenchBox produces when capture succeeds. For how each route has been tested, see
[Evidence levels](#evidence-levels).

| Engine | Capture result | `plan_format` | Fingerprint |
|--------|----------------|---------------|-------------|
| Polars, DataFusion, PySpark, LakeSail | Structured plan DAG for `compare --include-plans` | `dag` | `plan_fingerprint`, plus `plan_fingerprint_normalized` with `--normalize-plan-literals` |
| Pandas, Dask, cuDF | Unsupported | — | None |

If BenchBox cannot parse a captured plan, a private result can keep the raw text with `plan_format` `text`. The
`plan_fingerprint` is then a hash of that text (`fingerprint_kind: "text"`), and `compare --include-plans`
cannot compare the plan. Polars plans that earlier releases saved as text are parsed when the result is
loaded, so they can be drawn and compared too. New public exports withhold raw plan text and plan-capture
error messages. A text-only plan is reported as `raw_plan_withheld`. Structured plans keep most expressions
from the query, including the values in them, so read a plan file before you share plans of private queries.

Every captured DataFrame plan carries `plan_capture_time_ms`. For Polars, DataFusion, PySpark and LakeSail,
capture runs after collection, and its time is excluded from the measured execution time. Pandas, Dask and
cuDF have no plan to capture, so each query records a plan capture error with reason `unsupported`, counted
in `capture_failures`; strict plan capture raises instead.

`plan_capture_failures` (`capture_failures` in the companion) counts distinct query IDs with at least one
uncaptured execution, the same unit as `plans_captured`, not individual executions. `show-plan` draws structured plans as a tree and prints the raw text of any plan kept as text.

## Viewing Plans

On a Results Explorer result page, select **View query plans** under **Execution
plans**. The **Captured plan** menu distinguishes streams, official power runs,
and measured iterations when the published plan file records them separately.
If repeated executions share a plan, the file can contain one representative
capture rather than an entry for every iteration. Older files can show a
fingerprint history without a selectable plan for each fingerprint.

### Tree View (Default)

Display a plan as an ASCII tree:

```bash
benchbox show-plan \
  --run results.json \
  --query-id q05
```

Output example:

```text
Query Plan: q05
Platform: duckdb
Cost: 500.25 | Rows: 50

└── Aggregate (aggs=[COUNT(*), SUM(o_totalprice)])
    └── Join (type=inner)
        ├── Filter (filter='o_orderdate > '2023-01-01'')
        │   └── Scan (table=orders)
        └── Scan (table=customer)
```

### Summary View

Show statistics without the full tree:

```bash
benchbox show-plan \
  --run results.json \
  --query-id q05 \
  --format summary
```

Output example:

```text
Query: q05 (duckdb)
Total Operators: 5
Max Depth: 3
Estimated Cost: 500.25
Estimated Rows: 50

Operator Breakdown:
  Scan: 2
  Filter: 1
  Join: 1
  Aggregate: 1
```

### JSON Export

Export plan for programmatic analysis:

```bash
benchbox show-plan \
  --run results.json \
  --query-id q05 \
  --format json > plan_q05.json
```

### Visualization Options

Control tree display. The first command is a compact view without operator properties. The second limits the tree
depth for very complex plans.

```bash
benchbox show-plan --run results.json --query-id q05 --compact --no-properties

benchbox show-plan --run results.json --query-id q05 --max-depth 3
```

## Comparing Plans

### Compare Single Query

Compare the same query between two benchmark runs:

```bash
benchbox compare results_duckdb.json results_datafusion.json --include-plans
```

Output example:

```text
================================================================================
QUERY PLAN COMPARISON
================================================================================

Left:  q05 (duckdb)
Right: q05 (datafusion)

Plans are very similar (85.3% similarity)

Similarity Metrics:
  Overall:     85.3%
  Structural:  100.0%
  Operator:    100.0%
  Property:     66.7%

Operators: 5 (left) vs 5 (right)
  Matching:   4
  Property mismatches: 1

Property Differences (1):
  • Join type: inner ≠ hash_join

================================================================================
```

### Compare All Queries

Compare all queries from two runs:

```bash
benchbox compare before_optimization.json after_optimization.json --include-plans
```

Output example:

```text
┌───────┬────────────┬──────────┬──────────┬─────────────┬─────────────────────┐
│ Query │ Similarity │ Type Diff│ Prop Diff│ Struct Diff │ Status              │
├───────┼────────────┼──────────┼──────────┼─────────────┼─────────────────────┤
│ q01   │     98.5%  │    -     │    1     │      -      │ ✓ Nearly Identical  │
│ q02   │    100.0%  │    -     │    -     │      -      │ ✓ Nearly Identical  │
│ q03   │     87.2%  │    1     │    2     │      -      │ ≈ Very Similar      │
│ q05   │     45.8%  │    5     │    3     │      2      │ ✗ Different         │
└───────┴────────────┴──────────┴──────────┴─────────────┴─────────────────────┘

Summary: 4 queries compared
  Nearly Identical (≥95%): 2
  Very Similar (75-95%):   1
  Different (<50%):        1
```

### Regression Detection

Show only queries with significant plan changes:

```bash
benchbox compare version_1.2.json version_1.3.json \
  --include-plans --plan-threshold 0.9
```

This shows only queries with <90% similarity, helping identify potential regressions.

### JSON Export

Export comparison results for further analysis:

```bash
benchbox compare run_a.json run_b.json \
  --include-plans --format json > comparison_results.json
```

## Understanding Plan Differences

### Similarity Metrics

The comparison engine provides four similarity scores:

1. **Overall Similarity (0-100%)**
   - Weighted average of all metrics
   - Formula: 40% structural + 40% operator + 20% property
   - Best indicator of plan similarity

2. **Structural Similarity**
   - Measures tree structure matching
   - Counts operators at each level
   - 100% = same number of operators at each level

3. **Operator Similarity**
   - Measures operator type matching
   - Compares Scan, Join, Filter, Aggregate, etc.
   - 100% = all operators have matching types

4. **Property Similarity**
   - Measures property matching when types match
   - Compares table names, join types, filters, etc.
   - 100% = all properties identical

### Difference Types

**Type Mismatches:**

- Different operator types at same position
- Example: `Scan` vs `IndexScan`
- Often indicates algorithmic differences

**Property Mismatches:**

- Same operator type, different properties
- Example: `INNER JOIN` vs `LEFT JOIN`
- Usually indicates optimizer choices

**Structure Mismatches:**

- Different tree structure
- Example: Different number of children
- Indicates major plan reorganization

### Interpretation Guide

| Similarity | Interpretation | Common Causes |
|------------|----------------|---------------|
| ≥95% | Nearly Identical | Minor property changes, equivalent optimizations |
| 75-95% | Very Similar | Different join orders, equivalent algorithms |
| 50-75% | Somewhat Similar | Different optimization strategies, same query |
| <50% | Different | Major algorithmic differences, possibly different queries |

## Programmatic Usage

### Python API

For two results with a single measured execution of Q1 each, keep the plan companions beside the
result files. Load the same query from each run and check comparability before reading the score:

```python
from benchbox.core.query_plans.comparison import compare_query_plans
from benchbox.core.query_plans.visualization import render_plan
from benchbox.core.results.loader import find_plan_execution, load_result_file


def load_plan(path, query_id):
    result, _ = load_result_file(path)
    row = find_plan_execution(result, query_id)
    if not row or not row.get("query_plan"):
        raise ValueError(f"No structured plan for {query_id} in {path}")
    return row["query_plan"]


plan1 = load_plan("baseline.json", "Q1")
plan2 = load_plan("current.json", "Q1")
print(render_plan(plan1))
comparison = compare_query_plans(plan1, plan2)
print(comparison.summary)
if comparison.comparable:
    print(f"Similarity: {comparison.similarity.overall_similarity:.1%}")
```

### Custom Analysis

Traverse plan trees programmatically:

```python
from benchbox.core.results.query_plan_models import LogicalOperatorType


def count_scans(plan):
    def count_in_operator(op):
        count = 1 if op.operator_type == LogicalOperatorType.SCAN else 0
        if op.children:
            for child in op.children:
                count += count_in_operator(child)
        return count

    return count_in_operator(plan.logical_root)

num_scans = count_scans(plan1)
print(f"Total scans: {num_scans}")
```

### Plan Fingerprints

Use `compare_query_plans` rather than testing fingerprint strings for equality. Two incomplete plans
can have matching fingerprints even when important steps differ. BenchBox reports **not comparable**
for incompatible fingerprint versions and for known gaps such as:

- Spark shortened a filter or field list, as in the recorded Photon Q3 plan.
- ClickHouse omitted the actions needed to interpret a step.
- A PostgreSQL custom scan may hide nested execution steps.

Plan history skips plans with these known gaps. For Spark, increase the metadata or field limit that
caused the truncation. For ClickHouse, capture with action details. Then compare fresh captures.

Some query changes do not show in a comparison. These engines do not print the details needed to
tell them apart:

- DuckDB: named calculations, and which external file a scan reads.
- ClickHouse server 26.8.46.6: a null-safe join looks the same as an ordinary join, and constant
  output values are not printed.
- Polars DataFrame: the columns of `unique()`, and null-safe joins.
- QuestDB 10.4.0: output columns, including inside joins and set operations.

For CedarDB, the BenchBox parser misses a changed column inside `UNION ALL`.

These limits, and the December 2026 results in the table above, come from one-off local checks of
small tables on one Mac, not from a benchmark run or a CI job. No hosted engine was checked.
`databricks` shares the Spark parser and stays unverified.

## Troubleshooting

### Plan Not Captured

**Symptom**: Warning message "No query plan captured for query"

**Causes**:

1. Forgot `--capture-plans` flag during benchmark
2. Platform doesn't support plan capture
3. Parser error (check logs for details)

**Solution**: ensure `--capture-plans` is included, and check which platforms support capture:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 1 --capture-plans

benchbox platforms
```

### Parser Errors

**Symptom**: Plan capture succeeds but plan is None

**Causes**:

1. EXPLAIN output format changed in newer platform version
2. Complex query with unusual operators
3. Platform-specific EXPLAIN extensions

**Solution**:

- Check benchmark logs for detailed error messages
- File an issue with the EXPLAIN output for investigation
- Plan capture failures are recorded as plan capture errors and don't halt benchmark execution unless strict plan capture (`--plan-config strict:true`) is enabled

### Performance Issues

**Symptom**: Benchmark runs noticeably slower with `--capture-plans`

**Expected Impact**:

- Default (all engines): ~1-5 ms per query (static `EXPLAIN`, no re-execution)
- `--analyze-plans` on engines that support it: ~1× query cost per captured SELECT, which is re-executed
- DML queries: ~1-5 ms (never re-executed; plain `EXPLAIN`)

**If `--analyze-plans` overhead is too high**:

1. Drop `--analyze-plans` (or pass `--no-analyze-plans`) to capture estimated plans (~1-5 ms, no re-execution)
2. Use `--queries <ids>` to run and capture only a subset of queries during development. In v0.6.1, most SQL platforms ignore `--plan-config queries:<ids>`

**If overhead exceeds 10ms per query on Redshift/DataFusion/SQLite**:

1. Check if disk I/O is bottleneck (plan serialization)
2. Verify platform EXPLAIN performance

### Memory Usage

**Symptom**: High memory usage with plan capture

**Typical Plan Size**: 1-10 KB per query in memory, 10-100 KB serialized

**For large benchmarks (TPC-DS 99 queries)**:

- Memory: ~10 MB for all plans
- Disk: ~10 MB added to results JSON

If memory is constrained, consider running with `--phases power` to capture fewer queries.

### Comparison Shows No Differences

**Symptom**: Plans appear different visually but comparison shows 100% similarity

**Cause**: Comparison ignores non-structural properties like:

- Operator IDs (internal identifiers)
- Cost estimates (platform-specific)
- Row count estimates

**This is intentional** - comparison focuses on logical plan structure, not execution details.

To compare costs/estimates, examine the JSON export directly.

## Best Practices

### Development Workflow

1. **Capture baseline**: Run benchmark with `--capture-plans` and save results
2. **Make changes**: Modify queries, update database, change configuration
3. **Capture new run**: Run same benchmark again with `--capture-plans`
4. **Compare**: Use `benchbox compare --include-plans` to identify changes
5. **Investigate**: For significant differences, use `show-plan` to inspect details

### Cross-Platform Analysis

The first two commands run the same benchmark on different platforms. The `compare` commands compare the plans, and
the second shows only the most-changed plans.

```bash
benchbox run --platform duckdb --benchmark tpch --scale 1 --capture-plans
benchbox run --platform datafusion --benchmark tpch --scale 1 --capture-plans

benchbox compare benchmark_runs/duckdb_*/results.json \
  benchmark_runs/datafusion_*/results.json --include-plans

benchbox compare benchmark_runs/duckdb_*/results.json \
  benchmark_runs/datafusion_*/results.json \
  --include-plans --plan-threshold 0.9
```

### Regression Testing

Gating on timings and inspecting plan changes are separate steps.

**Timing gate.** `--fail-on-regression` makes `benchbox compare` exit 3 when a query or an aggregate timing slows by more
than the threshold, or when a query is missing or failed in the current run. Without this option a slowdown does not
change the exit code. Any other non-zero code means the comparison did not complete, for example 4 when the two runs
cannot be compared.

```bash
benchbox compare baseline.json current.json --fail-on-regression 10%
status=$?

if [ "$status" -ne 0 ]; then
    echo "Timing gate failed (exit $status)"
    exit "$status"
fi
```

**Plan changes.** `--include-plans` reports how the captured plans differ. It is not a gate: changed plans do not change
the exit code. Both runs need `--capture-plans`, and each result file needs its plans file beside it (`baseline.json`
with `baseline.plans.json`).

```bash
benchbox compare baseline.json current.json \
  --include-plans --plan-threshold 0.95 \
  --format json > plan_report.json
```

In `plan_report.json`, `plan_comparison.plans_changed` counts the queries whose plans differ, and
`plan_comparison.query_plans` lists those with similarity below the threshold.

## Advanced Topics

### Plan Fingerprints

Plans are fingerprinted using SHA-256 of the normalized logical structure:

- **Included**: Operator types, table names, join type and join conditions, filters, aggregates, grouping keys, sort keys, projections, limits, and child structure
- **Excluded**: Operator IDs, costs, row and cardinality estimates, timing, and physical metadata

For [comparable plans](#plan-fingerprints), matching fingerprints mean matching recorded logical structure,
not an identical physical plan. Scan methods, join algorithms and other physical details are not part of the hash.

#### Stability contract

`plan_fingerprint` is designed for **structural comparison**, not cost comparison:

| Change | Fingerprint effect |
|--------|--------------------|
| Same captured logical structure and fingerprint version | **Same fingerprint** |
| Stats refresh / `VACUUM ANALYZE` (no plan change) | **Same fingerprint** |
| Adding an index that is not used by the query | **Same fingerprint** |
| Adding an index the planner starts using | **May differ** — only when it changes the *logical* structure (e.g. an index join replacing a hash join). A pure scan-method switch (Seq Scan → Index Scan on the same table) keeps the **same fingerprint** when the filter conditions stay the same, because scan variants normalize to a logical `Scan` and physical operator details are excluded from the hash. Use `compare --include-plans` or the physical-plan details to detect scan-method changes. |
| Engine minor version upgrade with no plan change | **Usually same** — not guaranteed across major versions |
| Plan saved by BenchBox v0.6.0 or earlier, compared with one from v0.6.1 or later | **Not comparable** — v0.6.1 keeps more plan detail and uses a new fingerprint version, so `compare --include-plans` reports the pair as not comparable. Polars plans saved as text are the exception. |
| `analyze_plans=true` vs `analyze_plans=false` (DuckDB) | **Same fingerprint** — timing/cardinality excluded from hash |
| Same query, **different benchmark seed** (data-driven filter literal) | **Differs by default** — filter/join/projection *literals* are part of the hash, so a seed-varied threshold (`l_quantity < 1234.56` vs `< 2345.67`) changes the fingerprint even though the plan shape is identical. Use literal normalization (below) for seed-independent comparison. |

**What fingerprint equality does NOT guarantee:**

- That query performance is the same (costs may differ with identical logical structure)
- That the plan is optimal for the current data distribution
- Stability across major engine version upgrades

> **Cross-run comparison requires identical seeds (or literal normalization).**
> Because the default fingerprint embeds filter expression literals, comparing
> fingerprints across two runs that used *different* benchmark seeds produces false
> positives: a query whose only change is a seed-driven filter value (e.g.
> `customer_acctbal < 1234.56` → `< 2345.67`) appears "changed" when the plan shape
> did not. Either hold the seed constant across the runs you compare, or use the
> literal-normalized fingerprint below.

#### Literal normalization (seed-independent fingerprints)

Literal normalization is an **opt-in** structural fingerprint that masks numeric and
single-quoted string literals in the filter, join, and projection predicates to
`<NUM>` / `<STR>` before hashing. Two structurally identical plans whose only
difference is a seed-varied literal then share a fingerprint, so cross-run
regression detection stops flagging seed changes as plan changes. Identifier fields
— table names, group-by / sort keys, aggregation functions, operator and join types
— are **never** masked, so a genuine structural change still changes the fingerprint.

Normalization is opt-in and never alters the default `plan_fingerprint` (which stays
literal-sensitive, for users who intentionally track filter-threshold changes):

- **API:** `QueryPlanDAG.normalized_fingerprint` (a lazily-computed, cached property)
  or `compute_plan_fingerprint(normalize_literals=True)` returns the masked hash;
  `LogicalOperator.get_structural_signature(normalize_literals=True)` exposes the
  underlying signature.
- **Cross-run metadata:** `create_plan_metadata_from_results(..., normalize_literals=True)`
  records the normalized fingerprint per query for seed-independent comparison.

**Recommended use:**

- Within a single run: deduplicate identical plans across concurrent streams
- Cross-run regression detection: flag queries where the fingerprint changed between runs on the same engine version
- Cross-platform comparison: use `compare --include-plans` for structural similarity; fingerprints will differ across platforms

### Literal-Normalized Fingerprints

By default the fingerprint includes literal constants (filter values, limits, etc.),
so two queries that differ only in their parameter substitutions produce different
fingerprints. Pass `--normalize-plan-literals` (together with `--capture-plans`) to
*also* record a literal-normalized fingerprint that collapses such queries to the
same value:

```bash
benchbox run --platform duckdb --benchmark tpch --capture-plans --normalize-plan-literals
```

When enabled, each captured plan in the `*.plans.json` companion file gains a
`fingerprint_normalized` key alongside the default `fingerprint`. The default
fingerprint is never changed. Literal normalization replaces string/date literals
and standalone numeric literals (and `LIMIT`/`OFFSET` counts) with a placeholder
while preserving identifiers, so structurally identical queries with different
constants share a normalized fingerprint.

The capability is also available programmatically:

`plan_fingerprint` is literal-sensitive (the default). `normalized_fingerprint` is literal-normalized.

```python
plan.plan_fingerprint
plan.normalized_fingerprint
plan.compute_plan_fingerprint(normalize_literals=True)
```

### Comparison Algorithm

The comparison engine uses:

1. **Fast path**: SHA256 fingerprint comparison (O(1))
2. **Full comparison**: BFS tree traversal (O(n×m) where n, m = tree sizes)
3. **Similarity scoring**: Multi-dimensional metrics based on operator matching

### Platform-Specific Notes

**DuckDB**:

- Uses `EXPLAIN (FORMAT JSON)` by default, which captures the estimated plan without executing the query
- `--analyze-plans` opts into `EXPLAIN (ANALYZE, FORMAT JSON)`, which adds actual per-operator timing
  (`operator_timing`) and cardinality (`operator_cardinality`) from real execution
- Captures logical and physical operators; parser handles both ANALYZE and estimated-plan schemas
- With `--analyze-plans` the query is re-executed at capture time (~1× query cost, in the isolated
  post-measurement phase)
- DML statements (INSERT/UPDATE/DELETE/MERGE/COPY) use `FORMAT JSON` without `ANALYZE` to
  prevent double-execution side effects
- Fingerprints exclude timing and estimates - structural comparisons are unaffected by this setting

**SQLite**:

- Uses `EXPLAIN QUERY PLAN`, returned as `id|parent|detail` rows under a `QUERY PLAN` header
- The parser builds the plan tree from the parent ids, so compound queries (`UNION`), subqueries and
  multi-table nested-loop scans keep their branching topology. Several top-level rows (for example sibling
  scans of a join) become children of a synthetic `Other` root; no binary join tree is invented
- Malformed rows, duplicate ids and dangling parent references fail parsing and are recorded as a plan
  capture error
- Fingerprints reflect the branching shape, so SQLite plan fingerprints captured before this change differ
  for any multi-node plan; do not compare them with fingerprints from newer runs
- No ANALYZE mode and limited cost information

**PostgreSQL**:

- Default capture is `EXPLAIN (FORMAT JSON, VERBOSE)`, which does not execute the query. With `--analyze-plans`,
  SELECT queries use `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON, VERBOSE)` — re-executes the query to collect
  actual timing and I/O statistics (~1× query cost overhead)
- DML queries (INSERT, UPDATE, DELETE, MERGE) always use `EXPLAIN (FORMAT JSON, VERBOSE)` without ANALYZE
  to prevent writing data twice (~1-5 ms overhead, estimated plan only). `COPY` is not
  plan-captured: PostgreSQL `EXPLAIN` does not accept `COPY` statements.
- Provides detailed cost estimates, row counts, and operator properties (estimates are excluded from the fingerprint)
- Supports all PostgreSQL node types (Seq Scan, Index Scan, Hash Join, etc.)
- Requires PostgreSQL 12+ for full JSON format support
- Note: adding an index can change the fingerprint for PostgreSQL plans. Both the `Filter` of a Seq Scan
  and the `Index Cond` of an Index Scan are captured, but an Index Scan can split one filter into an
  index condition and a remaining filter. Do not compare fingerprints across index additions on PostgreSQL.

**Redshift**:

- Unverified: the parser has not been checked against output from a Redshift cluster
- Uses text-based `EXPLAIN` output
- Operators prefixed with "XN" (e.g., XN Seq Scan, XN Hash Join)
- Includes distribution operators (DS_DIST_INNER, DS_BCAST_INNER, etc.)
- Cost and row estimates parsed from output

**DataFusion**:

- Uses indentation-based text format from `EXPLAIN`
- Prefers physical plan (operators ending in "Exec") over logical plan
- The parser reads `EXPLAIN ANALYZE` metrics (output_rows, elapsed_compute, etc.), but BenchBox capture runs
  plain `EXPLAIN`
- Common operators: ProjectionExec, FilterExec, HashJoinExec, AggregateExec

## Further Reading

- [Query Plans CLI Reference](../reference/cli/query-plans.md) - Programmatic usage
- [Platform Guide](../platforms/) - Platform-specific details
- [TPC-H Benchmark Guide](../benchmarks/tpc-h.md) - Query plan analysis examples

## Support

For issues or questions:

- [GitHub Issues](https://github.com/BenchBox-dev/benchbox/issues)
- Check logs in `benchmark_runs/` for detailed error messages
