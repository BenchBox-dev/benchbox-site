---
blogpost: true
date: December 26, 2026
author: Joe Harris
series: benchbox-in-action
post_number: 10
requires_release: 0.6.0
type: tutorial
tags: [benchbox, ci-cd, benchmarking, regression-testing, github-actions, duckdb, methodology]
meta_description: "Why and how to monitor your data platform in CI/CD with BenchBox v0.6.0 across upgrades and background cloud releases, even with no visible engine version."
---

# Validating data platforms in CI/CD with BenchBox

> Your data platform changes even when your SQL stays still. Scheduled BenchBox runs turn quiet platform shifts into a dated history you can act on.

**TL;DR**: A database upgrade or background cloud update can slow queries down while every benchmark check still passes. BenchBox v0.6.0 lets CI/CD check row counts (where reference counts exist), record query plans, and track weekly speed trends across versions and serverless services, then gate planned upgrades with `benchbox compare`.

---

![Horizontal bar chart built from published BenchBox results showing DuckDB TPC-DS scale factor 10 Q22 mean runtime across three measured runs on Apple M4 on 2026-08-29: 1.0.0 took 0.97 s, 1.1.3 took 0.92 s, 1.2.2 jumped to 9.66 s (10.5x vs 1.1.3), 1.3.2 took 1.77 s, 1.4.4 took 1.85 s, and 1.5.5 took 1.63 s. Q22 caused about three-quarters (75.6%) of the 1.1.3 to 1.2.2 slowdown across all 309 measured query runs (44.3 s to 79.0 s), while all 309 query runs passed in every release.](./images/v060_cicd_platform_drift.png)

In our published DuckDB runs on TPC-DS scale factor 10 (about 10 GB) on Apple M4 on August 29, 2026, all six releases passed all 309 measured query runs (103 queries run three times each after warmup). Yet on query Q22, mean runtime jumped from 0.92 seconds in 1.1.3 to 9.66 seconds in 1.2.2, a 10.5x slowdown, before falling back to 1.77 seconds in 1.3.2, 1.85 seconds in 1.4.4, and 1.63 seconds in 1.5.5. Q22 alone caused about three-quarters (75.6%) of the total increase from 44.3 seconds to 79.0 seconds across all 309 measured query runs between 1.1.3 and 1.2.2. Those runs did not record query plans, so the timings show when performance shifted without telling you why.

Cloud platforms move even faster, and often without your action. DuckDB ships major and minor versions once or twice a year alongside patch releases.[^duckdb-releases] In our published Snowflake runs, Snowflake moved through three server versions in 10 days: `10.33.101` (first recorded September 19, 2026), `10.34.101` (September 25), and `10.35.101` (first recorded September 29).[^snowflake-releases] Across our 48 published BigQuery runs, no server version was recorded at all.[^bigquery-releases]

When your platform shifts underneath unchanged SQL, a one-off benchmark on a laptop cannot tell you when things changed. A scheduled CI/CD job records that history, and the saved query plans help you look for the cause.

## Capture three signals in one run

Timing alone is hard to trust on shared build machines or multi-tenant cloud warehouses. A slower number tells you today's run took longer, not whether the database changed how it executes your query.

One `benchbox run` command captures three signals together: query row counts (where BenchBox ships reference counts for that scale), query plans (the step-by-step path the engine chooses to run each query), and timings. Here is a quick local example at scale factor 0.01 (about 10 MB for TPC-H, a standard 22-query analytical benchmark; use scale factor 1 or larger when you want real timing signal):

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 \
  --phases power --validation exact --capture-plans \
  --timeout 300 --non-interactive
```

Each run checks that the result file is complete, records the server version whenever the engine exposes one, and saves the full query plans beside the timings.

## Watch trends and query plans over time

Because CI machines are discarded after each job, a nightly or weekly schedule syncs a small state directory to object storage such as S3 or GCS (avoid GitHub Actions cache for history: GitHub removes caches unused for 7 days by default, so a weekly job can lose its data[^gh-cache]).

From those archived runs, `benchbox report trends` builds week-over-week summaries by date (even when a serverless service records no version), and `benchbox plan-history` checks whether a query's execution path stayed steady or switched back and forth across runs. In these commands, `STATE_DIR` is that state directory, which the [scheduled script](../guides/ci-platform-monitoring.md#scheduled-monitoring-script) in our guide creates and fills:

```bash
benchbox report trends --platform DuckDB --benchmark TPC-H \
  --scale-factor 0.01 --period-days 7 --db-path "$STATE_DIR/results.db"

