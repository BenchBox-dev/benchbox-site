# Outline: reading query plans alongside benchmark results

**Series / type**: building-benchbox, technical-challenge. Target 1,100-1,400 words.
**Audience**: engineers who run benchmarks, debug query regressions, or evaluate database engines and want to understand why timings look the way they do.

## Title

`Reading query plans alongside benchmark results` (47 characters)

## Thesis

A timing tells you how long a query took; a query plan tells you what the engine did. Capturing plans outside the timed window lets engineers separate optimizer regressions from environment noise, compare engines concretely, and catch plan instability in CI, the terminal, the Results Explorer, and MCP.

## Sections

1. **Four questions timings alone cannot answer**
   - Optimizer change vs environment noise (define query plan and plan fingerprint up front).
   - Cross-engine execution differences.
   - Per-operator bottlenecks inside slow queries.
   - Plan stability across upgrades and CI runs.
2. **Capturing plans without skewing timings**
   - Deferred post-measurement capture pass (and pre-mutation checkpoint in combined runs).
   - Default `--capture-plans` (static `EXPLAIN`, ~1-5 ms per query; +1.62% median TPC-H SF 1, +2.06% TPC-DS SF 1 on DuckDB) vs opt-in `--analyze-plans` (`EXPLAIN ANALYZE`, ~1x runtime outside the timed window; DML stays on static `EXPLAIN`; BigQuery harvests from completed job).
3. **Inspecting and comparing plans in the terminal**
   - `benchbox show-plan` (tree, summary, JSON, `--compact`, `--max-depth`).
   - `benchbox compare --include-plans --plan-threshold 0.9` (structure, operator types, properties) plus `--normalize-plan-literals` for cross-seed runs.
   - `benchbox plan-history --platform ... --check-flapping`.
4. **Reading plans in the Results Explorer and through MCP**
   - Explorer **View query plans** under **Execution plans** (join mix verification, DuckDB vs Polars comparison, multi-run selector).
   - MCP `get_query_plan` tool for AI-assisted regression triage.
5. **What fingerprints guarantee, and where platforms differ**
   - Logical structure vs physical scan methods/cost.
   - SQL vs DataFrame engine support (DataFusion/PySpark/LakeSail/Databricks trees, Polars raw text, Pandas/Dask/cuDF no planner).
   - Published Explorer coverage scope.
6. **Try it on your own workload**
   - Copy-paste 3-command local workflow and links to `query-plan-analysis.md` and `cli/query-plans.md`.
