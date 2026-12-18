---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: benchbox-in-action
post_number: 10
requires_release: 0.6.0
type: tutorial
tags: [benchbox, ci-cd, benchmarking, regression-testing, github-actions, duckdb, methodology]
meta_description: "Use BenchBox 0.6.0 in CI/CD to catch data-platform regressions: multi-run baselines, typed exit codes, result validation, timeouts, and cloud spend guards."
---

# Validating data platforms in CI/CD with BenchBox

> Turn benchmark runs into a reliable CI/CD check that catches slowdowns and broken runs without waking the team over runner noise or surprise cloud bills.

**TL;DR**: Naive CI benchmarks fail on runner jitter, hang on unexpected prompts, or cannot tell a real slowdown from a broken workflow. BenchBox 0.6.0 adds the primitives you need for a dependable automated gate: `--non-interactive` safety guards (exit code `6`), hard `--timeout` limits (exit code `124`), built-in bundle validation (`benchbox results validate`, exit code `5`), and noise-aware `benchbox compare` regression gating with distinct exit codes (`3` for a regression, `4` for an incomparable baseline).

---

![CI/CD benchmark gate flowchart for BenchBox v0.6.0 showing benchbox run (--non-interactive, --timeout, --seed) flowing into benchbox results validate and benchbox compare (--fail-on-regression, --min-regression-delta, --min-aggregate-regression-delta), branching to six typed exit codes: 0 healthy, 3 real regression, 4 incomparable runs, 5 validation failed, 6 missing opt-in, and 124 timed out.](../images/v060_cicd_gate_hero.png)

Most teams try CI benchmarking once and turn it off a week later. They run a query suite on a hosted runner, compare it against a baseline captured on a laptop, and spend the next month ignoring flaky red builds.

Hosted runners are noisy. Across BenchBox's own nightly TPC-H SF 0.01 runs on DuckDB, total runtime shifted by up to 25% depending on which CPU model GitHub assigned: roughly 440 ms on one AMD EPYC model, 520-535 ms on a Xeon runner, and 540-590 ms on a second EPYC model. Add an unguarded cloud credential or a hung query, and an automated benchmark can silently burn money or stall a pull request queue.

![Range plot of nightly DuckDB TPC-H SF 0.01 total runtime across three GitHub-assigned CPU models (AMD EPYC model A at ~440 ms, Intel Xeon at 520-535 ms, and AMD EPYC model B at 540-590 ms, spanning a ~25% jitter band), paired with BenchBox v0.6.0 mitigations: multi-run baselines, two-part % and ms thresholds, and deterministic plan capture.](../images/v060_cicd_runner_jitter.png)

BenchBox 0.6.0 gives you five concrete guardrails so CI validation stays quiet when code is healthy and clear when something breaks.

## Five CI/CD guardrails in BenchBox 0.6.0

1. **Non-interactive safety (exit code `6`).** With `--non-interactive`, BenchBox never hangs waiting for a terminal prompt. Runs that target a billable cloud platform stop with exit code `6` unless you pass `--acknowledge-billable-platform`, and automatic driver installs stop unless `BENCHBOX_DRIVER_AUTO_INSTALL=1` is set explicitly.
2. **Hard time limits (exit code `124`).** `--timeout SECONDS` bounds `run`, `run-official`, and `datagen`. If a query or load stalls, BenchBox stops cleanly with exit code `124` and writes a partial result marked `TIMED_OUT` so you can inspect where it stopped.
3. **Result validation before comparison (exit code `5`).** `benchbox results validate <path> --json` checks result files or folders against BenchBox's integrity rules and exits `5` on a failure (or on warnings with `--fail-on-warn`). Running it before `compare` catches incomplete or corrupted runs instead of mistaking a dropped query for a speedup.
4. **Two-part regression thresholds with typed exit codes (`0`, `1`, `2`, `3`, `4`).** `benchbox compare` flags a regression only when a query or aggregate exceeds both a percentage (`--fail-on-regression`) and a millisecond floor (`--min-regression-delta`, `--min-aggregate-regression-delta`). Exit code `3` means a real regression; `4` means the baseline and current run are not comparable (for example, different timing modes or variants); `1` and `2` mean a broken input or flag.
5. **Plan and optimizer checks on upgrades.** Adding `--capture-plans` or running `read_primitives --benchmark-option paired=true` lets a CI job flag query-plan shifts or lost `WHERE` filter simplifications even when row counts stay identical.

## A working GitHub Actions regression gate

This workflow runs DuckDB TPC-H at SF 0.01 on pull requests, nightly schedules, and manual dispatches, validates the saved bundle, compares it against a stored baseline, and branches on BenchBox's exit codes:

