---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: building-benchbox
post_number: 27
type: technical-challenge
requires_release: 0.6.0
tags: benchbox, query-plans, duckdb, polars, results-explorer, mcp, methodology
meta_description: "Capture query plans alongside BenchBox timings without skewing results, compare plans across upgrades or engines, and inspect published plans in the Explorer."
---

# Reading query plans alongside benchmark results

> BenchBox can now capture query plans that tells you what the database *actually* *did* alongside the benchmark timings that tell you how long the query took.

**TL;DR**: BenchBox v0.6.0 captures query execution plans outside the timed benchmark window and lets you inspect them in the terminal (`show-plan`), diff them across upgrades or engines (`compare --include-plans`), track plan stability over time (`plan-history`), browse them in the Results Explorer, and hand them to AI agents through the Model Context Protocol (MCP). Static plan capture adds +1.62% median wall time on TPC-H SF 1 and +2.06% on TPC-DS SF 1 on DuckDB without changing recorded query timings.

---

![Live BenchBox Results Explorer Execution plans panel for a published DuckDB TPC-H SF 1 run, showing the Captured plan selector set to Q1 stream 0 power run 1, the SHA-256 plan fingerprint, and the DuckDB operator tree from Project and Sort through PERFECT_HASH_GROUP_BY Aggregate to SEQ_SCAN on lineitem.](../images/v060_query_plans_explorer_hero.png)

A timing table tells you that query 5 slowed down by 35% after an engine upgrade, or that DuckDB beat DataFusion by 2x on a multi-table join. It does not tell you why. Without the execution plan, every slowdown looks the same: it could be a changed join order, a dropped filter pushdown, a missing index, or background CPU contention on the test machine.

