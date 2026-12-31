---
blogpost: true
date: December 26, 2026
author: Joe Harris
series: benchbox-in-action
post_number: 10
requires_release: 0.6.0
type: tutorial
tags: [benchbox, ci-cd, benchmarking, regression-testing, github-actions, duckdb, methodology]
meta_description: "Monitor your data platform across time and upgrades in CI/CD with BenchBox v0.6.0, even on serverless warehouses that expose no engine version string."
---

# Validating data platforms in CI/CD with BenchBox

> Your data platform changes even when your SQL stays still. Scheduled BenchBox runs record answers, query plans, and timings across versions and over time.

**TL;DR**: A scheduled BenchBox v0.6.0 CI/CD job runs a fixed benchmark against your data platform, archives results and query plans in object storage, reports weekly trends even when a serverless engine hides its version, and gates planned upgrades with `benchbox compare`.

---

Data platforms change on two schedules. Self-managed and embedded engines ship visible releases: DuckDB ships major and minor versions once or twice a year alongside patch releases.[^duckdb-releases] Managed cloud services also update continuously in the background: Snowflake deploys weekly server releases transparently to customer accounts,[^snowflake-releases] and BigQuery updates its serverless service continuously without exposing a server version string at all (BenchBox records `platform_version` as `null` on BigQuery).[^bigquery-releases]

A query that passed yesterday can slow down or take a different execution path today without any change to your SQL. A scheduled CI/CD benchmark captures three signals over time: query row counts, query plans, and timings.

## Monitor your platform on a schedule

Three terms appear below: a **scale factor** sets data size (for TPC-H, a standard 22-query analytical benchmark, scale factor 0.01 is about 10 MB and scale factor 1 is about 1 GB), a **query plan** is the sequence of steps the engine chooses to run a query, and an **exit code** is the number a command returns (`0` for success, nonzero for failure).

Use scale factor 1 or larger for timing trends. Scale factor 0.01 below is only a quick way to try the workflow. Each run records its timestamp alongside `platform_version` when the engine exposes one, and still tracks trends by date when it does not.

Because CI runners are discarded after each job, store `STATE_DIR` in object storage (such as S3 or GCS) and sync it at the start and end of each run. Do not use GitHub Actions cache for history: GitHub deletes caches unused for 7 days by default, so a weekly job can lose its data.[^gh-cache] Inside `STATE_DIR`, keep `runs/` (primary JSON files only), `plans/` (full `.json` and `.plans.json` pairs), `results.db`, and `plan-history/` (`BENCHBOX_PLAN_HISTORY_DIR`):

```bash
export STATE_DIR="./ci-state"
export BENCHBOX_OUTPUT_DIR="$(mktemp -d)"
export BENCHBOX_PLAN_HISTORY_DIR="$STATE_DIR/plan-history"
mkdir -p "$STATE_DIR/runs" "$STATE_DIR/plans" "$BENCHBOX_PLAN_HISTORY_DIR"

# 1. Run the workload with row-count validation and plan capture
benchbox run --platform duckdb --benchmark tpch --scale 0.01 \
  --phases power --validation exact --capture-plans \
  --timeout 300 --non-interactive

# 2. Pick only the primary result JSON (exclude *.plans.json)
RESULT=$(find "$BENCHBOX_OUTPUT_DIR/results" -maxdepth 1 \
  -name 'tpch_sf001_duckdb_sql_*.json' ! -name '*.plans.json')

# 3. Check that the result file is complete and valid (exits 5 on error or warning)
benchbox results validate "$RESULT" --fail-on-warn

# 4. Save primary JSON for import, and archive full plans outside runs/
cp "$RESULT" "$STATE_DIR/runs/"
cp "$RESULT" "${RESULT%.json}.plans.json" "$STATE_DIR/plans/"
benchbox report import "$STATE_DIR/runs" \
  --db-path "$STATE_DIR/results.db" --include-unofficial

# 5. Read weekly trends and plan history
benchbox report trends --platform DuckDB --benchmark TPC-H \
  --scale-factor 0.01 --period-days 7 --db-path "$STATE_DIR/results.db"
benchbox report regressions --lookback-days 7 --db-path "$STATE_DIR/results.db"
benchbox plan-history --query-id Q5 \
  --history-dir "$BENCHBOX_PLAN_HISTORY_DIR" \
  --platform DuckDB --check-flapping
```

Three practical notes keep this schedule clean:

