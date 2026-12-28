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

**Scope:** DuckDB with the VSS extension and PostgreSQL with pgvector only.
**Series placement:** Renumber after Post 8 (`08-duckdb-vector-recall-latency.md`) when drafting. Post 8 covers single-engine HNSW scale behavior on DuckDB; this post focuses on paired cross-engine recall-latency tuning.
**Release and evidence gate:** Requires BenchBox 0.6.1 or later (100-probe recall, PostgreSQL pgvector `Q5` verification, index setup timing, and `platform_optimizations.hnsw_settings`). Do not draft until fresh paired runs on the released wheel satisfy the checklist below.

## State the cross-engine comparability boundary

Matching recall makes the latency trade-off easier to interpret. It does not remove differences in index implementation, parallelism, or server configuration (DuckDB runs in-process, while PostgreSQL runs as a client-server database over a socket). Comparing default settings alone measures each engine's default accuracy-speed tradeoff rather than comparable operating points.

## Differentiate from Post 8

- **Target reader:** Engineers choosing between embedded vector search (DuckDB VSS) and client-server Postgres vector search (pgvector), or reproducing cross-engine ANN benchmarks.
- **Avoid duplicating Post 8:** Link [Post 8](../drafts/08-duckdb-vector-recall-latency.md) for basic definitions of exact kNN, HNSW, `recall@10`, `Q5` skip semantics, and index break-even math. Keep glossary glosses here to one sentence each.
- **Keep the arc CLI-driven:** Focus on reproducible CLI commands, tuning files, and result JSON fields rather than an MCP tour.

## Plan the post sections (~1,400 words)

### 1. Define what must match before comparing ANN latency

- Open with the measured finding from the real paired run once recorded. Do not pre-write example results before running the experiment.
- Define the matching tolerance before running (for example, `<= 0.02` difference in mean `recall@10` at a target recall tier such as `0.90`).
- Note that BenchBox renders vector SQL per dialect (`<=>`/`<->` on pgvector vs DuckDB array functions), so SQL syntax differs while vectors, 100 probe vectors, and `k = 10` match.

### 2. Run DuckDB VSS and pgvector on identical data and probes

State prerequisites plainly: install DuckDB's `vss` extension for the active version and run `CREATE EXTENSION vector` in the target PostgreSQL database. Use fresh separate database/output directories for default and tuned runs so prior indexes do not leak across runs, and hold scale, width, seed, data hash, 100 probes, `k = 10`, and 20 iterations constant:

```bash
BENCHBOX_OUTPUT_DIR=/tmp/vs-duckdb-default \
  benchbox run --platform duckdb --benchmark vector_search --mode sql \
  --phases generate,load,power --scale 0.1 --benchmark-option dimensions=128 \
  --iterations 20 --seed 42 --non-interactive

BENCHBOX_OUTPUT_DIR=/tmp/vs-pg-default \
  benchbox run --platform postgresql --benchmark vector_search --mode sql \
  --phases generate,load,power --scale 0.1 --benchmark-option dimensions=128 \
  --iterations 20 --seed 42 --non-interactive
```

Repeat both commands into separate `*-tuned` output directories with `--tuning hnsw.yaml` (`platform_optimizations.hnsw_settings`, documented in `docs/benchmarks/vector-search-tuning.md`), adjusting `ef_search` (and `m`/`ef_construction` if needed) until both engines land within the pre-chosen recall tolerance.

Present one compact results table:

| Platform | Configuration | Q1 (ms) | Q5 (ms) | Mean recall@10 | Setup (s) |
| --- | --- | ---: | ---: | ---: | ---: |
| DuckDB + VSS | Default | [measured] | [measured] | [measured] | [measured] |
| PostgreSQL + pgvector | Default | [measured] | [measured] | [measured] | [measured] |
| DuckDB + VSS | Matched | [measured] | [measured] | [measured] | [measured] |
| PostgreSQL + pgvector | Matched | [measured] | [measured] | [measured] | [measured] |

Report plan proof (`HNSW_INDEX_SCAN` vs `Index Scan` on `hnsw`), `min_recall_at_10`, and exact `hnsw.yaml` parameters in a compact disclosure immediately below the table rather than cramming them into extra columns.

### 3. Interpret plan proof, recall, and latency together

- Verify the index operator before reading latency; if `Q5` is skipped, report `"skipped (reason)"` rather than zero.
- Compare exact (`Q1`) and indexed (`Q5`) speed within each engine alongside mean and worst-probe recall and setup cost (`table_copy_ms + index_build_ms`).
- Contrast default settings against matched-recall operating points while stating the in-process vs local-socket difference plainly.
- Keep `Q5` separate from exact queries (`Q1`-`Q4`, `Q6`) so aggregate means do not blur approximate and exact scans.
- Plot a recall-vs-latency scatter chart only if the sweep produces at least three operating points per engine.

### 4. Record versions, data hash, and HNSW settings

Fill strictly from the recorded 0.6.1+ result bundles:

```text
Hardware: [machine spec, shared by both databases]
BenchBox: [0.6.1+ release]; data generator: [version and data hash]
Engines: DuckDB [version] + VSS [version]; PostgreSQL [version] + pgvector [version]
Workload: vector_search at [scale], [vector count] vectors, 128 dims, 100 probes, k=10, 20 iterations, seed 42
HNSW configs: [default values and matched-recall hnsw.yaml parameters]
Raw results: [result bundle paths or IDs]
Limitations: synthetic vectors, single machine, local socket vs in-process execution
```

## Complete the pre-draft evidence gate

- [ ] Confirm released BenchBox 0.6.1+ ships 100-probe recall, PostgreSQL pgvector `Q5` verification, setup timing, and `platform_optimizations.hnsw_settings`; strip all pre-release SHAs and unsupported flags (such as `nprobe`).
- [ ] Run paired default and `--tuning hnsw.yaml` sweeps on the same machine in separate output directories, keeping mean `recall@10` within the pre-chosen tolerance (`<= 0.02`), and capture result bundles, plan proof, and setup costs.
- [ ] Decide whether the sweep yields at least three points per engine for a recall-vs-latency scatter chart.
- [ ] Keep total drafted length around 1,400-1,600 words, renumber `post_number` after Post 8, and set the publication date when moving to `DRAFT`.

## References

- [Vector Search benchmark documentation](../../../docs/benchmarks/vector-search.md)
- [Vector Search tuning documentation](../../../docs/benchmarks/vector-search-tuning.md)
- [Post 8: DuckDB vector recall and latency](../drafts/08-duckdb-vector-recall-latency.md)
- DuckDB VSS extension documentation (`HNSW_INDEX_SCAN`)
- pgvector documentation (`hnsw`, `ef_search`)
