---
title: "Compare vector search on DuckDB and PostgreSQL"
series: benchbox-in-action
post_number: 2
status: OUTLINED
requires_release: 0.6.1
date: TBD
tags: [benchmarking, benchbox, vector-search, ann, recall, duckdb, postgresql, methodology]
slug: benchbox-in-action-vector-search-recall-latency
meta_description: "Compare approximate vector search on DuckDB VSS and PostgreSQL pgvector on identical data, verified HNSW scans, and matched recall@10."
---

# Outline: Compare vector search on DuckDB and PostgreSQL

> **Scope:** DuckDB with the VSS extension and PostgreSQL with pgvector only. Exact-only engines are out of scope.
>
> **Series placement:** Renumber after Post 8 (`08-duckdb-vector-recall-latency.md`) when drafting. Post 8 covers single-engine HNSW fundamentals and scale behavior on DuckDB; this post focuses strictly on cross-engine comparability and matched-recall tuning.
>
> **Release and evidence gate:** Requires BenchBox 0.6.1 or later (100-probe recall, PostgreSQL pgvector Q5 verification, index setup timing, and `platform_optimizations.hnsw_settings`). Do not draft until paired runs on the released version satisfy the pre-draft checklist below.

## State the cross-engine comparability claim

Approximate nearest neighbor (ANN) latencies are comparable across two databases only when four conditions hold: identical vectors and probes, verified index scans on both engines, matched `recall@10` operating points, and explicit separation of execution model differences (DuckDB runs in-process, while PostgreSQL runs as a client-server database over a socket). Comparing default settings alone measures each engine's default accuracy-speed tradeoff rather than a fair speed comparison.

## Target the right reader and differentiate from Post 8

- **Target reader:** Engineers choosing between embedded vector search (DuckDB VSS) and client-server Postgres vector search (pgvector), or reproducing cross-engine ANN benchmarks.
- **Avoid duplicating Post 8:** Cross-link [Post 8](../drafts/08-duckdb-vector-recall-latency.md) for basic definitions of exact kNN, HNSW, recall@10, Q5 skip semantics, and index break-even math. Keep glossary glosses here to one plain sentence each.
- **Drop the MCP tour:** Do not force the post into a discovery-CLI-analysis MCP arc. Keep execution and analysis focused on reproducible CLI commands and result JSON fields.

## Plan the post sections (~1,500 words)

### 1. Define what must match before comparing ANN latency (~200 words)

