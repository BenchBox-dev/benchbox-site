---
tags: [guide, performance]
---

# Gate Performance in CI with `benchbox compare`

This guide shows how to fail a CI job when a benchmark gets slower, using `benchbox compare` against a stored baseline, and explains the limits of that approach.

> [!NOTE]
> BenchBox retired its own nightly performance check in December 2026 as a low-signal scheduled job, and its former `scripts/perf_smoke_baseline.py` builder script is no longer on `develop`. Before retiring the check, BenchBox moved from a slowest-CPU-model baseline to one baseline per CPU model. Earlier hosted-runner sensitivity figures collected before the December 2026 DuckDB query-timing fix are no longer cited here.

A naive check, which runs the benchmark once and compares it with a number you measured on your laptop, does not work. Hosted runners vary from night to night and from machine to machine, so a single-run comparison either fails on noise or has to be loosened until it misses real regressions. A stored-baseline check needs a baseline matched to the runner's hardware and thresholds derived from measured spread on that hardware.

## The design in one page

1. A workflow runs a fixed benchmark on pull requests, on a schedule, or on demand.
2. `benchbox compare` compares each run with a **baseline file stored in your repository** for that runner hardware.
3. The baseline is the per-query median of at least five earlier runs on **a dedicated runner**, or **one baseline per processor model** on shared hosted runners. It is never one run, and never a local laptop run.
4. A query counts as regressed only when it is slower by more than a percentage **and** by more than a minimum number of milliseconds. The same two-part rule applies to the total time. Both minimums come from the spread you measured on that runner class, not from a guess.
5. The job branches on the distinct exit codes of `compare`.

This design stores a baseline per hardware class. An alternative runs the base commit and the head commit in the same job and compares them with each other, which removes runner variation between runs.

## Build the baseline

Run the benchmark at least five times on the hardware that the gate will use, keep each result file, and build the baseline from them:

- **Use several runs.** A single run carries its own noise, so copying it over the baseline only moves the noise problem into the baseline. Use the per-query median of at least five runs.
- **Use a dedicated runner, or keep one baseline per processor model.** Shared hosted runners assign different CPU models across runs. A single baseline built from a mixed pool fails when a job lands on slower hardware, and a single baseline built from only the slowest CPU model hides real slowdowns whenever a job lands on faster hardware. Instead, either pin the job to a dedicated runner with consistent hardware, or inspect `environment.cpu_model` in each result JSON, build a separate baseline for each CPU model that has at least five runs, and treat runs on an unmapped CPU model as neutral until that model has a baseline.
- **Never use a local run.** A laptop is a different machine with different thermal and background-load noise.
- **Keep the sources.** Store a record of which runs went into each baseline, with their CPU models and totals, next to the baseline file.

