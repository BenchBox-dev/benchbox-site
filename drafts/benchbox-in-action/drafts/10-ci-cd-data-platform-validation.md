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

**TL;DR**: Naive CI benchmarks fail on runner jitter, hang on unexpected prompts, or cannot tell a real slowdown from a broken workflow. BenchBox 0.6.0 adds the primitives you need for a dependable automated gate: `--non-interactive` safety guards (exit code `6`), hard `--timeout` limits (exit code `124`), built-in bundle validation (`benchbox results validate`, exit code `5`), and noise-aware `benchbox compare` regression gating with distinct exit codes (`3` for a regression or missing/failed baseline query, `4` for an incomparable baseline).

---

![CI/CD benchmark gate flowchart showing benchbox run, strict results validate --fail-on-warn, and compare (--fail-on-regression 10%, --min-regression-delta 7ms, --min-aggregate-regression-delta 82ms) with distinct exit codes 0, 3, 4, 5, 6, and 124.](../images/v060_cicd_gate_hero.png)

Hosted CI runners are noisy. Across a historical cohort of BenchBox's nightly TPC-H SF 0.01 runs on DuckDB, representative total runtimes spanned roughly 440 ms on an AMD EPYC 9V74 host, 520-535 ms on Intel Xeon hosts (8370C/8573C), and 540-590 ms on AMD EPYC 7763 hosts (34% slower than the fastest host, or 25% faster than the slowest; an additional EPYC 7763 calibration run reached 604.7 ms). Comparing a single CI run against a laptop baseline guarantees flaky builds, and an unguarded cloud credential or hung query can silently burn money or stall a pull-request queue.

![Representative historical DuckDB TPC-H SF 0.01 total runtimes across GitHub-assigned CPU models (EPYC 9V74 ~440 ms, Xeon 8370C/8573C 520-535 ms, EPYC 7763 540-590 ms), paired with BenchBox v0.6.0's multi-run baselines, two-part % and ms thresholds, and plan-diff reporting.](../images/v060_cicd_runner_jitter.png)

BenchBox 0.6.0 gives you five concrete guardrails so CI validation stays quiet when code is healthy and clear when something breaks.

## Five CI/CD guardrails in BenchBox 0.6.0

1. **Non-interactive safety (exit code `6`).** With `--non-interactive`, BenchBox never hangs waiting for a terminal prompt. Runs that target a billable cloud platform stop with exit code `6` unless you pass `--acknowledge-billable-platform`, and automatic driver installs stop unless `BENCHBOX_DRIVER_AUTO_INSTALL=1` is set explicitly.
2. **Hard time limits (exit code `124`).** `--timeout SECONDS` bounds `run`, `run-official`, and `datagen`. If a query or load stalls, BenchBox stops cleanly with exit code `124` and writes a partial result marked `TIMED_OUT` so you can inspect where it stopped. On cloud platforms, query cancellation is best-effort rather than a guaranteed spend cap.
3. **Result validation before comparison (exit code `5`).** `benchbox results validate <path> --json` checks result files or folders against BenchBox's integrity rules and exits `5` on a failure. Pass `--fail-on-warn` if you want validation warnings (such as a single missing query above the validator's 80% completeness error threshold) to stop the pipeline before comparison.
4. **Regression gating with typed exit codes (`0`, `1`, `2`, `3`, `4`).** `benchbox compare --fail-on-regression` exits `3` whenever a query or aggregate exceeds both a percentage (`--fail-on-regression`) and a millisecond floor (`--min-regression-delta`, `--min-aggregate-regression-delta`) **or** whenever any baseline query is missing or failed in the current run. Exit `4` means the baseline and current run are not comparable (for example, different timing modes or variants); `1` and `2` mean a broken input or flag.
5. **Plan and optimizer visibility on upgrades.** Adding `--capture-plans` with `benchbox compare --include-plans` (see [Reading query plans alongside benchmark results](../../building-benchbox/drafts/27-publishing-query-plans-with-benchmark-results.md)) reports plan shifts alongside timings, and `read_primitives --benchmark-option paired=true` surfaces lost `WHERE` filter simplifications even when row counts stay identical (failing CI automatically on a plan change alone requires an explicit policy check on the plan diff output or JSON).

## A working GitHub Actions regression gate

This workflow runs DuckDB TPC-H at SF 0.01 on pull requests, nightly schedules, and manual dispatches, validates the saved bundle, fails closed on normal runs if `$BASELINE_PATH` is missing (skipping comparison only when you manually dispatch `bootstrap_baseline=true` to collect initial baseline artifacts), and branches explicitly on `compare`'s exit codes (earlier `run` and `validate` steps fail the job directly on exits `5`, `6`, or `124`):

```yaml
name: perf-regression

on:
  pull_request:
  schedule:
    - cron: "17 3 * * *"
  workflow_dispatch:
    inputs:
      bootstrap_baseline:
        description: "Collect baseline artifact without comparing"
        type: boolean
        default: false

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

      - name: Locate primary result bundle
        id: current
        run: |
          mapfile -t results < <(
            find "$BENCHBOX_OUTPUT_DIR/results" -maxdepth 1 -type f \
              -name 'tpch_sf001_duckdb_sql_*.json' ! -name '*.plans.json' | sort
          )
          test "${#results[@]}" -eq 1
          echo "path=${results[0]}" >> "$GITHUB_OUTPUT"

      - name: Validate result integrity
        run: benchbox results validate "${{ steps.current.outputs.path }}" --fail-on-warn --json

      - name: Compare against stored baseline
        if: inputs.bootstrap_baseline != true
        env:
          CURRENT_RESULT: ${{ steps.current.outputs.path }}
        run: |
          if [[ ! -f "$BASELINE_PATH" ]]; then
            echo "::error::Missing baseline ${BASELINE_PATH}. Commit a baseline or run workflow_dispatch with bootstrap_baseline=true."
            exit 1
          fi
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
            3) echo "::error::Regression gate failed (slowdown, missing, or failed baseline query)."; exit 1 ;;
            4) echo "::error::Results are not comparable; rebuild the baseline."; exit 1 ;;
            1|2) echo "::error::Invalid compare input or flags (exit ${status})."; exit 1 ;;
            *) echo "::error::Unexpected compare exit status ${status}."; exit 1 ;;
          esac

      - name: Upload primary result artifact
        if: always() && steps.current.outputs.path != ''
        uses: actions/upload-artifact@v4
        with:
          name: perf-regression-result
          path: ${{ steps.current.outputs.path }}
          retention-days: 30
```

