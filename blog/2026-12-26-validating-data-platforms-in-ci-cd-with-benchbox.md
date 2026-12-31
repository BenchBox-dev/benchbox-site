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

**TL;DR**: A database upgrade or background cloud update can slow queries down while every functional test stays green. BenchBox v0.6.0 lets CI/CD track answers, query plans, and weekly speed trends across versions and serverless services, then gate planned upgrades with `benchbox compare`.

---

![Two-panel chart built from published BenchBox results. The left panel shows DuckDB TPC-DS scale factor 10 total query time on Apple M4 across six releases: 1.0.0 took 129.7 s, 1.1.3 took 44.5 s, 1.2.2 jumped to 76.7 s (+73% vs 1.1.3), 1.3.2 took 53.0 s, 1.4.4 took 48.9 s, and 1.5.5 took 41.4 s, with all 309 of 309 queries passing in every release. The right panel shows cloud server versions recorded between September 19 and October 3, 2026: Snowflake moved through three versions (10.33.101, 10.34.101, and 10.35.101) in 14 days, while BigQuery recorded platform_version as null across every run.](./images/v060_cicd_platform_drift.png)

When we benchmarked six DuckDB releases on TPC-DS scale factor 10 (about 10 GB) on the same Apple M4 machine, every single release passed all 309 queries. Yet version 1.2.2 jumped from 44.5 seconds to 76.7 seconds total query time, a 73% slowdown, before later releases recovered. Every unit test stayed green.

Cloud platforms move even faster, and often without your action. DuckDB ships major and minor versions once or twice a year alongside patch releases.[^duckdb-releases] In our own published Snowflake runs over just two weeks (September 19 to October 3, 2026), Snowflake rolled through three server builds (`10.33.101`, `10.34.101`, and `10.35.101`) transparently in the background.[^snowflake-releases] Over the same weeks, Google updated BigQuery's serverless service continuously without exposing a server version string at all: BenchBox records `platform_version` as `null` on BigQuery.[^bigquery-releases]

When your platform shifts underneath unchanged SQL, a one-off benchmark on a laptop cannot tell you when things changed or why. A scheduled CI/CD job gives you that history automatically.

## Capture three signals in one run

Timing alone is hard to trust on shared build machines or multi-tenant cloud warehouses. A slower number tells you today's run took longer, not whether the database changed how it executes your query.

One `benchbox run` command captures three signals together: query row counts (where BenchBox ships reference counts for that scale), query plans (the step-by-step path the engine chooses to run each query), and timings. Here is a quick local example at scale factor 0.01 (about 10 MB for TPC-H, a standard 22-query analytical benchmark; use scale factor 1 or larger when you want real timing signal):

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 \
  --phases power --validation exact --capture-plans \
  --timeout 300 --non-interactive
```

Each run checks that the result file is complete, records `platform_version` whenever the engine exposes one, and saves the full query plans beside the timings.

## Watch trends and query plans over time

Because CI machines are discarded after each job, a nightly or weekly schedule syncs a small state directory to object storage such as S3 or GCS (avoid GitHub Actions cache for history: GitHub removes caches unused for 7 days by default, so a weekly job can lose its data[^gh-cache]).

From those archived runs, `benchbox report trends` builds week-over-week summaries by date (even when a serverless service hides its version), and `benchbox plan-history` shows whether a query's execution path stayed steady or switched back and forth across runs:

```text
                  Performance Trends: DuckDB / TPC-H (SF=0.01)
┏━━━━━━━━━━━━━━━━━┳━━━━━━━━━━┳━━━━━━━━━━┳━━━━━━━━━━┳━━━━━━━━━┳━━━━━━━━┳━━━━━━━━┓
┃ Period          ┃ Avg (ms) ┃ Min (ms) ┃ Max (ms) ┃ Samples ┃ Change ┃ Status ┃
┡━━━━━━━━━━━━━━━━━╇━━━━━━━━━━╇━━━━━━━━━━╇━━━━━━━━━━╇━━━━━━━━━╇━━━━━━━━╇━━━━━━━━┩
│ 2026-12-24 to   │      1.6 │      1.6 │      1.7 │       2 │      - │ STABLE │
│ 2026-12-31      │          │          │          │         │        │        │
└─────────────────┴──────────┴──────────┴──────────┴─────────┴────────┴────────┘

Plan History for Q5 (platform: DuckDB)
Unique plans: 1  |  Plan changes: 0  |  No plan flapping detected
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
