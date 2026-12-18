# Outline: Validating data platforms in CI/CD with BenchBox

**Audience:** Data engineers and platform teams automating benchmark checks in CI/CD.
**Format:** BenchBox in Action, post 10 (`tutorial`, 1,000-1,500 words).
**Requires release:** 0.6.0.
**Thesis:** Reliable CI/CD data-platform validation requires five things working together: non-interactive spend/prompt guards, hard timeouts, pre-compare result integrity checks, multi-run baselines calibrated to hosted-runner CPU spread, and distinct exit codes that separate regressions from broken pipelines.

## Sections

1. **Hook:** Why naive CI benchmarks fail (hosted-runner CPU variance up to 25%, flaky false alarms, hung jobs, surprise cloud spend).
2. **Five CI/CD guardrails in BenchBox 0.6.0:** `--non-interactive` + exit code `6`, `--timeout` + exit code `124`, `benchbox results validate --json` + exit code `5`, `benchbox compare` two-part thresholds + exit codes `0`/`1`/`2`/`3`/`4`, and `--capture-plans` / `paired=true` upgrade checks.
3. **Working GitHub Actions workflow:** Copy-pasteable DuckDB TPC-H SF 0.01 workflow pinning `0.6.0`, validating before comparing, branching on exit codes, and uploading artifacts.
4. **Building a noise-aware baseline:** Five+ CI runs on the slowest runner CPU model (`environment.cpu_model`), `1.25x` spread floors (worked numbers from BenchBox's own nightly gate: `7ms` per-query, `82ms` aggregate), and when to rebuild.
5. **Cloud warehouses and engine upgrades:** Scheduled cloud checks with `--acknowledge-billable-platform` and `--timeout`; pre/post-upgrade plan and filter checks.
6. **Honest limitations & Sources:** What hosted-runner gates catch vs miss, query-only timing scope, why pre-compare validation matters, and links to site CI guides.