Notice three operational details in the YAML: excluding `*.plans.json` and asserting `test "${#results[@]}" -eq 1` ensures enabling `--capture-plans` never feeds a plan companion into `compare`; uploading only `${{ steps.current.outputs.path }}` under `perf-regression-result` (add a separate upload step if you also want to archive `.plans.json` companions) keeps `examples/ci/build-perf-baseline.sh` working cleanly; and gating bootstrap behind an explicit `bootstrap_baseline=true` dispatch input guarantees that an accidentally deleted or renamed `$BASELINE_PATH` fails CI loudly instead of silently disabling regression protection.

Pinning `BENCHBOX_VERSION` turns every BenchBox upgrade into a reviewed pull request where you can refresh the baseline in the same change.

## Build a baseline that does not cry wolf

Never copy a laptop run or a single CI run into `BASELINE_PATH`. Build the baseline from **at least five runs on one runner class**:

1. **Bootstrap with explicit `workflow_dispatch` runs.** Trigger the workflow five or more times with `bootstrap_baseline=true` so each run uploads its single primary result artifact without failing on the missing baseline.
2. **Filter to one CPU model.** Pass those five or more GitHub Actions run IDs to BenchBox's baseline builder (`./build-perf-baseline.sh RUN_ID_1 RUN_ID_2 RUN_ID_3 RUN_ID_4 RUN_ID_5`, from `examples/ci/build-perf-baseline.sh`), which downloads each run's `perf-regression-result` artifact, reads `environment.cpu_model`, and builds the per-query median from the slowest CPU model with at least five runs. Slower runners then compare cleanly, and faster runners do not trigger false failures.
3. **Derive the two millisecond floors from measured spread.** Multiply the largest single-query spread across the collected runs by `1.25` (rounded up, with a 5 ms minimum floor and 15 ms cap in BenchBox's baseline builder) for `--min-regression-delta`, and multiply the total-time spread on the baseline CPU class by `1.25` (rounded up) for `--min-aggregate-regression-delta`.

In BenchBox's historical nightly DuckDB calibration, the nine collected runs showed a 5.4 ms max per-query spread (Q18), producing a `7ms` per-query floor (`ceil(5.4 * 1.25) = 7`). Five qualifying EPYC 7763 runs went into the stored baseline (539.8 to 586.1 ms, which alone yields a 58 ms floor), and including a sixth EPYC 7763 calibration run at 604.7 ms gave a 64.9 ms aggregate spread and the historical `82ms` aggregate floor (`ceil(64.9 * 1.25) = 82`). The noisiest normal night passes, while a uniform 2x slowdown fails reliably.

Rebuild the baseline after runner-image changes, major engine upgrades, or deliberate optimizations you want to lock in. Do not keep loosening thresholds to silence noise; rebuild from fresh runs instead.

## Extending validation to cloud warehouses and upgrades

The same CLI contract scales beyond embedded engines:

- **Cloud platforms on a schedule, not every PR.** Keep pull-request checks on fast embedded engines (DuckDB, DataFusion, Polars, ClickHouse Local) and run cloud warehouses (Snowflake, BigQuery, Databricks, Redshift) on nightly or release workflows with `--acknowledge-billable-platform`, `--timeout`, and small scale factors (pair `--timeout` with warehouse-side resource monitors, since cloud query cancellation is best-effort).
- **Upgrade verification with query plans.** Before bumping a database version, save a baseline bundle with `--capture-plans`. After upgrading, replay with the same `--seed` and pass `--include-plans` to `benchbox compare` so plan shifts are reported alongside timing changes (add a policy check on the plan diff output or JSON if you want plan changes alone to fail CI).

## What this gate will and will not catch

Be clear about the trade-offs of a stored-baseline CI gate on hosted runners:

- **Good for broad or clear slowdowns on the baseline runner class.** With hosted-runner floors, this gate catches uniform slowdowns above roughly 15% relative to the baseline CPU class and multi-millisecond per-query regressions (faster hosts in the pool can mask larger slowdowns). For tight 3-5% sensitivity, increase `--scale` or run on dedicated hardware.
- **Query timings and missing/failed queries only.** `benchbox compare --fail-on-regression` gates measured query times plus any missing or failed baseline queries (exit `3`), not data generation or load duration.
- **Check `environment.cpu_model` on aggregate failures.** When the total regresses without a single clear query culprit, compare the failing run's CPU model against the baseline's before chasing a code regression.

## Sources

- [Gate Performance in CI with `benchbox compare`](../guides/ci-performance-regression.md)
- [CI/CD Integration Guide](../advanced/ci-cd-integration.md)
- [Investigating WHERE clause simplification](../benchmarks/where-simplification.md)
- [BenchBox v0.6.0 CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.0/CHANGELOG.md)
