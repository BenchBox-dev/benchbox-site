# Outline: Validating data platforms in CI/CD with BenchBox

**Published:** [blog/2026-12-26-validating-data-platforms-in-ci-cd-with-benchbox.md](../../../blog/2026-12-26-validating-data-platforms-in-ci-cd-with-benchbox.md)
**Audience:** Data engineers and platform teams automating benchmark checks in CI/CD.
**Format:** BenchBox in Action, post 10 (`tutorial`, 1,000-1,500 words).
**Requires release:** 0.6.0.
**Thesis:** Reliable CI/CD data-platform validation requires five things working together: non-interactive spend/prompt guards, hard timeouts, pre-compare result integrity checks, multi-run baselines calibrated to hosted-runner CPU spread, and distinct exit codes that separate regressions from broken pipelines.

## Sections

1. **Hook:** Why naive CI benchmarks fail (hosted-runner CPU variance across 440-590 ms, +34% vs fastest / -25% vs slowest, flaky false alarms, hung jobs, surprise cloud spend; lead with the measured example instead of unsupported generalizations).
2. **Five CI/CD guardrails in BenchBox 0.6.0:** `--non-interactive` + exit code `6`, `--timeout` + exit code `124` (note cloud query cancellation is best-effort), `benchbox results validate --json` + exit code `5` (use `--fail-on-warn` to reject warnings), `benchbox compare` two-part thresholds + exit codes `0`/`1`/`2`/`3`/`4` (exit `3` fails on both slowdowns past floor and missing/failed baseline queries), and `--capture-plans` / `paired=true` upgrade checks.
3. **Working GitHub Actions workflow:** Copy-pasteable DuckDB TPC-H SF 0.01 workflow pinning `0.6.0`, requiring exactly one primary result file while excluding `*.plans.json` companions, uploading only the primary bundle under `perf-regression-result` so `examples/ci/build-perf-baseline.sh` works cleanly, failing closed if `$BASELINE_PATH` is missing on normal runs (explicit `workflow_dispatch` input `bootstrap_baseline=true` for initial collection), validating strictly (`--fail-on-warn`), and branching on `compare` exit codes.
4. **Building a noise-aware baseline:** Five+ CI runs on the slowest runner CPU model (`environment.cpu_model`), explicit bootstrap steps, `1.25x` spread floors (worked provenance: 9-run ledger -> `5.4 ms` -> `7ms` with 5 ms min / 15 ms cap; 5 EPYC 7763 baseline runs spanning `539.8-586.1 ms` plus 6th EPYC 7763 calibration run at `604.7 ms` -> `82ms` historical aggregate floor vs `58 ms` from the 5 baseline runs alone), and when to rebuild.
5. **Cloud warehouses and engine upgrades:** Scheduled cloud checks with `--acknowledge-billable-platform` and `--timeout` (best-effort cancellation, not a guaranteed cloud-cost cap); pre/post-upgrade plan and filter checks.
6. **Honest limitations & Sources:** What hosted-runner gates catch vs miss (relative to baseline runner class), query-only timing scope, why pre-compare validation matters alongside exit 3, and links to site CI guides and `v0.6.0/CHANGELOG.md`.