The [example workflow](#the-example-workflow) uploads each run's primary result file as an artifact named `perf-regression-result`. Normal pull-request and scheduled runs fail closed if you expect a baseline on a dedicated runner (or report neutral on a shared runner whose `environment.cpu_model` has no committed baseline yet). To bootstrap a baseline, dispatch the workflow five or more times manually (`workflow_dispatch`) with `bootstrap_baseline=true` so each run uploads its primary artifact without comparing.

Group the downloaded results by `environment.cpu_model` (or take all runs if you use a dedicated runner), compute the per-query median for each group of at least five runs, and compute the two millisecond floors from the spread within that group. BenchBox's former `scripts/perf_smoke_baseline.py` builder was removed when the nightly check was retired, so it is no longer on `develop`; any team adopting stored baselines should maintain its own small builder or run a dedicated runner.

Commit each baseline and its sources record. Rebuild them after a runner change, after a dependency upgrade that moves every query, and after a deliberate performance change you want to lock in. Rebuild from fresh runs rather than raising a threshold: if the noise floor creeps but no single change regressed, a new baseline is the fix.

## Choose the thresholds

`benchbox compare` takes three options that decide whether a run fails:

| Option | Meaning |
| --- | --- |
| `--fail-on-regression 10%` | Fail when something is more than 10% slower than the baseline. Without this option a regression never changes the exit status. |
| `--min-regression-delta <N>ms` | Count a query as regressed only when it is also slower by more than this. Applies to individual queries. |
| `--min-aggregate-regression-delta <N>ms` | Count a total or average as regressed only when it is also slower by more than this. Applies to aggregate metrics. |

Both minimum-delta options need `--fail-on-regression`. A query or an aggregate fails the gate on timing only when it is over the percentage **and** over its minimum delta (a missing or failed baseline query fails the gate with exit code 3 regardless of either threshold). At very small scale factors a percentage alone is too sensitive because individual queries finish in milliseconds and normal scheduling jitter exceeds 10%.

### Derive the minimum deltas from measured spread

Take the same-hardware runs you built the baseline from (at least five runs for that runner or CPU model).

1. **Per-query spread.** For each query, subtract its lowest time from its highest across the runs. The largest of these is the per-query spread.
2. **Per-query floor.** Multiply the largest spread by 1.25 and round up to a whole millisecond. That is `--min-regression-delta`.
3. **Aggregate spread.** Subtract the lowest total from the highest total across the runs.
4. **Aggregate floor.** Multiply by 1.25 and round up. That is `--min-aggregate-regression-delta`.

The 10% figure is a starting point. On small benchmarks, the two millisecond floors usually bind before the percentage does. Always derive both floors from your own runs on your own runners, and recompute them whenever you rebuild a baseline.

> [!NOTE]
> The floor is derived from a finite sample of runs. A later run can exceed it. Measure more runs when you can, use a larger scale factor so queries run longer, and treat a failure that disappears on a re-run as a sign to inspect the floor and hardware rather than assuming a code regression.

## Branch on the exit codes

`benchbox compare` in file mode (two result files) exits with:

| Code | Meaning | What to do |
| --- | --- | --- |
| 0 | No regression beyond the thresholds. | Pass. |
| 1 | An input could not be read, or an option value is malformed (for example `--fail-on-regression ten`). | Fix the job. This is not a performance finding. |
| 2 | Invalid option combination, for example a minimum-delta option without `--fail-on-regression`. | Fix the job. |
| 3 | Regression gate failed: a slowdown exceeded `--fail-on-regression` and its minimum delta, or a baseline query was missing or failed in the current run. | Fail the build and inspect both timings and missing/failed queries. |
| 4 | The two results cannot be compared: different execution variants or timing modes. | Rebuild the baseline from runs that match the current ones. |

Exit code 6, an acknowledgement refused for a billable platform, applies to runs of billable platforms and does not occur when comparing two files. Codes 75 to 79 belong to BenchBox's heavy-work host lock and are never `compare` results.

Treat 3 differently from every other nonzero code. A 3 is a regression-gate finding (a slowdown past the thresholds, or a missing/failed baseline query) that someone should read. A 1, 2 or 4 means the gate did not measure anything, and a job that fails the same way for both gives people no way to tell a slow or incomplete build from a broken pipeline. The example workflow maps each code to its own message.

## The example workflow

This workflow runs DuckDB on TPC-H, selects the stored baseline matching the runner's `environment.cpu_model` (or uses one file on a dedicated runner), validates the bundle, and branches on the exit codes of `compare`. Replace `MIN_REGRESSION_DELTA` and `MIN_AGGREGATE_REGRESSION_DELTA` with values derived from your own runs, and consider a larger scale factor (such as `--scale 1`) if your runners can spare the time. The actions are pinned to commit SHAs.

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
  BASELINE_DIR: perf/baselines
  FAIL_ON_REGRESSION: 10%
  # Replace both floors with values derived from your own runs on matching hardware.
  MIN_REGRESSION_DELTA: 10ms
  MIN_AGGREGATE_REGRESSION_DELTA: 100ms

jobs:
  perf-regression:
    name: DuckDB TPC-H regression gate
    runs-on: ubuntu-24.04
    timeout-minutes: 15
    steps:
      - name: Checkout code
        uses: actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09

      - name: Set up Python
        uses: actions/setup-python@ece7cb06caefa5fff74198d8649806c4678c61a1
        with:
          python-version: '3.11'

      - name: Install BenchBox
        run: python -m pip install "benchbox[duckdb]==${BENCHBOX_VERSION}"

      - name: Set isolated benchmark output
        run: echo "BENCHBOX_OUTPUT_DIR=$RUNNER_TEMP/perf-regression" >> "$GITHUB_ENV"

      - name: Run DuckDB TPC-H power phase
        run: |
          benchbox run \
            --platform duckdb \
            --benchmark tpch \
            --scale 0.01 \
            --phases power \
            --timeout 300 \
            --non-interactive

      - name: Locate current result file
        id: current
        run: |
          results=()
          while IFS= read -r result; do
            results+=("$result")
          done < <(find "$BENCHBOX_OUTPUT_DIR/results" -maxdepth 1 -name 'tpch_sf001_duckdb_sql_*.json' ! -name '*.plans.json' -print)
          if [[ "${#results[@]}" != "1" ]]; then
            echo "Expected one current result file, found ${#results[@]}." >&2
            exit 1
          fi
          echo "path=${results[0]}" >> "$GITHUB_OUTPUT"

      - name: Validate result integrity
        run: benchbox results validate "${{ steps.current.outputs.path }}" --fail-on-warn --json

      - name: Compare against stored baseline for this CPU model
        if: inputs.bootstrap_baseline != true
        env:
          CURRENT_RESULT: ${{ steps.current.outputs.path }}
        run: |
          cpu_model="$(jq -r '.environment.cpu_model // empty' "$CURRENT_RESULT")"
          if [[ -z "$cpu_model" ]]; then
            echo "::warning::Result recorded no environment.cpu_model; skipping comparison."
            exit 0
          fi
          cpu_slug="$(printf '%s' "$cpu_model" | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9]+/-/g; s/^-|-$//g')"
          baseline_path="${BASELINE_DIR}/duckdb_tpch_sf001_${cpu_slug}.json"
          if [[ ! -f "$baseline_path" ]]; then
            echo "::warning::No baseline for CPU model '${cpu_model}' (${baseline_path}); reporting neutral."
            exit 0
          fi
          set +e
          benchbox compare \
            "$baseline_path" \
            "$CURRENT_RESULT" \
            --fail-on-regression "$FAIL_ON_REGRESSION" \
            --min-regression-delta "$MIN_REGRESSION_DELTA" \
            --min-aggregate-regression-delta "$MIN_AGGREGATE_REGRESSION_DELTA" \
            --non-interactive
          status=$?
          set -e
          case "$status" in
            0)
              echo "No regression beyond the per-query and aggregate floors."
              ;;
            3)
              echo "::error::Regression gate failed: a query or the aggregate exceeded ${FAIL_ON_REGRESSION} and its floor, or a baseline query was missing/failed."
              exit 1
              ;;
            4)
              echo "::error::Baseline and current result are not comparable (different variant or timing mode). Rebuild the baseline."
              exit 1
              ;;
            2)
              echo "::error::Invalid compare options: the minimum-delta options require --fail-on-regression."
              exit 1
              ;;
            1)
              echo "::error::compare failed: unreadable result file or invalid FAIL_ON_REGRESSION or minimum-delta value."
              exit 1
              ;;
            *)
              echo "::error::compare exited with unexpected status ${status}."
              exit 1
              ;;
          esac

      - name: Upload result artifact
        if: always() && steps.current.outputs.path != ''
        uses: actions/upload-artifact@b7c566a772e6b6bfb58ed0dc250532a479d7789f
        with:
          name: perf-regression-result
          path: ${{ steps.current.outputs.path }}
          retention-days: 30