benchbox plan-history --query-id Q5 \
  --history-dir "$STATE_DIR/plan-history" --platform DuckDB --check-flapping
```

A changed plan is a reason to investigate rather than proof that the engine changed, because data growth, refreshed table statistics, and configuration changes can also shift plans. When you want to inspect the exact operator diff, `benchbox compare --include-plans` compares the archived plan files side by side.

For cloud warehouses such as BigQuery, Snowflake, Databricks, and Redshift, queries execute on the warehouse itself rather than the CI runner, so shared CI hardware does not skew warehouse timings. For local engines like DuckDB, the history database does not separate runs by processor model, so use a dedicated runner or keep separate history per hardware class.

## Gate planned upgrades with `benchbox compare`

Weekly trend reports are for reading over time (`benchbox report regressions` prints slowdowns without returning a failing exit code). When you intentionally upgrade a database version, driver, or warehouse setting, gate that change with `benchbox compare` against a baseline built from several runs on matching hardware:

```bash
benchbox compare "$BASELINE" "$RESULT" \
  --include-plans --fail-on-regression 15% \
  --min-regression-delta 10ms --min-aggregate-regression-delta 100ms \
  --non-interactive
```

Replace the `10ms` and `100ms` example floors with values measured from your own baseline runs; minimum-millisecond floors keep normal short-query jitter from triggering false alarms. `benchbox compare` returns distinct exit codes so your pipeline separates a real slowdown or missing query from a bad file or an incompatible run. In v0.6.0, `compare` does not verify that both runs used the same scale factor, so keep `--scale` identical across compared runs.

## Guardrails for unattended cloud runs

Unattended jobs need guardrails so a bad run cannot stall CI or run up a surprise bill:

- **Explicit cloud spend opt-in:** Under `--non-interactive`, BenchBox refuses to start a billable cloud platform unless you pass `--acknowledge-billable-platform` (or set the matching environment variable).
- **Timeouts plus provider caps:** `--timeout` stops BenchBox cleanly when a local run hangs, but a query already running in a cloud warehouse may continue until the warehouse cancels it. Schedule cloud checks nightly or weekly rather than on every commit, and set spending caps in your cloud provider too.

## Put it in your pipeline

For the full scheduled script, object-storage layout, archived plan-diff commands, exit-code table, and CLI rules, see the [Monitor Data Platforms in CI/CD](../guides/ci-platform-monitoring.md) guide. We ran every DuckDB command in this post and guide in order on the released BenchBox v0.6.0 wheel (including the upgrade gate passing across two unchanged runs in both directions), plus the non-interactive spend refusal on BigQuery; we did not run live cloud warehouse benchmarks for this post.

## Sources

- [Monitor Data Platforms in CI/CD](../guides/ci-platform-monitoring.md): runnable scheduled script, state persistence layout, plan diffs, and upgrade gate
- [Gate Performance in CI with `benchbox compare`](../guides/ci-performance-regression.md)
- [Reading query plans alongside benchmark results](2026-12-23-reading-query-plans-alongside-benchmark-results.md)
- [CLI `run` reference](../reference/cli/run.md) and [Billable platforms](../reference/cli/run.md#billable-platforms)
- [CLI `report` reference](../reference/cli/report.md)
- [Query plans (`show-plan` and `plan-history`)](../reference/cli/query-plans.md)

[^duckdb-releases]: [DuckDB Release Calendar](https://duckdb.org/release_calendar), DuckDB documentation, accessed December 30, 2026.
[^snowflake-releases]: [Snowflake Releases](https://docs.snowflake.com/en/user-guide/intro-releases), Snowflake documentation, accessed December 30, 2026.
[^bigquery-releases]: [BigQuery overview](https://docs.cloud.google.com/bigquery/docs/introduction) and [BigQuery release notes](https://docs.cloud.google.com/bigquery/docs/release-notes), Google Cloud documentation, accessed December 30, 2026.
[^gh-cache]: [Dependency caching reference](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching), GitHub Docs, accessed December 30, 2026.
