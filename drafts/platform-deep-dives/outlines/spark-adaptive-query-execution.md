# Outline: Spark Adaptive Query Execution and the Stage-Boundary Advantage

**Post type:** Platform deep-dive / architecture (execution models, not platform verdicts).
**Target length:** 1,500-1,700 words (5 sections).
**Editorial thesis:** Every query engine confronts misestimated row counts and data skew; where an engine can adapt depends on its execution model. Spark's blocking shuffle materializes stage outputs, giving Adaptive Query Execution (AQE) exact statistics and a safe re-planning pause point. Pipelined engines adapt inside operators (SQL Server / Oracle), engines that add a spooling shuffle gain stage-level adaptation exactly when they add it (Trino under fault-tolerant execution), and single-node engines absorb skew dynamically across threads without a shuffle boundary (DuckDB).

**Evidence source:** `../research/spark-aqe-verification-2026-07-04.md` (primary sources re-verified 2026-09-06).

**Drafting gate (resolve before writing):** Choose one path before drafting; never publish an unrun future-tense measurement plan:
- **Path A (Measured):** Run local PySpark TPC-H Skew (`none`, `moderate`, `heavy`, `extreme`) with `--adaptive-enabled` vs `--no-adaptive-enabled` first and replace the 2020 Databricks Spark 3.0 numbers with fresh Spark 3.5/4.0 measurements.
- **Path B (Pure architecture):** Omit any BenchBox benchmark plan and publish a tight ~1,500-word execution-model essay grounded in primary engine architecture docs and a short 2-sentence BenchBox CLI pointer (`--adaptive-enabled` / `--no-adaptive-enabled` + `tpch_skew`).

**Voice guardrails:** Plain English, neutral on platforms, no em-dashes, en-dashes, or `--` dash substitutes, no redundant denials (`X is Y, not Z`), no clichés (`not a free lunch`), and no narration of rejected search results.

## Title and metadata

- **Title (52 chars):** `Spark AQE: Re-Optimizing Queries at Stage Boundaries`
- **TL;DR:** Optimizers guess intermediate row counts before execution, and errors compound across joins. Spark's blocking shuffles materialize exact stage sizes, letting AQE coalesce partitions, switch joins, and split skew mid-flight. Other engines adapt too, at whichever boundary their execution model exposes.
- **Tags:** `[spark, adaptive-query-execution, query-optimization, data-skew, tpch-skew, benchmarking, architecture, execution-models]`
- **Terms to gloss on first use:** cardinality estimation (guessing how many rows each step will produce), `advisoryPartitionSizeInBytes` (Spark's 64 MB target post-shuffle partition size), local shuffle reader (reading shuffle blocks locally instead of resending them over the network), spooling shuffle (writing intermediate stage outputs to disk or object storage between stages), morsels (small fixed-size row batches handed dynamically to idle threads).

## 1. See why query optimizers guess wrong before a row moves (~220 words)

- Open with cost-based optimizers locking join strategies and partition counts from estimated row counts before reading a row.
- Introduce Spark AQE (GA in Spark 3.0, default on since 3.2.0) as one architectural answer among several, and state the post's scope cleanly (measured under Path A, or execution-model comparison under Path B).

## 2. Trace Spark AQE's three runtime plan adjustments (~380 words)

- Show the execute -> materialize -> re-plan -> execute loop (include a simple Mermaid diagram of stage boundaries).
- Cover AQE's three concrete adjustments:
  1. **Dynamic partition coalescing:** merging tiny post-shuffle partitions from fixed `spark.sql.shuffle.partitions` (default 200) toward `advisoryPartitionSizeInBytes` (64 MB).
  2. **Sort-merge to broadcast join switching:** swapping to a broadcast hash join when a filtered side shrinks below the broadcast threshold, using a local shuffle reader to avoid rewriting shuffle files.
  3. **Skew join splitting:** splitting partitions exceeding 5x the median and 256 MB into subpartitions while replicating the matching build side.
- If on Path A, present measured BenchBox TPC-H Skew timings here; if on Path B, briefly cite Databricks' May 2020 Spark 3.0 TPC-DS 1 TB numbers with explicit attribution and the no-statistics caveat.

## 3. Use blocking shuffle boundaries to re-plan safely (~260 words)

- Explain why Spark's blocking shuffle makes re-planning cheap and safe: completed stages are frozen, map-output sizes are exact, and downstream stages have not started.
- State the general principle: runtime adaptation needs accurate statistics plus a cheap point to change course.
- Balance the trade-off neutrally: blocking shuffles pay disk and network materialization overhead that fully pipelined engines avoid.

## 4. Compare how three other execution models adapt (~480 words)

Contrast Spark against **three sharp archetypes** (not a seven-engine blur), followed by one compact synthesis table (`Engine | Execution model | Adaptation boundary | Trigger`, with no winner column):

- **Pipelined operator-level adaptation (SQL Server or Oracle):** <!-- content-ok: restricted_vendor --> buffers early rows inside an operator before switching between nested-loop and hash join (no full stop-and-replan boundary exists).
- **Spooled-stage adaptation (Trino fault-tolerant execution):** Trino's default streaming executor pipelines stages concurrently; enabling fault-tolerant execution adds spooled exchanges via an exchange manager, and adaptive join reordering and partitioning appear at that exact boundary. (Strongest proof point for the thesis.)
- **Single-node shared-memory execution (DuckDB):** push-based vectorized pipelines with morsel-driven parallelism have no distributed shuffle; skew appears as thread imbalance and is absorbed dynamically at morsel granularity.

## 5. Toggle AQE in BenchBox and match tests to your engine (~220 words)

- Provide a crisp 2-sentence user-facing CLI note: BenchBox's Spark adapter exposes `--adaptive-enabled` / `--no-adaptive-enabled` alongside `tpch_skew` (`--benchmark-option skew_preset=heavy`). (Omit internal `argparse` / PR #956 / PR #4815 archaeology.)
- If on Path A, include one concise sentence noting that BenchBox's post-run `EXPLAIN EXTENDED` captures pre-adaptive static plans rather than Spark's executed runtime plan, plus test hardware, Spark version, and negative-control uniform data results.
- Close with the practical benchmark takeaway: design experiments (skewed data, disabled stats, explicit on/off toggles) that actually exercise the boundary where your engine adapts.

## References to verify before drafting

- Apache Spark Performance Tuning docs (3.2.0, 3.5.1, 4.0) and Spark 3.0 release notes.
- Databricks, "Adaptive Query Execution: Speeding Up Spark SQL at Runtime" (2020-05-29).
- Trino documentation (Adaptive plan optimizations and Fault-tolerant execution).
- Microsoft Learn (Intelligent Query Processing / batch mode adaptive joins) or Oracle SQL Tuning Guide (Adaptive Query Optimization).
- DuckDB execution-model documentation.

## TODOs before drafting

- [x] Verify all primary sources and Spark 4.0 defaults (completed 2026-09-06).
- [x] Resolve AQE on/off CLI toggle support in BenchBox Spark adapter (PR #956 / PR #4815).
- [ ] Decide Path A (run local PySpark TPC-H Skew AQE on/off) vs Path B (pure architecture essay) and draft the 3-archetype synthesis table.