- **Validation and import:** `--validation exact` checked row counts at scale factor 0.01 on DuckDB and skips scales with no reference counts. `report import` requires `--include-unofficial` for TPC-H and TPC-DS runs below scale factor 1 (and at scale factor 1 unless official answer files are downloaded), and errors on `*.plans.json` files if they sit inside `runs/` (see the [`report` reference](../reference/cli/report.md)).
- **Weekly trends are read-only:** With `--period-days 7` and `--lookback-days 7`, the first period-over-period change appears after 7 days once runs span two windows. Neither command fails CI (`report regressions` exits `0`), and `results.db` does not separate hardware: for local engines like DuckDB, use a dedicated runner or one database per processor model.
- **Plan history and full diffs:** Pass the exact query ID (`Q5`, not `5`, `05`, or `q05`) and platform name (`DuckDB`). `--check-flapping` flags plans that switch back and forth across runs. A plan change is a reason to investigate rather than proof of an engine change, since data, statistics, and settings also shift plans. Diff any two archived runs from `plans/` to inspect the full plans:

```bash
OLD_RUN=$(find "$STATE_DIR/plans" -maxdepth 1 -name '*.json' ! -name '*.plans.json' | sort | head -n 1)
NEW_RUN=$(find "$STATE_DIR/plans" -maxdepth 1 -name '*.json' ! -name '*.plans.json' | sort | tail -n 1)

benchbox compare "$OLD_RUN" "$NEW_RUN" --include-plans --non-interactive
```

## Gate planned upgrades with `benchbox compare`

For an engine, driver, or configuration upgrade, fail the job with `benchbox compare` against a saved baseline (built from several runs on matching hardware, with its `.plans.json` file beside it). Use scale factor 1 or larger for timing gates, and set both minimum-delta floors so short-query jitter does not trigger false alarms:

```bash
BASELINE="$OLD_RUN"
# Example floors; replace both with values derived from several baseline runs
MIN_QUERY_DELTA="10ms"
MIN_AGGREGATE_DELTA="100ms"

benchbox compare "$BASELINE" "$RESULT" \
  --include-plans \
  --fail-on-regression 15% \
  --min-regression-delta "$MIN_QUERY_DELTA" \
  --min-aggregate-regression-delta "$MIN_AGGREGATE_DELTA" \
  --non-interactive
```

`compare` exits `0` on pass, `3` on a slowdown past your thresholds or a missing or failed baseline query, `4` when the runs are not comparable, and `1` or `2` on file or option errors (see the [CI comparison guide](../guides/ci-performance-regression.md)). In v0.6.0, `compare` does not verify that both runs used the same `--scale`, so keep `--scale` identical across compared runs.

## Cloud and serverless warehouses

Point the same scheduled workflow at cloud warehouses such as BigQuery, Snowflake, Databricks, or Redshift by swapping `--platform`. Queries execute on the cloud service rather than the CI runner, so shared CI hardware does not skew warehouse timings. Under `--non-interactive`, BenchBox refuses billable platforms (exit code `6`) unless you pass `--acknowledge-billable-platform` or set `BENCHBOX_ACKNOWLEDGE_BILLABLE_PLATFORM=1`. Schedule cloud runs nightly or weekly rather than on every commit, and set spending caps in your cloud provider: `--timeout` stops BenchBox (exit code `124`), but a query already running in the cloud may not stop with it.

We ran every DuckDB command above in order on the released BenchBox v0.6.0 wheel (including the upgrade gate across two unchanged runs in both directions, passing with exit code `0`), plus the non-interactive exit code `6` refusal for `--platform bigquery`. We did not run live cloud warehouse benchmarks against BigQuery, Snowflake, Databricks, or Redshift for this post.

## Sources

- [CLI `run` reference](../reference/cli/run.md) and [Billable platforms](../reference/cli/run.md#billable-platforms)
- [CLI `report` reference](../reference/cli/report.md)
- [Query plans (`show-plan` and `plan-history`)](../reference/cli/query-plans.md)
- [Reading query plans alongside benchmark results](2026-12-23-reading-query-plans-alongside-benchmark-results.md)
- [Gate performance in CI with `benchbox compare`](../guides/ci-performance-regression.md)
- [CI/CD integration guide](../advanced/ci-cd-integration.md)

[^duckdb-releases]: [DuckDB Release Calendar](https://duckdb.org/release_calendar), DuckDB documentation, accessed December 30, 2026.
[^snowflake-releases]: [Snowflake Releases](https://docs.snowflake.com/en/user-guide/intro-releases), Snowflake documentation, accessed December 30, 2026.
[^bigquery-releases]: [BigQuery overview](https://docs.cloud.google.com/bigquery/docs/introduction) and [BigQuery release notes](https://docs.cloud.google.com/bigquery/docs/release-notes), Google Cloud documentation, accessed December 30, 2026.
[^gh-cache]: [Dependency caching reference](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching), GitHub Docs, accessed December 30, 2026.
