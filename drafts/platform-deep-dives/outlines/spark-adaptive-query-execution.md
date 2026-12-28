# Outline: Spark Adaptive Query Execution and the Stage-Boundary Advantage

**Post type:** Platform deep-dive / architecture (`platform-deep-dives`).
**Target length:** 1,400-1,650 words (5 sections).
**Title (52 chars):** `Spark AQE: Re-Optimizing Queries at Stage Boundaries`
**Tags:** `[spark, adaptive-query-execution, query-optimization, data-skew, tpch-skew, benchmarking, architecture, execution-models]`
**Evidence source:** `../research/spark-aqe-verification-2026-07-04.md` (primary sources re-verified 2026-09-06).

**Editorial thesis:** Where a query engine can adapt to misestimated row counts and data skew depends on its execution model. Spark's blocking shuffle materializes stage outputs, giving Adaptive Query Execution (AQE) runtime size estimates and a safe re-planning pause point. Pipelined engines adapt inside operators (SQL Server / Oracle), Trino gains stage-level adaptation when fault-tolerant execution adds spooled exchanges, and single-node engines absorb skew across threads via morsels (DuckDB).

**Drafting gate:** Run local PySpark TPC-H Skew (`none`, `moderate`, `heavy`, `extreme`) with `--platform-option adaptive_enabled=true` vs `--platform-option adaptive_enabled=false` (`docs/platforms/spark.md:44-52`) first if including measured BenchBox numbers; otherwise write strictly as a primary-docs execution-model essay with a 2-sentence CLI pointer (never publish an unrun future-tense benchmark plan).

**Proposed article sections:**

## 1. See why query optimizers guess wrong before a row moves (~200 words)
Open with cost-based optimizers locking join strategies and partition counts from estimated row counts before reading a row. Introduce Spark AQE (GA in Spark 3.0, default on since 3.2.0) and state whether this post reports measured local runs or primary-doc architecture comparisons.

## 2. Trace Spark AQE's three runtime plan adjustments (~380 words)
Show the execute -> materialize -> re-plan -> execute loop (Mermaid diagram of stage boundaries) and cover AQE's three adjustments accurately:
1. **Dynamic partition coalescing:** merging tiny post-shuffle partitions from `spark.sql.shuffle.partitions` (default 200). Explain `spark.sql.adaptive.coalescePartitions.parallelismFirst=true` (default), which prioritizes cluster parallelism and normally ignores the 64 MB `advisoryPartitionSizeInBytes` target unless set to `false`.
2. **Sort-merge to broadcast join switching:** swapping to broadcast hash join when runtime stage size estimates fall below the broadcast threshold, using a local shuffle reader to avoid rewriting shuffle files.
3. **Skew join splitting:** splitting partitions exceeding 5x the median and 256 MB into subpartitions while replicating the matching build side.

## 3. Use blocking shuffle boundaries to re-plan safely (~240 words)
Explain why Spark's blocking shuffle creates a cheap re-planning point: completed stages are frozen, shuffle map outputs provide runtime size estimates, and downstream stages have not started. Note the materialization cost blocking shuffles pay compared to fully pipelined execution.

## 4. Compare how three other execution models adapt (~460 words)
Contrast Spark against three archetypes plus one compact table (`Engine | Execution model | Adaptation boundary | Trigger`):
- **Pipelined operator-level adaptation (SQL Server or Oracle):** <!-- content-ok: restricted_vendor --> buffers early rows inside an operator before switching between nested-loop and hash join.
- **Spooled-stage adaptation (Trino fault-tolerant execution):** Trino's default streaming executor pipelines stages; enabling fault-tolerant execution adds spooled exchanges, and adaptive join reordering/partitioning appear at that boundary.
- **Single-node shared-memory execution (DuckDB):** push-based vectorized pipelines with morsel-driven parallelism absorb skew dynamically across threads without a distributed shuffle.

## 5. Toggle AQE in BenchBox and match tests to your engine (~200 words)
Give the concise BenchBox CLI toggle (`--platform-option adaptive_enabled=true` vs `--platform-option adaptive_enabled=false` on `--platform spark --benchmark tpch_skew --benchmark-option skew_preset=heavy`), note that post-run `EXPLAIN EXTENDED` captures pre-adaptive static plans rather than Spark's runtime plan, and close on designing experiments that exercise the engine's actual adaptation boundary.

## Verify primary references before drafting
- Apache Spark SQL Performance Tuning docs (`parallelismFirst`, `advisoryPartitionSizeInBytes`, Spark 3.2/3.5/4.0).
- Databricks (2020-05-29), "Adaptive Query Execution: Speeding Up Spark SQL at Runtime" (only if citing Spark 3.0 numbers with explicit no-stats caveat).
- Trino documentation (Adaptive plan optimizations and Fault-tolerant execution).
- Microsoft Learn (batch mode adaptive joins) or Oracle SQL Tuning Guide (Adaptive Query Optimization).
- DuckDB morsel-driven parallelism documentation.