- **Hook:** Open with the empirical finding from the real paired run once measured (for example: at default settings, the faster engine missed a larger share of true neighbors; tuning both to ~0.90 recall@10 changed the latency gap).
- **TL;DR target (under 280 chars):** Comparing DuckDB VSS and PostgreSQL pgvector requires identical vectors, verified HNSW scans, and matched recall@10. Here is how to run both in BenchBox and tune them to the same recall tier.
- Briefly gloss ANN, HNSW (Hierarchical Navigable Small World graph index), VSS (DuckDB's Vector Similarity Search extension), pgvector, and an operating point (a latency-recall pair at fixed index parameters).
- Note that BenchBox renders vector SQL per dialect (`<=>`/`<->` on pgvector vs DuckDB array functions), so the SQL text differs while the vectors, probe vectors, and `k = 10` match.

### 2. Run DuckDB VSS and pgvector on identical data and probes (~350 words)

- Show the exact reproducible CLI commands used for both default runs and matched-recall runs:

```bash
benchbox run --platform duckdb --benchmark vector_search --scale 0.1
benchbox run --platform postgresql --benchmark vector_search --scale 0.1
```

- Add the matched-recall tuning step using `--tuning hnsw.yaml` (`platform_optimizations.hnsw_settings`, documented in `docs/benchmarks/vector-search-tuning.md`) so both engines are also measured at a shared recall tier (target ~0.90 mean `recall@10`) by adjusting `ef_search` (and `M`/`ef_construction` if needed).
- State prerequisites plainly: DuckDB requires the `vss` extension installed for the active version; PostgreSQL requires `CREATE EXTENSION vector` in the target database beforehand.
- Hold scale, vector width, seed, data hash, probe count (100 probes), `k = 10`, and iteration count (at least 20 for p95) identical across both databases.
- Present one compact side-by-side table covering both default and matched-recall runs:

| Platform | Configuration | Q5 status | Q1 latency (ms) | Q5 latency (ms) | Mean recall@10 | Lowest recall@10 | Setup (s) | Verified plan operator |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DuckDB + VSS | Default | [measured] | [result] | [result] | [result] | [result] | [result] | `HNSW_INDEX_SCAN` |
| PostgreSQL + pgvector | Default | [measured] | [result] | [result] | [result] | [result] | [result] | `Index Scan` (`hnsw`) |
| DuckDB + VSS | Matched (~0.90) | [measured] | [result] | [result] | [result] | [result] | [result] | `HNSW_INDEX_SCAN` |
| PostgreSQL + pgvector | Matched (~0.90) | [measured] | [result] | [result] | [result] | [result] | [result] | `Index Scan` (`hnsw`) |

### 3. Read plan proof, recall, and latency side by side (~400 words)

- **Verify the index operator before reading latency:** Confirm both runs show an HNSW index scan in `EXPLAIN` output. If Q5 is skipped, report `"skipped (reason)"` instead of zero or `1.0x`.
- **Compare exact and indexed speed within each engine:** Report Q1/Q5 speedup alongside mean and lowest `recall@10`, plus setup cost (`table_copy_ms + index_build_ms`).
- **Compare across engines only at matched recall:** Contrast the default-settings table with the matched-recall rows to show why unaligned recall numbers mislead. Note the process-model difference clearly: DuckDB executes in-process while PostgreSQL serves queries over a local socket.
- **Separate Q5 from exact queries:** Show why an aggregate mean across Q1-Q6 mixes exact scans with approximate indexed lookups and obscures per-query behavior.
- **Optional chart:** If the matched-recall sweep produces at least three operating points per engine, plot a recall@10 vs Q5 latency scatter directly from the result JSON and state the source. Do not draw a curve through two points.

### 4. Apply four rules for cross-engine vector benchmarks (~350 words)

1. **Report operating points, not raw latencies:** Pair every latency with mean recall@10, worst-probe recall@10, and exact HNSW settings.
2. **Prove index execution on every probe:** BenchBox builds the index on a temporary copy, verifies the query plan, times Q5, and scores all 100 probes against exact answers from the base table.
3. **Keep skips visible:** Missing extensions or sequential-scan fallbacks produce no ANN metrics and must stay explicit.
4. **Match accuracy floors to the workload:** BenchBox reports recall beside latency so you can apply your application's accuracy floor, including keeping exact search when 100% recall is required.

### 5. Record versions, data hash, and HNSW settings (~200 words)

Fill strictly from the recorded 0.6.1 result bundles:

```text
Hardware: [machine spec, shared by both databases]
BenchBox: [0.6.1+ release]; data generator: [version and data hash]
Engines:
  - DuckDB [version] + VSS [version]
  - PostgreSQL [version] + pgvector [version]
Benchmark: vector_search at [scale], [vector count] vectors, [width] dimensions, 100 recall probes
HNSW configs: [default values and matched-recall hnsw.yaml parameters]
Methodology: [iterations, cache state, timing boundary, k=10]
Raw results: [result bundle paths or IDs]
Limitations: synthetic vectors, single machine, local socket vs in-process execution
```

## Enforce drafting guardrails

- Cite only recorded runs from a published BenchBox 0.6.1+ release; strip all pre-release SHAs and internal QA notes.
- Do not fabricate unsupported tuning flags (such as `nprobe`) or undocumented MCP recall views.
- Keep neutral, positive voice throughout: explain what the numbers measure instead of repeating "we are not ranking engines."
- Keep total drafted length between 1,400 and 1,600 words.

## Complete pre-draft benchmark runs

- [ ] Confirm BenchBox 0.6.1+ ships 100-probe recall, PostgreSQL pgvector Q5 verification, setup timing, and `platform_optimizations.hnsw_settings`.
- [ ] Run DuckDB + VSS and PostgreSQL + pgvector on the same machine at matching scale, width, seed, data hash, and >=20 iterations under default settings.
- [ ] Run a matched-recall sweep (`--tuning hnsw.yaml`) targeting ~0.90 mean recall@10 on both engines and capture result bundles, plan proof, and setup costs.
- [ ] Decide whether the sweep yields enough points (>=3 per engine) for a recall-vs-latency scatter chart.
- [ ] Renumber `post_number` after Post 8 and set the final publication date when moving to `DRAFT`.

## References

- [Vector Search benchmark documentation](../../../docs/benchmarks/vector-search.md)
- [Vector Search tuning documentation](../../../docs/benchmarks/vector-search-tuning.md)
- [Post 8: DuckDB vector recall and latency](../drafts/08-duckdb-vector-recall-latency.md)
- DuckDB VSS extension documentation (`HNSW_INDEX_SCAN`)
- pgvector documentation (`hnsw`, `ef_search`)
