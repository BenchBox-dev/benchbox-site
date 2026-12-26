---
blogpost: true
date: December 25, 2026
author: Joe Harris
series: benchbox-in-action
post_number: 10
requires_release: 0.6.0
type: tutorial
tags: [benchbox, ci-cd, benchmarking, regression-testing, github-actions, duckdb, methodology]
meta_description: "Catch slow queries before a database upgrade or configuration change goes live. BenchBox v0.6.0 adds a speed check to CI/CD that allows for noisy build machines."
---

# Validating data platforms in CI/CD with BenchBox

> A useful speed check fails when your queries get slower, and stays quiet when only the build machine changed.

**TL;DR**: A database upgrade can slow your queries without breaking a single test. BenchBox v0.6.0 can check for that automatically in three commands: run a benchmark, check the result, and compare it with a baseline. Build that baseline from at least five runs, because the machines that run the check vary widely in speed.

---

![Bar chart of total query time for the same benchmark on nine nights in 2026, September 30 to October 8. Nights on an AMD EPYC 7763 took 540, 543, 549, 586, and 546 milliseconds. Nights on an AMD EPYC 9V74 took 465 and 410, an Intel Xeon 8573C took 534, and an Intel Xeon 8370C took 519. All are below a dashed line at 629 milliseconds, where the check fails.](./images/v060_cicd_nine_nights.png)

For nine nights, BenchBox ran the same benchmark on GitHub's shared build machines. The slowest night took 43% longer than the fastest. GitHub had assigned four different processors.

*Data: DuckDB running the 22 TPC-H queries three times each on a very small dataset, about 10 MB. TPC-H is a standard set of analytical queries.*

This is why simple speed checks fail. If you compare one run with another, you may only be comparing two machines. The check raises false alarms, people learn to ignore it, and then it misses a real slowdown.

## Why check speed at all?

Most teams already use CI/CD: automated checks that run whenever someone changes the code. Those checks usually ask whether the answers are right. They rarely ask whether the answers still arrive on time.

Slowdowns often come from changes that look harmless: a new database version, a different driver, or an edited setting. Every test passes, and the first person to notice is someone waiting for a report.

## Three commands

This script works in any CI system. It needs a baseline file, which the next section explains how to build:

```bash
export BENCHBOX_OUTPUT_DIR="$(mktemp -d)"

# 1. Run the benchmark
benchbox run --platform duckdb --benchmark tpch --scale 0.01 \
  --phases power --timeout 300 --non-interactive

RESULT=$(ls "$BENCHBOX_OUTPUT_DIR"/results/tpch_sf001_duckdb_sql_*.json)

# 2. Check that the result is complete
benchbox results validate "$RESULT" --fail-on-warn

# 3. Compare it with the baseline
benchbox compare perf/baselines/duckdb_tpch_sf001.json "$RESULT" \
  --fail-on-regression 10% \
  --min-regression-delta 7ms \
  --min-aggregate-regression-delta 82ms \
  --non-interactive
```

A query counts as slower only when it is both 10% slower and 7 milliseconds slower than the baseline. The total has to be 10% and 82 milliseconds slower. These queries take only 4 to 12 milliseconds each, so a percentage alone would fail on tiny, normal variations.

Each command returns a number, called an exit code, that tells your CI system what happened. Zero means success, and anything else stops the build:

| Exit code | What happened | What to do |
|---|---|---|
| 1 or 2 | A file is missing, or an option is wrong | Check the baseline path and the command |
| 3 | Queries got slower, or one is missing or failed | Look at the change being tested |
| 4 | The two runs were measured in different ways | Rebuild the baseline |
| 5 | The result is incomplete or invalid | Look at the benchmark run |
| 6 | The run would use a paid cloud service without your approval | Approve it, or use a local database |
| 124 | The run reached its time limit | Find out what got stuck |

If you use GitHub Actions, start with the [complete workflow](../guides/ci-performance-regression.md#the-example-workflow) in our guide. It runs the same three steps, explains each failure in the log, and saves every result. Add `--timeout 300` to its `benchbox run` command to get the time limit as well.

## Build a fair baseline

The baseline is the result that every later run is compared with. Never use a single run, or a run from your laptop. Instead:

1. **Collect at least five runs** on the machines that will run the check. The GitHub workflow has a `bootstrap_baseline` option that saves results without comparing them.
2. **Use one processor type.** Pick the slowest one that has at least five runs. A faster machine then can't cause a false alarm. In our chart, that was the AMD EPYC 7763.
3. **Take the middle value for each query.** The [baseline script](../guides/ci-performance-regression.md#build-the-baseline) does this for you. It also works out the two millisecond limits from how much your runs varied.

The 7 and 82 milliseconds above came from our own runs, so replace them with yours. Rebuild the baseline when the machines change, when you upgrade the database, or when you make queries faster on purpose. If the check gets noisy, collect new runs instead of raising the limits.

## What it will miss

This check catches large slowdowns, not small ones. With our baseline and limits:

- **Small changes across every query:** queries that were all 14% slower passed. At 16% slower, they failed.
- **One short query:** our fastest query could go from 4.4 to 11.4 milliseconds and still pass.
- **Slowdowns on fast machines:** on our fastest night, queries could have been about 50% slower before the check failed.
- **Data loading:** only query times are compared.
- **A different data size:** in v0.6.0, `compare` does not check that both runs used the same `--scale`. Keep it the same in both.

To catch smaller slowdowns, use more data so that each query runs longer, or use a machine that you don't share.

## Protect your cloud budget

The same commands work on cloud databases such as Snowflake, BigQuery, Databricks, and Redshift, but each run costs money. With `--non-interactive`, BenchBox refuses to start a paid run unless you add `--acknowledge-billable-platform`.

Run those checks nightly or before a release, not on every change. Set a spending limit with your cloud provider too. `--timeout` stops BenchBox, but a query that is already running in the cloud may not stop with it.

## Start small

You don't need every database or a large dataset on day one. Start with DuckDB, collect five runs, and let the check watch your next upgrade.

When it does fail, [compare the query plans](2026-12-23-reading-query-plans-alongside-benchmark-results.md) to see whether the database changed how it runs your queries.

## Sources

- [Gate performance in CI with `benchbox compare`](../guides/ci-performance-regression.md): the full workflow, the baseline script, and the tests behind the limits above
- [CI/CD integration guide](../advanced/ci-cd-integration.md)
- [Billable platforms](../reference/cli/run.md#billable-platforms)
