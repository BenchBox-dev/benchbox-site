# Outline: reading query plans alongside benchmark results

**Series / type**: building-benchbox, technical-challenge. Target 1,100-1,400 words.
**Audience**: engineers who run benchmarks, debug query regressions, or evaluate database engines and want to understand why timings look the way they do.

## Title

`Reading query plans alongside benchmark results` (47 characters)

## Thesis

A timing tells you how long a query took; a query plan tells you what the engine did. Capturing plans outside the timed window lets engineers separate optimizer regressions from environment noise, compare engines concretely, and catch plan instability in CI, the terminal, the Results Explorer, and MCP.

## Sections

1. **Four questions timings alone cannot answer**
   - Optimizer change vs environment noise (define query plan and plan fingerprint up front; mark illustrative scenarios clearly).
   - Cross-engine execution differences.
   - Per-operator bottlenecks inside slow queries.
   - Plan stability across upgrades and CI runs.
2. **Capturing plans without skewing timings**
   - Plan capture is opt-in via `--capture-plans`, running outside the query timer (static `EXPLAIN` is the default mode once enabled, ~1-5 ms per query; observed +1.62% median TPC-H SF 1 and +2.06% TPC-DS SF 1 whole-command wall time across 3 paired hosted-Linux multi-phase DuckDB runs with `--plan-config scope:power`, with higher cold first samples).
   - Opt-in `--analyze-plans` (`EXPLAIN ANALYZE`, ~1x runtime outside the timer; SELECT-only, DML stays static; BigQuery harvests from the completed job; DataFrame engines capture outside timed collection).
3. **Inspecting and comparing plans in the terminal (one continuous `Q5` workflow)**
   - Capture `$BASELINE` and `$CANDIDATE` into isolated results directories (asserting 1 primary result each, excluding `*.plans.json`) with `BENCHBOX_PLAN_HISTORY_DIR=./plan_history` set before repeated runs.
   - `benchbox show-plan` using `Q5` and an abridged view of the real captured DuckDB SF 1 plan (`tpch-duckdb-sf1.0-20261217-948e6362.plans.json`, 18 logical nodes), `--format json` for analyzed physical properties.
   - `benchbox compare --include-plans --plan-threshold 0.9` plus clarify that `--normalize-plan-literals` stores an additional normalized fingerprint without automatically switching `compare` or `plan-history`.
   - Capture a 3rd run, then run `benchbox plan-history --query-id Q5 --history-dir ./plan_history --check-flapping` (exact `Q5` ID match, case-sensitive `--platform DuckDB` only if sharing history across engines).
4. **Reading plans in the Results Explorer and through MCP**
   - Explorer **View query plans** under **Execution plans** (full-resolution image link, query/run/phase picker within a result, physical operator view).
   - MCP `get_query_plan` tool for AI-assisted regression triage.
5. **What fingerprints guarantee, and where platforms differ**
   - Recorded logical structure only: matching fingerprints do not guarantee identical pushed filters, physical operators, or engine-specific properties (check `show-plan --format json` or Explorer physical details).
   - SQL vs DataFrame engine support (note Beta status for Redshift and DataFusion structured parsers; Dask plan capture unsupported; `--plan-config queries:5` vs `--queries 5`).
   - Published Explorer coverage scope.
6. **Try it on your own workload**
   - Copy-paste reproducible local workflow with explicit file variables (no shell-redirect `<result_file>` placeholders) and links to `query-plan-analysis.md` and `cli/query-plans.md`.
