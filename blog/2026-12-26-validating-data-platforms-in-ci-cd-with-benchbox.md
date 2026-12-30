---
blogpost: true
date: December 26, 2026
author: Joe Harris
series: benchbox-in-action
post_number: 10
requires_release: 0.6.0
type: tutorial
tags: [benchbox, ci-cd, benchmarking, regression-testing, github-actions, duckdb, methodology]
meta_description: "Catch slow queries before a database upgrade or configuration change goes live with BenchBox v0.6.0 in CI/CD."
---

# Validating data platforms in CI/CD with BenchBox

> A useful speed check fails when your queries get slower, and stays quiet when only the build machine changed.

**TL;DR**: A database upgrade can slow your queries without breaking a single test. BenchBox v0.6.0 can check for that automatically in three commands: run a benchmark, check the result, and compare it with a baseline. Build baselines per processor model or run on a dedicated machine, because shared CI runners vary in hardware.

> **Correction (December 30, 2026):** The original version of this post included a nine-nights chart built from DuckDB timings collected before a query-timing fix, and recommended building one baseline from the slowest processor model. That advice was wrong: shared runners need one baseline per processor model or a dedicated runner. Both the chart and the numbers derived from that baseline have been removed.

---

Shared CI runners do not always assign the same processor model from run to run. If you compare one run with another across different machines, you may only be measuring the hardware change. A check built on mismatched hardware raises false alarms or has to be loosened until it misses real slowdowns.

## Why check speed at all?

Automated CI/CD checks usually ask whether the answers are right. They rarely ask whether the answers still arrive on time.

Slowdowns often come from changes that look harmless: a new database version, a different driver, or an edited setting. Every test passes, and the first person to notice is someone waiting for a report.

## Three commands

This script works in any CI system. It needs a baseline file for the same processor model (or a dedicated runner), which the next section explains how to build:

```bash
export BENCHBOX_OUTPUT_DIR="$(mktemp -d)"

# Example floors; replace both with values derived from your own runs
MIN_QUERY_DELTA="10ms"
MIN_AGGREGATE_DELTA="100ms"

# 1. Run the benchmark
benchbox run --platform duckdb --benchmark tpch --scale 0.01 \
  --phases power --timeout 300 --non-interactive

RESULT=$(find "$BENCHBOX_OUTPUT_DIR/results" -maxdepth 1 \
  -name 'tpch_sf001_duckdb_sql_*.json' ! -name '*.plans.json')

# 2. Check that the result is complete
benchbox results validate "$RESULT" --fail-on-warn

# 3. Compare it with the baseline
benchbox compare perf/baselines/duckdb_tpch_sf001.json "$RESULT" \
  --fail-on-regression 10% \
  --min-regression-delta "$MIN_QUERY_DELTA" \
  --min-aggregate-regression-delta "$MIN_AGGREGATE_DELTA" \
  --non-interactive
```

A query counts as slower only when it exceeds both the percentage threshold and `--min-regression-delta`. The total has to exceed both the percentage threshold and `--min-aggregate-regression-delta`. On short queries, a percentage alone can fail on tiny, normal scheduling jitter.

Each command returns a number, called an exit code, that tells your CI system what happened. Zero means success, and anything else stops the build:

| Exit code | Command | What happened | What to do |
|---|---|---|---|
| 1 or 2 | Any | A file is missing, or an option is wrong | Check the baseline path and the command |
| 3 | `compare` | Queries got slower, or one is missing or failed | Look at the change being tested |
| 4 | `compare` | The two runs were measured in different ways | Rebuild the baseline |
| 5 | `results validate` | The result is incomplete or invalid | Look at the benchmark run |
| 6 | `run` | The run would use a paid cloud service without your approval | Approve it, or use a local database |
| 124 | `run` | The run reached its time limit | Find out what got stuck |

If you use GitHub Actions, start with the [example workflow](../guides/ci-performance-regression.md#the-example-workflow) in our guide. It runs the same three steps, explains each failure in the log, and saves every result.

## Build a fair baseline

The baseline is the result that every later run is compared with. Do not build it from a single run or from a laptop. Instead:

1. **Collect at least five runs** on the machines that will run the check. The GitHub workflow has a `bootstrap_baseline` option that saves results without comparing them.
2. **Match hardware.** On a dedicated runner, keep one baseline for that machine. On shared runners, keep one baseline per processor model (`environment.cpu_model`) and skip or mark runs neutral when no baseline exists for the runner's CPU yet, rather than comparing fast and slow CPUs against one shared file.
3. **Take the middle value for each query and measure the spread.** Use the per-query median as the baseline and derive `--min-regression-delta` and `--min-aggregate-regression-delta` from the spread across those same-model runs. See [Build the baseline](../guides/ci-performance-regression.md#build-the-baseline) for the method.

Rebuild the baseline when the machines change, when you upgrade the database, or when you make queries faster on purpose. If the check gets noisy, collect fresh runs instead of raising the limits.

## What it will miss

A stored-baseline check catches large slowdowns, not small ones:

- **Changes below the millisecond floors:** slowdowns smaller than your per-query or aggregate minimum delta pass, even if they exceed the percentage threshold.
- **Short queries:** when a query finishes in a few milliseconds, a noise floor large enough to survive runner jitter hides large relative slowdowns.
- **Data loading:** only query times from the measured phase are compared; setup and loading time are outside the gate.
- **A different data size:** in v0.6.0, `compare` does not check that both runs used the same `--scale`. Keep it the same in both.

To catch smaller slowdowns, use more data so that each query runs longer, or use a dedicated machine that you do not share.

## Protect your cloud budget

The same commands work on cloud databases such as Snowflake, BigQuery, Databricks, and Redshift, but each run costs money. With `--non-interactive`, BenchBox refuses to start a paid run unless you add `--acknowledge-billable-platform`.

Run those checks nightly or before a release, not on every change. Set a spending limit with your cloud provider too. `--timeout` stops BenchBox, but a query that is already running in the cloud may not stop with it.

## Start small

Start with DuckDB, collect five runs on matching hardware, and check your next upgrade against that baseline.

When it does fail, [compare the query plans](2026-12-23-reading-query-plans-alongside-benchmark-results.md) to see whether the database changed how it runs your queries.

## Sources

- [Gate performance in CI with `benchbox compare`](../guides/ci-performance-regression.md): the workflow, per-processor-model baseline guidance, and limits
- [CI/CD integration guide](../advanced/ci-cd-integration.md)
- [Billable platforms](../reference/cli/run.md#billable-platforms)