```

On a dedicated runner with fixed hardware, you can simplify the compare step to point at a single `BASELINE_PATH` and fail closed if that file is missing. Pin BenchBox to one version so a BenchBox upgrade is a reviewed change that comes with refreshed baselines.

Before you rely on the gate, test it in both directions. A normal run must exit 0. Then check that a regression exits 3, for example by comparing the baseline with a copy whose query times you have raised by more than both floors:

```bash
benchbox compare perf/baselines/duckdb_tpch_sf001.json slowed.json \
  --fail-on-regression 10% --min-regression-delta 10ms --min-aggregate-regression-delta 100ms
echo $?
```

## What this gate cannot detect

The gate is a trade. Minimum deltas keep scheduling noise from failing builds, and the same minimums hide real slowdowns. Earlier sensitivity figures for BenchBox's retired nightly check were measured before the December 2026 DuckDB query-timing fix and are omitted here, but the structural limits of `benchbox compare` against a stored baseline still apply:

### Small queries can double and pass

A query counts as regressed only when it is slower by more than the percentage threshold **and** by more than `--min-regression-delta`. When a query runs in only a few milliseconds, any floor large enough to absorb runner jitter lets a large relative slowdown pass.

### Small regressions can stack below the aggregate floor

When `--min-aggregate-regression-delta` is larger than the percentage threshold of the total baseline time, the millisecond floor decides. Several queries can each slow down below `--min-regression-delta` without tripping the aggregate floor until their combined slowdown crosses it.

### The average rarely trips before the total

`compare` applies `--min-aggregate-regression-delta` to both the total time and the average query time. Because the average is the total divided by the number of measured query executions, the total crosses the same millisecond floor long before the average does.

### Only the last measured execution of each query is judged

Per query, `compare` reads the last recorded execution. A spike in an earlier iteration, or in warm-up, does not trigger the per-query check and appears only through the total when it is large enough to cross the aggregate floor.

### Unmapped runner classes stay neutral on shared runners

Keeping one baseline per `environment.cpu_model` avoids comparing fast and slow CPUs against the same file, at the cost of reporting neutral whenever a hosted runner pool introduces a new CPU model until you collect enough runs to add its baseline. A dedicated runner avoids that gap altogether.

### Work that is not compared

Only the query timings of the measured phase are compared. Setup, data loading, warm-up, and validation time are outside the gate. Also note that in BenchBox 0.6.0, `compare` does not verify that both result files used the same `--scale`.

### Missing and failed queries fail the gate

In BenchBox 0.6.0, `compare --fail-on-regression` exits `3` whenever any baseline query is missing or failed in the current run, regardless of the percentage and millisecond thresholds. Run `benchbox results validate <file> --fail-on-warn --json` (exit `5`) beforehand as well to catch corrupt or incomplete bundles before comparison.

### A fixed baseline, no trend memory, and no retry

- Slow drift is caught eventually because each run compares against the same reference, unless rebuilding the baseline bakes unflagged creep into the new baseline.
- Neighbouring runs are not compared with each other, so a noisy runner and a real regression look similar in a single job log.
- The gate does not retry automatically; a noisy failure needs a re-run by a person.
- On pull requests the workflow gates every change; scheduled runs catch regressions asynchronously after merge.

### What the gate is good for

It catches large, broad slowdowns in the benchmarked queries, plus missing or failed baseline queries. It does not catch small micro-regressions on very short workloads, and it does not measure anything outside the timed queries. If you need to detect small regressions reliably, use a larger scale factor so each query runs longer, run on a dedicated runner with consistent hardware, or run base and head commits in the same job.

## Related

- [Result Bundle Schema (2.14)](../reference/result-schema.md) describes the result files that `compare` reads.
- [Platform Comparison Guide](platform-comparison.md) covers comparing platforms with each other rather than a build with its baseline.
