---
tags: [reference, cli, query-plans]
---

<span id="cli-query-plans"></span>

# `show-plan` / `plan-history` - Query Plans

Inspect and track query execution plans from benchmark runs.

## `show-plan` - Display Query Plan

Display the query plan for a specific query from a benchmark result file as an ASCII tree, summary, or JSON.

### Basic Syntax

```bash
benchbox show-plan --run <results.json> --query-id <id> [OPTIONS]
```

### Options

**Required:**

- `--run PATH`: Path to benchmark results JSON file
- `--query-id TEXT`: Query ID to show plan for (e.g., `q05`, `1`)

**Optional:**

- `--format [tree|summary|json]`: Output format (default: `tree`)
- `--no-properties`: Hide operator properties in tree view
- `--compact`: Use compact tree format
- `--max-depth INT`: Maximum tree depth to display

### Examples

```bash
benchbox show-plan --run results.json --query-id q05

benchbox show-plan --run results.json --query-id 1 --format summary

benchbox show-plan --run results.json --query-id q05 --format json

benchbox show-plan --run results.json --query-id q05 --compact --no-properties

benchbox show-plan --run results.json --query-id q05 --max-depth 3
```

### Notes

- Plans must be captured during the benchmark run using `--capture-plans`. Without this flag, no plan data is available.
- By default `--capture-plans` records a static (estimated) `EXPLAIN` plan after measurement, without re-executing the query. `--analyze-plans` opts into post-measurement `EXPLAIN ANALYZE` plans with actual values on [engines that support it](../../features/query-plan-analysis.md#capturing-query-plans); `--no-analyze-plans` forces the estimated plan. DML, CTAS and `SELECT ... INTO` statements are never re-executed.
- A query that has no captured plan reports a plan capture error in the run results instead of a plan. Strict plan capture raises instead.
- SQLite plans keep the branching of `EXPLAIN QUERY PLAN` (compound queries, subqueries and sibling scans appear as sibling nodes).
- For DataFrame runs, Polars, DataFusion, PySpark and LakeSail plans render as trees. BenchBox also parses older Polars text plans on load. Pandas, Dask and cuDF have no plan capture.
- `show-plan` can print unparsed text saved in a private result. New public exports withhold raw text and plan-capture error messages.
- A visible tree does not guarantee a valid comparison. `compare --include-plans` reports known incomplete plans as **not comparable**, including truncated Spark fields, missing ClickHouse actions and hidden steps in PostgreSQL custom scans.
- Not every platform's parser has been tested with real engine output. See [Evidence levels](../../features/query-plan-analysis.md#evidence-levels).
- The result loader automatically checks for a companion `.plans.json` file alongside the result file.

---

## `plan-history` - Plan Evolution

Show how a query's execution plan has changed across benchmark runs. Useful for identifying plan regressions and optimizer instability.

### Basic Syntax

```bash
benchbox plan-history --query-id <id> --history-dir <path> [OPTIONS]
```

### Options

**Required:**

- `--query-id TEXT`: Query ID to show history for (e.g., `q05`, `1`)
- `--history-dir PATH`: Directory containing plan history files

**Optional:**

- `--limit INT`: Maximum number of entries to show (default: 20)
- `--check-flapping`: Detect plan flapping (plans that change frequently between runs)

### Examples

```bash
benchbox plan-history --query-id q05 --history-dir ./plan_history

benchbox plan-history --query-id q05 --history-dir ./plan_history --check-flapping

benchbox plan-history --query-id q05 --history-dir ./plan_history --limit 50
```

### Output

The history table shows:

| Column | Description |
|--------|-------------|
| Run ID | Benchmark run identifier |
| Timestamp | When the run occurred |
| Fingerprint | Plan structure hash (changes highlighted in yellow) |
| Time (ms) | Query execution time |
| Version | Plan version number (increments on each plan change) |

A summary section shows the total number of unique plans and plan changes. With `--check-flapping`, the command reports whether the plan exhibits instability.

The fingerprint is the SHA-256 of the plan's normalized logical structure: operator types, tables, join type and conditions, filters, aggregates, grouping, sort, projections, limits and children. It excludes estimates, timings and physical metadata, so a matching fingerprint does not mean an identical physical plan. SQLite plan fingerprints changed when branching topology was preserved; history recorded before that change will show a one-time plan change for SQLite queries.

Fingerprints also changed in v0.6.1, because plans now keep more of what each engine prints. `compare --include-plans` reports a plan saved by an earlier release as not comparable with one saved by v0.6.1 or later. Capture both runs with the same release to compare them. Polars plans saved as text are the exception: BenchBox parses them again when it loads the result.

## Related

- [run](run.md) - Run benchmarks with `--capture-plans` to record query plans