Capturing a **query plan** (the database optimizer's tree of scans, filters, joins, and aggregates) alongside every benchmark run answers four practical engineering questions that timings alone cannot:

1. **Did the optimizer change its mind, or did the environment change?** BenchBox computes a **plan fingerprint** (a SHA-256 hash of the plan's logical structure) for each query. If latency jumps while the fingerprint stays identical, look at data volume, caching, or engine runtime changes. If the fingerprint changed, inspect the diff first.
2. **How do two engines solve the same query differently?** Comparing DuckDB against DataFusion or Polars side by side shows join algorithms, filter placement, and scan topology instead of leaving you to guess from a single millisecond figure.
3. **Where inside a slow query is the time going?** On engines that support it, BenchBox can record per-operator execution times and actual row counts after the timed run finishes, pinpointing the exact join or scan causing the bottleneck.
4. **Are your plans staying stable across releases and CI runs?** Automated plan comparison catches silent optimizer regressions and plan flapping before they turn into production incidents.

## Capturing plans without skewing your timings

Teams often skip query plan collection in benchmarks because they worry `EXPLAIN` calls will distort the measurements or re-run expensive queries. BenchBox isolates plan capture in a separate post-measurement pass after all timed queries complete. In combined runs that include write or maintenance phases, BenchBox captures read plans at a checkpoint before any data mutation begins, so the captured plans reflect the data state the timed queries saw.

Choose between two capture depths depending on what you need:

| Mode | CLI flag | What the engine runs | Extra wall time | Best for |
| --- | --- | --- | --- | --- |
| Estimated plan (default) | `--capture-plans` | Static `EXPLAIN` (no query re-execution) | ~1-5 ms per query (+1.62% median on TPC-H SF 1, +2.06% on TPC-DS SF 1 on DuckDB) | Routine benchmarks, CI regression checks, cross-engine plan diffs |
| Executed plan (opt-in) | `--capture-plans --analyze-plans` | `EXPLAIN ANALYZE` after timed runs (DuckDB, MotherDuck, PostgreSQL `SELECT`s, GizmoSQL) | ~1x query runtime, outside the timed window | Diagnosing where a slow query spends time and checking row-count estimates |

Recorded benchmark timings stay untouched in both modes because capture never runs inside the timed loop. Write queries (`INSERT`, `UPDATE`, `DELETE`, `MERGE`, `COPY`) automatically stay on static `EXPLAIN` even when `--analyze-plans` is enabled, so BenchBox never executes a data mutation twice. BigQuery is the one engine without a standalone `EXPLAIN` statement, so BenchBox reads the execution plan directly from the already-completed job without running or billing a second query.

![Lifecycle diagram of BenchBox deferred query plan capture: Timed Query Window with zero inline EXPLAIN calls and a pre-mutation checkpoint before maintenance writes, followed after the timer stops by the Deferred Capture Pass (--capture-plans static EXPLAIN at +1.62% TPC-H and +2.06% TPC-DS median wall time, or opt-in SELECT-only --analyze-plans), feeding benchbox show-plan, compare --include-plans, plan-history, Results Explorer, and MCP.](../images/v060_query_plans_lifecycle.png)

## Inspecting and comparing plans in the terminal

Once you run a benchmark with `--capture-plans`, BenchBox stores the plans beside your result bundle and gives you three commands to work with them.

### 1. Inspect a single plan with `show-plan`

Run a capture, then display any query's plan as an ASCII tree, an operator breakdown, or JSON:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 1 --capture-plans
benchbox show-plan --run results.json --query-id q05
benchbox show-plan --run results.json --query-id q05 --format summary
```

The default tree view lays out each operator, join type, and filter predicate (illustrative layout for a filtered join):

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

For large TPC-DS plans, pass `--compact --no-properties` or `--max-depth 3` to inspect the top-level join tree first, or `--format json` to feed the tree into your own scripts.

### 2. Diff runs across upgrades, tuning, or engines with `compare --include-plans`

To see which queries changed execution strategy between two engine versions, two tuning configs, or two different platforms, add `--include-plans` to `benchbox compare`:

```bash
benchbox compare baseline.json candidate.json --include-plans --plan-threshold 0.9
```

BenchBox compares plans on three dimensions:

- **Tree structure:** Whether operators have the same parent-child topology (catches join reordering and subquery rewrites).
- **Operator types:** Whether the same kind of operation appears at each node (for example, `Scan` vs `IndexScan`).
- **Operator properties:** Whether join types, target tables, filters, and aggregates match (for example, `INNER JOIN` vs `LEFT JOIN`).

Setting `--plan-threshold 0.9` filters the report to queries whose similarity dropped below 90%, keeping CI output focused on real shifts rather than noise.

One practical detail saves false alarms when comparing runs with different seeds: by default, filter constants (such as `o_orderdate > '1995-03-15'`) are included in the plan fingerprint so intentional threshold changes register. If your two runs use different benchmark seeds, pass `--normalize-plan-literals` during capture to record a second, seed-independent fingerprint alongside the default one, masking numeric and string literals while keeping table names, join types, and operator structure intact.

### 3. Catch unstable plans over time with `plan-history`

When you keep benchmark runs in a history directory, `benchbox plan-history` tracks every fingerprint change for a query across time and flags plans that oscillate back and forth:

```bash
benchbox plan-history --query-id q05 --history-dir ./plan_history --platform duckdb --check-flapping
```

Always scope `--platform` when a directory holds results from multiple engines so you are tracking one optimizer's stability rather than mixing two engines into one timeline.

## Reading plans in the Results Explorer and through MCP

You do not need to run a benchmark locally to benefit from query plans.

- **In the Results Explorer:** Published results on [benchbox.dev/results](https://benchbox.dev/results/) can now include captured plans right beside timings. Open a result page and select **View query plans** under **Execution plans** to read the operator tree, verify how a fast run worked (for example, checking the join mix across DuckDB's 76 join nodes in TPC-H SF 0.1), or compare DuckDB's operator tree against Polars's optimized lazy plan on the same query. When an official run executes a test phase more than once, the **Captured plan** menu lets you inspect each captured run separately.
- **Through AI assistants via MCP:** BenchBox's MCP server exposes `get_query_plan` (`result_file`, `query_id`, `format` set to `tree`, `summary`, or `json`, plus optional `stream` and `test_type` selectors). An agent helping you debug a slow query or review a CI regression can pull the exact plan tree and compare it against a baseline rather than guessing from timing summaries.

## What fingerprints guarantee, and where platforms differ

Knowing what plan capture does not tell you prevents misreading a green check:

- **Fingerprints track logical structure, not physical cost.** A matching fingerprint confirms the same logical plan shape (tables, joins, filters, aggregates, and tree structure). It excludes cost estimates, timings, and physical scan methods. If you add an index and want to confirm that a sequential scan switched to an index scan on the same table, inspect the tree with `show-plan` or run `compare --include-plans` rather than checking fingerprints alone.
- **SQL and DataFrame engines vary in plan detail.** On SQL workloads, DuckDB, MotherDuck, PostgreSQL, GizmoSQL, SQLite, DataFusion, and Redshift have mature structured parsers, and BenchBox supports `EXPLAIN` capture across major cloud warehouses as well (including Snowflake, Spark/Databricks, ClickHouse, Trino, and Athena). On DataFrame workloads, DataFusion, PySpark, LakeSail, and Databricks produce comparable plan trees; Polars records readable raw plan text for `show-plan` (not structurally compared); Pandas, Dask, and cuDF have no query planner.
- **Published Explorer coverage is growing incrementally.** Published bundles with plans start with DuckDB and Polars TPC-H runs (capturing power runs rather than every concurrent throughput stream to keep browser downloads compact) and expand as additional official runs refresh.

## Try it on your own workload

Capture plans on a quick local TPC-H run, inspect one query, and compare against a second run after changing an engine setting or version:

```bash
# Capture plans without skewing timings
benchbox run --platform duckdb --benchmark tpch --scale 0.1 --capture-plans

# Read the operator tree for Q5
benchbox show-plan --run benchmark_runs/results/<result_file>.json --query-id q05

# Compare two runs and flag queries whose plans shifted
benchbox compare baseline.json candidate.json --include-plans --plan-threshold 0.9
```

If you want per-operator timings and row counts while tuning a specific query, add `--analyze-plans --queries q05` to keep capture fast and focused.

## Sources

- [Query Plan Analysis guide](../features/query-plan-analysis.md)
- [`show-plan` and `plan-history` CLI reference](../reference/cli/query-plans.md)
- [BenchBox Results Explorer](https://benchbox.dev/results/)