```yaml
name: perf-regression

on:
  pull_request:
  schedule:
    - cron: "17 3 * * *"
  workflow_dispatch:

permissions:
  contents: read

env:
  BENCHBOX_VERSION: "0.6.0"
  BASELINE_PATH: perf/baselines/duckdb_tpch_sf001.json
  FAIL_ON_REGRESSION: 10%
  MIN_REGRESSION_DELTA: 7ms
  MIN_AGGREGATE_REGRESSION_DELTA: 82ms

jobs:
  perf-regression:
    name: DuckDB TPC-H SF=0.01 validation gate
    runs-on: ubuntu-24.04
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-python@v5
        with:
          python-version: "3.11"

      - name: Install BenchBox
        run: python -m pip install "benchbox[duckdb]==${BENCHBOX_VERSION}"

      - name: Isolate output directory
        run: echo "BENCHBOX_OUTPUT_DIR=$RUNNER_TEMP/perf-regression" >> "$GITHUB_ENV"

      - name: Run DuckDB TPC-H SF=0.01 power phase
        run: |
          benchbox run \
            --platform duckdb \
            --benchmark tpch \
            --scale 0.01 \
            --phases power \
            --seed 42 \
            --timeout 300 \
            --non-interactive

      - name: Locate result bundle
        id: current
        run: |
          result=$(find "$BENCHBOX_OUTPUT_DIR/results" -maxdepth 1 -name 'tpch_sf001_duckdb_sql_*.json' | head -n 1)
          test -n "$result"
          echo "path=$result" >> "$GITHUB_OUTPUT"

      - name: Validate result integrity
        run: benchbox results validate "${{ steps.current.outputs.path }}" --json

      - name: Compare against stored baseline
        env:
          CURRENT_RESULT: ${{ steps.current.outputs.path }}
        run: |
          set +e
          benchbox compare \
            "$BASELINE_PATH" \
            "$CURRENT_RESULT" \
            --fail-on-regression "$FAIL_ON_REGRESSION" \
            --min-regression-delta "$MIN_REGRESSION_DELTA" \
            --min-aggregate-regression-delta "$MIN_AGGREGATE_REGRESSION_DELTA" \
            --non-interactive
          status=$?
          set -e
          case "$status" in
            0) echo "No regression beyond per-query and aggregate floors." ;;
            3) echo "::error::Performance regression exceeded ${FAIL_ON_REGRESSION} and floor."; exit 1 ;;
            4) echo "::error::Results are not comparable; rebuild the baseline."; exit 1 ;;
            1|2) echo "::error::Invalid compare input or flags (exit ${status})."; exit 1 ;;
            *) echo "::error::Unexpected compare exit status ${status}."; exit 1 ;;
          esac

      - name: Upload result artifact
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: perf-regression-result
          path: ${{ env.BENCHBOX_OUTPUT_DIR }}/results/*.json
          retention-days: 30
```

Pinning `BENCHBOX_VERSION` turns every BenchBox upgrade into a reviewed pull request where you can refresh the baseline in the same change. Treating exit `3` separately from `1`, `2`, `4`, `5`, and `124` ensures engineers immediately know whether they are looking at a real slowdown, a stale baseline, a corrupted output, or a timed-out job.

## Build a baseline that does not cry wolf

Never copy a laptop run or a single CI run into `BASELINE_PATH`. Build the baseline from **at least five runs on one runner class**:

1. **Collect five or more CI artifacts** using the workflow above (initial runs still upload their result artifacts even before a baseline exists).
2. **Filter to one CPU model.** Read `environment.cpu_model` from each result and build the per-query median from the slowest CPU model that has at least five runs. Slower runners then compare cleanly, and faster runners do not trigger false failures.
3. **Derive the two millisecond floors from measured spread.** Multiply the largest single-query spread across baseline runs by `1.25` (rounded up) for `--min-regression-delta`, and multiply the total-time spread by `1.25` (rounded up) for `--min-aggregate-regression-delta`.

In BenchBox's own nightly DuckDB gate, nine runs showed a 5.4 ms max per-query spread (Q18), producing a `7ms` per-query floor (`1.25 * 5.4 = 6.75`), while six runs on the baseline CPU class spanned 539.8 to 604.7 ms (64.9 ms spread), producing an `82ms` aggregate floor (`1.25 * 64.9 = 81.1`). The noisiest normal night passes, while a uniform 2x slowdown fails reliably.

Rebuild the baseline after runner-image changes, major engine upgrades, or deliberate optimizations you want to lock in. Do not keep loosening thresholds to silence noise; rebuild from fresh runs instead.

## Extending validation to cloud warehouses and upgrades

The same CLI contract scales beyond embedded engines:

- **Cloud platforms on a schedule, not every PR.** Keep pull-request checks on fast embedded engines (DuckDB, DataFusion, Polars, ClickHouse Local) and run cloud warehouses (Snowflake, BigQuery, Databricks, Redshift) on nightly or release workflows with `--acknowledge-billable-platform`, `--timeout`, and small scale factors so costs stay bounded.
- **Upgrade verification with query plans.** Before bumping a database version, save a baseline bundle with `--capture-plans` (or run `read_primitives --benchmark-option paired=true --capture-plans --analyze-plans`). After upgrading, replay with the same `--seed` and check both timings and plan changes.

## What this gate will and will not catch

Be clear about the trade-offs of a stored-baseline CI gate on hosted runners:

- **Good for broad or clear slowdowns.** With hosted-runner floors, this gate catches uniform slowdowns above roughly 15% and multi-millisecond per-query regressions. It cannot reliably detect a 3-5% micro-regression on sub-second queries; for tight sensitivity, increase `--scale` or run on dedicated hardware.
- **Query timings only.** `benchbox compare` evaluates measured query execution times, not data generation or load duration.
- **Validate before comparing.** `benchbox compare` walks queries present in both files and skips missing ones, so a vanished query can look like a faster total unless `benchbox results validate` runs first.
- **Check `environment.cpu_model` on aggregate failures.** When the total regresses without a single clear query culprit, compare the failing run's CPU model against the baseline's before chasing a code regression.

## Sources

- [Gate Performance in CI with `benchbox compare`](../guides/ci-performance-regression.md)
- [CI/CD Integration Guide](../advanced/ci-cd-integration.md)
- [Investigating WHERE clause simplification](../benchmarks/where-simplification.md)
- [BenchBox CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/main/CHANGELOG.md)
