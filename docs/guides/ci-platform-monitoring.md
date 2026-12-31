---
tags: [guide, ci-cd, performance]
---

# Monitor Data Platforms in CI/CD

This guide shows how to run a scheduled BenchBox v0.6.0 workload in CI/CD to track answer validation, query plans, and weekly performance trends across versions and background cloud updates, and how to gate planned upgrades with `benchbox compare`.

## Persist state between CI runs

CI runners are usually discarded after each job, so keep a state directory (`STATE_DIR`) in durable object storage such as Amazon S3 or Google Cloud Storage. Sync `STATE_DIR` down at the start of the scheduled job and upload it back at the end.

> [!NOTE]
> Avoid GitHub Actions cache for benchmark history. GitHub removes cache entries unused for 7 days by default, so a weekly monitoring job can lose its history.

Keep four locations inside `STATE_DIR`:

- `runs/`: primary result JSON files only (scanned by `benchbox report import`).
- `plans/`: full result and companion `.plans.json` pairs for inspecting and diffing query plans.
- `results.db`: BenchBox's SQLite history database used by `benchbox report`.
- `plan-history/`: plan history summaries written when `BENCHBOX_PLAN_HISTORY_DIR` is set.

## Scheduled monitoring script

Use scale factor 1 or larger when you want meaningful timing trends. The script below uses scale factor 0.01 on DuckDB only as a quick way to try the workflow locally:

```bash
export STATE_DIR="./ci-state"
export BENCHBOX_OUTPUT_DIR="$(mktemp -d)"
export BENCHBOX_PLAN_HISTORY_DIR="$STATE_DIR/plan-history"
mkdir -p "$STATE_DIR/runs" "$STATE_DIR/plans" "$BENCHBOX_PLAN_HISTORY_DIR"

# 1. Run the workload with row-count validation and plan capture
benchbox run --platform duckdb --benchmark tpch --scale 0.01 \
  --phases power --validation exact --capture-plans \
  --timeout 300 --non-interactive

# 2. Select only the primary result JSON (exclude companion *.plans.json)
RESULT=$(find "$BENCHBOX_OUTPUT_DIR/results" -maxdepth 1 \
  -name 'tpch_sf001_duckdb_sql_*.json' ! -name '*.plans.json')

# 3. Check that the result file is complete and valid (exits 5 on failure or warning)
benchbox results validate "$RESULT" --fail-on-warn

# 4. Archive primary JSON for import, and save full plans outside runs/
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

### Rules and edge cases

- **Row-count validation:** `--validation exact` checks query row counts where BenchBox ships reference counts (such as TPC-H scale factor 0.01 on DuckDB) and skips row-count checks at scales with no reference counts.
- **Importing history:** `benchbox report import` skips TPC-H and TPC-DS runs below scale factor 1 (and runs at scale factor 1 unless official answer files are downloaded) unless you pass `--include-unofficial`. It also logs an import error for any `*.plans.json` file in the scanned directory, so keep companion plan files in `plans/` rather than `runs/`.
- **Weekly trend windows:** With `--period-days 7` and `--lookback-days 7`, the first period-over-period comparison appears after 7 days once runs span two consecutive windows. Both `report trends` and `report regressions` are for reading and reporting; `report regressions` exits `0` even when it finds a slowdown, so do not use it to fail a CI job.
- **Hardware separation for local engines:** `results.db` does not separate runs by processor model. When monitoring a local engine such as DuckDB, run on a dedicated machine or keep a separate SQLite database per processor model (`environment.cpu_model`).
- **Plan history lookup:** `benchbox plan-history` matches exact stored query IDs (pass `Q5`, not `5`, `05`, or `q05`) and exact platform casing (`DuckDB`). `--check-flapping` flags queries whose plans switch back and forth across runs. A plan change is a reason to investigate rather than proof that the engine changed, because data growth, refreshed table statistics, and configuration changes can also alter plans.

### Diff archived query plans

When `plan-history` or a trend report flags a shift, compare the full plans from two archived runs in `plans/`:

```bash
OLD_RUN=$(find "$STATE_DIR/plans" -maxdepth 1 -name '*.json' ! -name '*.plans.json' | sort | head -n 1)
NEW_RUN=$(find "$STATE_DIR/plans" -maxdepth 1 -name '*.json' ! -name '*.plans.json' | sort | tail -n 1)

benchbox compare "$OLD_RUN" "$NEW_RUN" --include-plans --non-interactive
```

## Gate planned upgrades with `benchbox compare`

When you plan an engine, driver, or warehouse configuration upgrade, gate the job with `benchbox compare` against a saved baseline (built from several runs on matching hardware, with its companion `.plans.json` file kept beside it). Use scale factor 1 or larger for timing gates and pass both minimum-delta floors so short-query jitter does not cause false alarms:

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

### Exit codes

Branch on exit codes so your pipeline separates platform findings from broken jobs:

| Exit code | Command | Meaning |
| --- | --- | --- |
| 0 | Any | Passed |
| 1 or 2 | Any | Unreadable file, malformed value, or invalid option combination |
| 3 | `compare` | A query or aggregate slowed past both thresholds, or a baseline query is missing or failed |
| 4 | `compare` | The two results are not comparable (different execution variants or timing modes) |
| 5 | `results validate` | The result file failed validation (or warned with `--fail-on-warn`) |
| 6 | `run` | A billable cloud platform was refused under `--non-interactive` without acknowledgement |
| 124 | `run` | The run reached `--timeout` and stopped |

> [!WARNING]
> In BenchBox v0.6.0, `benchbox compare` does not verify that both result files used the same `--scale`. Keep `--scale` identical across baseline and candidate runs.

See [Gate Performance in CI with `benchbox compare`](ci-performance-regression.md) for how to derive minimum-delta floors from baseline runs and for the limits of stored-baseline comparisons.

## Cloud and serverless warehouses

Point the same scheduled workflow at cloud warehouses such as BigQuery, Snowflake, Databricks, or Redshift by changing `--platform`. Queries execute on the cloud service rather than the CI runner, so shared CI hardware does not skew warehouse timings. BenchBox records a server version automatically when the service exposes one, and records no server version when the service does not (for example, all 48 published BigQuery runs recorded no server version); weekly trends still group runs by date either way.

Guard unattended cloud runs against accidental spend:

- Under `--non-interactive`, BenchBox refuses to start a billable platform (exit code `6`) unless you pass `--acknowledge-billable-platform` or set `BENCHBOX_ACKNOWLEDGE_BILLABLE_PLATFORM=1`.
- Run cloud checks nightly or weekly rather than on every commit.
- Set spending limits in your cloud provider as well as `--timeout`: `--timeout` stops BenchBox (exit code `124`), but a query already running in the cloud may not stop with it.

### Verification note

Every DuckDB command on this page was verified in order on the released BenchBox v0.6.0 wheel (including the upgrade gate passing with exit code `0` across two unchanged runs in both directions), along with the non-interactive exit code `6` refusal for `--platform bigquery`. Live cloud warehouse benchmarks against BigQuery, Snowflake, Databricks, or Redshift were not run for this guide.

## Related

- [Gate Performance in CI with `benchbox compare`](ci-performance-regression.md)
- [CI/CD Integration](../advanced/ci-cd-integration.md)
- [CLI `run` reference](../reference/cli/run.md) and [Billable platforms](../reference/cli/run.md#billable-platforms)
- [CLI `report` reference](../reference/cli/report.md)
- [Query plans (`show-plan` and `plan-history`)](../reference/cli/query-plans.md)
