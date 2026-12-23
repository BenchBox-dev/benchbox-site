---
blogpost: true
date: December 23, 2026
author: Joe Harris
series: building-benchbox
post_number: 27
type: technical-challenge
requires_release: 0.6.0
tags: benchbox, query-plans, duckdb, polars, results-explorer, mcp, methodology
meta_description: "Capture query plans alongside BenchBox timings without skewing results, compare plans across upgrades or engines, and inspect published plans in the Explorer."
---

# Reading query plans alongside benchmark results

> A benchmark timing tells you how long a query took. A query plan shows how the database planned to get that number.

**TL;DR**: BenchBox v0.6.0 captures query execution plans outside the query timer and lets you inspect them in the terminal (`show-plan`), diff them across upgrades or engines (`compare --include-plans`), track plan stability over time (`plan-history`), browse them in the Results Explorer, and hand them to AI agents through the Model Context Protocol (MCP). Static power-only plan capture (`--plan-config scope:power`) added +1.62% median whole-command wall time on TPC-H SF 1 and +2.06% on TPC-DS SF 1 across three paired multi-phase DuckDB runs without changing recorded query timings.

---

![Live Results Explorer Execution plans panel for a published DuckDB TPC-H SF 1 run, showing Q1's operator tree, physical operators, and SHA-256 plan fingerprint.](./images/v060_query_plans_explorer_hero.png)

*(Open the [full-resolution Explorer capture](https://benchbox.dev/_images/v060_query_plans_explorer_hero.png) or inspect the live [DuckDB TPC-H SF 1 result](https://benchbox.dev/results/r/tpch-duckdb-sf1.0-20261217-948e6362) directly.)*

Suppose an illustrative timing table shows query 5 slowing down by 35% after an engine upgrade, or DuckDB beating DataFusion by 2x on a multi-table join. Without the execution plan, every slowdown looks the same: it could be a changed join order, a dropped filter pushdown, a missing index, or background contention on the test host.

Capturing a **query plan** (the database optimizer's tree of scans, filters, joins, and aggregates) alongside a benchmark run answers four practical engineering questions that timings alone cannot:

1. **Did the optimizer change the recorded plan?** BenchBox computes a **plan fingerprint** (a SHA-256 hash of the plan's recorded logical structure) for each query. A changed fingerprint tells you that some recorded part of the plan changed: with the query and parameters held constant, inspect the differences for changes in join order, filter placement, or operator choice. A matching fingerprint narrows the investigation to differences the fingerprint does not capture (physical operator choices, pushed filters, caching, or host contention).
2. **How do two engines solve the same query differently?** Comparing DuckDB against DataFusion or Polars side by side shows join types, filter placement, and scan topology instead of guessing from a single millisecond figure.
3. **Where inside a slow query is the time going?** On engines that support `EXPLAIN ANALYZE`, opt-in analyzed capture records per-operator execution times and actual row counts after the timed run finishes, pinpointing the exact join or scan causing the bottleneck.
4. **Are your plans staying stable across releases and CI runs?** Automated plan comparison and history tracking catch silent optimizer regressions and plan flapping before they turn into production incidents.

## Capturing plans without skewing your timings

Teams often skip query plan collection in benchmarks because they worry `EXPLAIN` calls will distort measurements or re-run expensive queries. BenchBox isolates plan capture outside the query timer. On EXPLAIN-based SQL engines, capture runs in a deferred post-measurement pass after timed queries finish (and in combined runs, a checkpoint captures read plans before maintenance writes begin so plans reflect the pre-mutation data state). BigQuery has no standalone `EXPLAIN`, so BenchBox harvests its plan from the completed job with no second billable query; local DataFrame engines capture plans after result collection outside the timed window.

Choose between two capture depths when you pass `--capture-plans`:

| Mode | CLI flag | What the engine runs | Extra wall time | Best for |
| --- | --- | --- | --- | --- |
| Estimated plan (default) | `--capture-plans` | Static `EXPLAIN` (planner estimate, no query re-execution) | ~1-5 ms per query (observed median +1.62% TPC-H SF 1 and +2.06% TPC-DS SF 1 whole-command wall time across three hosted-Linux multi-phase DuckDB runs with `--plan-config scope:power`; cold first samples were higher) | Routine benchmarks, CI regression checks, cross-engine plan diffs |
| Executed plan (opt-in) | `--capture-plans --analyze-plans` | `EXPLAIN ANALYZE` after timed runs (DuckDB, MotherDuck, PostgreSQL `SELECT`s, GizmoSQL) | ~1x query runtime, outside the query timer | Diagnosing where a slow query spends time and checking row-count estimates |

Recorded benchmark timings stay untouched in both modes because plan capture runs outside the query timer. Write queries (`INSERT`, `UPDATE`, `DELETE`, `MERGE`, `COPY`) automatically stay on static `EXPLAIN` even with `--analyze-plans`, so BenchBox never executes a data mutation twice.

![Lifecycle diagram of BenchBox query plan capture: timed queries run with zero inline EXPLAIN calls, read plans checkpoint before maintenance writes, and deferred capture runs outside the query timer to feed CLI commands, Results Explorer, and MCP.](./images/v060_query_plans_lifecycle.png)

## One reproducible terminal workflow

Here is a complete end-to-end workflow on DuckDB TPC-H SF 0.1: enable plan history up front, capture a baseline and a candidate run, inspect a real query tree, compare the two runs, and check plan stability.

### 1. Capture isolated runs with plan history enabled

Set `BENCHBOX_PLAN_HISTORY_DIR` before running and give every invocation a fresh results directory (`mktemp -d`) with `set -euo pipefail`, so a failed benchmark or unexpected file count stops the script immediately instead of reusing a stale result, while BenchBox appends every run to the shared history directory automatically alongside each `.plans.json` companion:

```bash
set -euo pipefail
export BENCHBOX_PLAN_HISTORY_DIR=./plan_history

pick_primary() {
  local dir="$1"
  local files=()
  while IFS= read -r f; do
    files+=("$f")
  done < <(find "$dir" -maxdepth 1 -type f -name 'tpch_sf01_duckdb_sql_*.json' ! -name '*.plans.json')
  if [[ "${#files[@]}" -ne 1 ]]; then
    echo "Expected 1 primary result in $dir, found ${#files[@]}" >&2
    return 1
  fi
  printf '%s\n' "${files[0]}"
}

BASE_DIR="$(mktemp -d)"
BENCHBOX_RESULTS_DIR="$BASE_DIR" \
  benchbox run --platform duckdb --benchmark tpch --scale 0.1 --seed 42 --capture-plans
BASELINE="$(pick_primary "$BASE_DIR")"

# After changing an engine version or configuration, capture a candidate run
CAND_DIR="$(mktemp -d)"
BENCHBOX_RESULTS_DIR="$CAND_DIR" \
  benchbox run --platform duckdb --benchmark tpch --scale 0.1 --seed 42 --capture-plans
CANDIDATE="$(pick_primary "$CAND_DIR")"
```

### 2. Inspect a query plan with `show-plan`

Use the benchmark's query identifier (`Q5` or `5` for TPC-H; do not zero-pad to `q05`, because BenchBox preserves leading zeroes during normalization):

```bash
benchbox show-plan --run "$BASELINE" --query-id Q5
benchbox show-plan --run "$BASELINE" --query-id Q5 --format summary
COLUMNS=100000 benchbox show-plan --run "$BASELINE" --query-id Q5 --format json > q5_plan.json
```

The `COLUMNS=100000` prefix works around a v0.6.0 bug that wraps long lines at the terminal width, which makes the saved JSON invalid. The fix ships in v0.6.1.

In the published DuckDB TPC-H SF 1 bundle (`tpch-duckdb-sf1.0-20261217-948e6362`, captured in 3.3 ms, fingerprint `b02f89a7...`), the full captured plan has 18 logical nodes (5 Projections, 5 Joins, and 6 Scans, with filters pushed into the scans). Here is an abridged view of Q5's join and scan backbone with its physical operators noted in brackets:

```text
Project [PROJECTION]
└── Sort [ORDER_BY]
    └── Aggregate [HASH_GROUP_BY]
        └── Join (inner) [HASH_JOIN]
            ├── Join (inner) [HASH_JOIN]
            │   ├── Scan (table=lineitem) [SEQ_SCAN]
            │   └── Join (inner) [HASH_JOIN]
            │       ├── Scan (table=orders) [SEQ_SCAN]
            │       └── Join (inner) [HASH_JOIN]
            │           ├── Scan (table=customer) [SEQ_SCAN]
            │           └── Join (inner) [HASH_JOIN]
            │               ├── Scan (table=nation) [SEQ_SCAN]
            │               └── Scan (table=region) [SEQ_SCAN]
            └── Scan (table=supplier) [SEQ_SCAN]
```

By default, `show-plan` prints the full logical tree without physical operator tags; use `--format json` to inspect physical operators (`HASH_JOIN`, `SEQ_SCAN`) and analyzed per-operator timings. For very wide TPC-DS plans, add `--compact --no-properties` or `--max-depth 3`.

### 3. Diff two runs with `compare --include-plans`

Compare the baseline and candidate across all queries, filtering to queries whose similarity dropped below 90%:

```bash
benchbox compare "$BASELINE" "$CANDIDATE" --include-plans --plan-threshold 0.9
```

BenchBox scores plan similarity across three dimensions:

- **Tree structure:** Whether operators have the same parent-child topology (catches join reordering and subquery rewrites).
- **Operator types:** Whether the same logical operation appears at each node (for example, `Join` vs `Aggregate`, or a standalone `Filter` node vs a `Scan`).
- **Recorded operator properties:** Whether parsed properties such as join types, target tables, standalone filters, and aggregates match (for example, `INNER JOIN` vs `LEFT JOIN`).

When comparing runs that use different benchmark seeds, literal constants captured in standalone filter or projection nodes can change the default fingerprint. Passing `--normalize-plan-literals` with `--capture-plans` records an additional `fingerprint_normalized` hash in the `.plans.json` companion that masks numeric and string literals for custom scripts or programmatic checks (`compare --include-plans` and `plan-history` still key on the default fingerprint, so hold `--seed` constant when using those commands directly).

### 4. Track stability over time with `plan-history`

Flapping detection requires at least three recorded runs in `BENCHBOX_PLAN_HISTORY_DIR`. After capturing a third run into the same history directory, query the exact recorded query ID (`Q5` for TPC-H; `plan-history` does exact string matching without normalizing `5` to `Q5`):

```bash
RUN3_DIR="$(mktemp -d)"
BENCHBOX_RESULTS_DIR="$RUN3_DIR" \
  benchbox run --platform duckdb --benchmark tpch --scale 0.1 --seed 42 --capture-plans
RUN3="$(pick_primary "$RUN3_DIR")"

benchbox plan-history --query-id Q5 --history-dir ./plan_history --check-flapping
```

Keep one engine per history directory, or pass `--platform` with the adapter's exact recorded platform name (case-sensitive, such as `--platform DuckDB`) when sharing a directory across engines so you track one optimizer's stability rather than mixing engines into one timeline.

## Reading plans in the Results Explorer and through MCP

You do not need to run a benchmark locally to benefit from query plans.

- **In the Results Explorer:** Published results on [benchbox.dev/results](https://benchbox.dev/results/) can now include captured plans beside timings. Open a result page (such as the [DuckDB TPC-H SF 1 run](https://benchbox.dev/results/r/tpch-duckdb-sf1.0-20261217-948e6362)) and select **View query plans** under **Execution plans** to read the operator tree, physical operators, and fingerprint. The **Captured plan** picker selects individual queries, streams, and repeated power runs within that result; to compare engines visually, open another engine's result page (such as Polars) alongside it.
- **Through AI assistants via MCP:** BenchBox's MCP server exposes `get_query_plan` (`result_file`, `query_id`, `format` set to `tree`, `summary`, or `json`, plus optional `stream` and `test_type` selectors). An agent debugging a regression can inspect the exact execution tree rather than guessing from timing summaries.

## What fingerprints guarantee, and where platforms differ

Knowing what plan capture rules in and what it cannot rule out prevents misreading a green check:

- **Recorded logical structure only.** A matching fingerprint means BenchBox found the same recorded logical structure. It does not establish that every predicate (for example, filters pushed into a DuckDB scan node rather than emitted as a standalone `Filter`), physical operator (`SEQ_SCAN` vs `INDEX_SCAN`), or engine-specific property was identical. Because `compare --include-plans` short-circuits to identical when trusted fingerprints match, inspect `show-plan --format json` (for full analyzed properties and timings) or the Explorer's physical operator labels whenever you are verifying index usage, pushed filters, or join algorithms.
- **SQL and DataFrame engine maturity varies.** On SQL workloads, DuckDB, MotherDuck, PostgreSQL, GizmoSQL, and SQLite have stable structured parsers, DataFusion and Redshift structured parsers are Beta, and BenchBox supports `EXPLAIN` capture hooks across major cloud warehouses as well (Snowflake, Spark/Databricks, ClickHouse, Trino, Athena). On DataFrame workloads, DataFusion, PySpark, LakeSail, and Databricks produce comparable plan trees; Polars records readable raw plan text for `show-plan` (not structurally compared); Pandas and cuDF have no query planner, and Dask plan capture is not supported.
- **Limiting capture to one query.** If you want `--analyze-plans` detail for a single slow query, add `--queries 5`, which also limits the timed benchmark to that query. To keep the full benchmark and capture only one plan, use `--plan-config queries:5` from v0.6.1 onwards; on SQL platforms, v0.6.0 ignores that setting and captures every query.
- **Published Explorer coverage is growing incrementally.** Published bundles with plans cover selected TPC-H and Star Schema Benchmark (SSB) runs on DuckDB, DataFusion, Polars, and Trino (capturing power runs rather than every concurrent throughput stream to keep browser downloads compact) and expand as additional official runs refresh.

## Sources

- [Query Plan Analysis guide](../features/query-plan-analysis.md)
- [`show-plan` and `plan-history` CLI reference](../reference/cli/query-plans.md)
- [BenchBox Results Explorer](https://benchbox.dev/results/)
