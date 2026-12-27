---
title: "BenchBox in action: vector search on DuckDB and PostgreSQL (and what recall@k does to your numbers)"
series: benchbox-in-action
post_number: 2
status: OUTLINED
date: TBD
tags: [benchmarking, benchbox, mcp, vector-search, ann, recall, methodology]
slug: benchbox-in-action-vector-search-recall-latency
meta_description: "How to compare approximate vector search on DuckDB and PostgreSQL with pgvector: verify the index scan, score recall@10 on the same data, then read latency."
---

# Outline: Vector search on DuckDB and PostgreSQL (and what recall@k does to your numbers)

> **Scope.** The recall comparison covers DuckDB with VSS and PostgreSQL with pgvector. BenchBox verifies
> index use on both. Other engines may appear as exact search only.
>
> **Release.** The post needs the first BenchBox release after 0.6.0. In 0.6.0, Q5 is skipped on PostgreSQL,
> recall covers one probe and index setup time is not recorded.
>
> **Evidence gate.** This outline contains no result that is ready to publish. The post needs new runs on
> the released version that meet the "Evidence gate" below.

## Thesis

Vector search is the first BenchBox benchmark where correctness is a continuous metric, not a pass/fail gate.
An approximate-nearest-neighbor (ANN) latency means something only beside its recall@10 and proof that the
query really used the index. BenchBox measures Q5 only when the plan shows the HNSW index, scores it against
exact answers, and skips it otherwise. A skipped Q5 has no recall and no speedup.
The post explains how to read such numbers on two databases. It does not rank them.

## Why this fits the series

- Workflow arc matches post #1 (MCP discovery, CLI execution, MCP analysis, methodology insight)
- The methodology insight is the reading rule: approximate latency without recall and plan evidence says nothing
- No platform advocacy and no cross-engine winner
- Post 8 covers DuckDB alone and how recall changes with table size. This post covers what must match before
  results from two databases can sit side by side

---

## What each engine supports

Sources: BenchBox v0.6.0, BenchBox `develop` at `e4ae4710ed` (2026-12-23), release acceptance (UAT)
[run 51256066145](https://github.com/BenchBox-dev/BenchBox/actions/runs/51256066145) on commit `01f512e2ca`,
and the site's [Vector Search page](../../../docs/benchmarks/vector-search.md).

"Rendering" means that BenchBox has SQL for the dialect. A UAT pass means that data loaded, queries ran and
result checks passed. It does not show that the neighbors are correct. "Independent check" means that the
returned neighbors matched answers calculated outside the database.

DuckDB and PostgreSQL are in the recall comparison. ClickHouse, StarRocks and Doris may appear as exact
search only. Snowflake is not covered.

| Engine | Rendering (Q1-Q4, Q6) | Loading | Exact execution | Independent check of exact answers | Q5 / verified index |
| --- | --- | --- | --- | --- | --- |
| DuckDB | Reference SQL | UAT passed, SF 0.01, 0.1 and 1 | UAT passed, same scales | Yes, in the study below | HNSW through VSS. Released in 0.6.0 for one probe; 100-probe recall and setup time are unreleased |
| PostgreSQL + pgvector | Variant (`<=>`, `<->`) | UAT passed, SF 0.01 | UAT passed, same scale | Yes: 1,986 vectors, PostgreSQL 18.6, pgvector 0.8.7 | HNSW through pgvector. Unreleased; 0.6.0 skips Q5 here |
| ClickHouse Server | Variant (`cosineDistance`, `L2Distance`) | UAT passed, SF 0.01, 0.1 and 1 | UAT passed, same scales | One small check: 1,986 vectors, version 26.8.46.6 | None; Q5 is skipped |
| ClickHouse Local | Same as ClickHouse Server | UAT passed, SF 0.01, 0.1 and 1 | UAT passed, same scales | Not established | None; Q5 is skipped |
| StarRocks | Variant (`cosine_similarity`, `l2_distance`) | UAT passed, SF 0.01, 0.1 and 1 | UAT passed, same scales. Versions before 3.4 skip Q2 | Not established | None; Q5 is skipped |
| Doris | Variant (`cosine_distance`, `l2_distance`) | UAT passed, SF 0.01 | UAT passed, same scale | Not established | None; Q5 is skipped |
| Snowflake | Variant (`VECTOR_COSINE_SIMILARITY`, `VECTOR_L2_DISTANCE`) | Refused in 0.6.0 and on `develop`: Snowflake cannot `COPY INTO` a `VECTOR` column, and the adapter needs a staged load | Refused | Not run | None |

The UAT run tested unreleased code, so repeat any engine used in the post on the released version. The run also
passed on Presto, SingleStore, Spark, Trino and Velox at one or more scales. Do not add those engines to the
post without a reason to.

For an engine marked "Not established", do not say that its neighbors are correct until an independent
check is recorded. For ClickHouse Server, state the size and version that were checked.

### Earlier study of the two indexed engines

[BenchBox #5166](https://github.com/BenchBox-dev/BenchBox/pull/5166) ran DuckDB 2.0.1 and PostgreSQL 18.6 with
pgvector 0.8.7 on the same 1,986 vectors at 64 dimensions, with the index scan verified for each probe. Mean
recall over 100 probes was 0.976 on DuckDB and 0.952 on PostgreSQL.

Use this to plan the runs, not as a result to publish. The table is very small, the difference is not evidence
that one engine is more accurate, and the study scripts have since been removed
([#5244](https://github.com/BenchBox-dev/BenchBox/pull/5244)). Post 8 shows that recall falls sharply as this
synthetic data grows, so 1,986 vectors say little about larger tables.

---

## Section 1: The question (~200 words)

**Key points:**
- TPC-H, TPC-DS, ClickBench: correctness is binary. Vector search with an index is different: ANN accepts a
  controlled loss of correctness for lower latency, measured by recall@k, the fraction of the true top-k found.
- Define HNSW, recall@10 and "exact search" before using them.
- BenchBox renders vector SQL in several dialects, so the SQL is not identical across engines. Q5 exists only as
  a DuckDB HNSW query and a pgvector HNSW query.
- The question: what must sit beside a vector-search latency before two databases can be compared?

**Hook sentence (blockquote):**
> "The result carries an extra object, `vector_search`, with a recall@10. That object is the difference between a measurement and a rumor."

**TL;DR (frontmatter draft, 280 chars target):**
> An approximate vector-search latency means little without recall@10 and proof that the index was used. BenchBox checks both on DuckDB and on PostgreSQL with pgvector. Here is how to read the two results side by side without ranking them.

---

## Section 2: MCP exploration (~300 words)

**Narrative:** Use the MCP discovery tools to find the benchmark and read Q5, then dry-run it on both databases.

**Key points to hit (each verified against the actual MCP output at research time):**
- `list_available` and `get_benchmark_info(benchmark="vector_search")`: capture the real output; do not assume
  the platform list or a per-platform index step.
- `get_query_details` for Q5 with DuckDB, PostgreSQL and one exact-only engine: record the SQL or the skip.
  Do not describe Q5 as identical to Q1, or the two Q5 queries as identical to each other.
- `run_benchmark` with `dry_run=True`: show only what the output states. A dry run does not build the index,
  verify the plan or measure recall.

**What to show:** Captured tool output, not a reconstruction.

---

## Section 3: CLI execution (~300 words)

**Narrative:** Show the commands that were actually run.

**Commands:** fix these when the runs are made. Use the site's DuckDB form as the base:

```bash
benchbox run --platform duckdb --benchmark vector_search --scale 0.1
```

- DuckDB needs the VSS extension installed for the version and user that run BenchBox.
- PostgreSQL needs `CREATE EXTENSION vector` in the target database first. BenchBox does not enable it.
- Use the same scale, width, seed and iteration count on both, with at least 20 iterations so that p95 is reported.

**What was held constant vs varied (from the real run):** BenchBox, engine and extension versions, vector
count and width, data hash, probe count, k, iteration count, cache state, hardware and timing boundary.

**Key output to highlight:** one row per database that produced a Q5 measurement. If Q5 was skipped, write
"skipped (reason)" in every metric column.

| Platform | Q5 status | Q1 latency (ms) | Q5 latency (ms) | Mean recall@10 | Lowest recall@10 | Setup (s) | Index evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| DuckDB | [measured or skipped, with reason] | [result] | [result] | [result] | [result] | [result] | [plan operator] |
| PostgreSQL + pgvector | [measured or skipped, with reason] | [result] | [result] | [result] | [result] | [result] | [plan operator and index] |

**Optional exact-search table:** ClickHouse Server, StarRocks or Doris, with Q1-Q4 and Q6 only and no recall or
Q5 column. State which engines had their answers checked independently.

---

## Section 4: MCP analysis (~600 words)

**Narrative:** Use BenchBox's analysis tools on real result files, and say plainly where they do not help.

### What a latency comparison can and cannot say

- `analyze_results` compares by `geometric_mean` by default and has no recall-aware option in v0.6.0. Check the
  released version; do not describe a recall-ranked view it does not produce.
- A measured Q5 and an exact query are different operations. Compare Q5 latency only within the same index
  backend, as the site docs say.
- No direction is assumed in advance: whether Q5 was faster than Q1, and what its recall was, comes from the run.

### Q1 vs Q5 within each database

- Speedup = Q1 latency / Q5 latency from the same run, always shown beside recall@10.
- Setup cost = `table_copy_ms` + `index_build_ms`. Give break-even only if recall meets the stated target.
- Skipped Q5: no recall and no speedup. Never write 0 or 1.0.

### Recall side by side

- Recall can be shown for both databases because the data, probes, k and exact answers match. Say that each
  index ran at its own default settings, so the numbers describe those settings and not the limits of either engine.
- Show the lowest probe beside the mean.
- Do not turn the two (latency, recall) pairs into a ranking. The databases also differ in transport and process model.

### Chart recommendation

- Run `suggest_charts` on the real result files and report what it recommends. v0.6.0 has no recall-versus-latency
  scatter; check the released version.
- If the author draws one from the result JSON, say so. Two points are not a frontier.

### What aggregate means hide

- A mean over Q1-Q6 mixes exact queries with the ANN query. Say why it cannot be read without the per-query
  status, and do not claim that it rewards one engine.

---

## Section 5: Methodology insight (~500 words)

**The core argument:** ANN latencies are comparable only at matched recall, on the same data and probes, with
index use verified.

**Sub-points:**

1. **The comparison unit is an operating point:** a (latency, recall) pair at fixed index settings. State the
   settings BenchBox actually uses (HNSW, cosine, engine defaults unless configured via `platform_optimizations.hnsw_settings` from core PR #5317, documented in `docs/benchmarks/vector-search-tuning.md`). Do not invent unsupported options such as `nprobe`.
2. **How BenchBox scores Q5:** it builds an HNSW index on a temporary copy of the vectors, checks the plan, times
   one probe, then scores all 100 probes against exact answers from the original table. If any probe cannot be
   scored through the index, Q5 fails. Q4 is not the reference. (0.6.0 scored probe 1 only.)
3. **Skips are results:** if the extension is missing or the plan does not use the index, there are no ANN metrics.
4. **Passing is not the same as correct:** a run can pass its result checks without anyone having checked the
   neighbors independently. Say which engines have had that check.
5. **Exact search is a valid choice.** BenchBox presents the data; it does not recommend a recall target.

**Closing thought:** the same rule applies to any benchmark with a quality metric beside a speed metric.

---

## Section 6: Test environment (~200 words)

**Template to fill from recorded runs only:**

```
Hardware: [machine spec, the same for both databases]
BenchBox: [released version]; datagen: [version and data hash]
Engines:
  - DuckDB [version] + VSS [version]
  - PostgreSQL [version] + pgvector [version]
  - [any exact-only engine, with version]
Benchmark: vector_search at [scale], [vector count] vectors, [width] dimensions, 100 recall probes
Methodology: [iterations, cache state, timing boundary, k, query order, from the run]
Raw results: [result bundle path or id]
Limitations: [from the run; at least synthetic data, default index settings, one machine]
```

No cost figures or cloud runs.

---

## Evidence gate

Before the post is drafted, record for DuckDB and PostgreSQL, on one released BenchBox version:

- the engine and extension versions
- the exact command and the result bundle
- matching row counts and data hash
- a plan showing the index scan, the same 100 probes and k, and mean and lowest recall@10
- setup time and the timing boundary

For each engine shown as exact search only, record its version, command, result bundle and Q1-Q4 and Q6
status. Say "result checks passed" unless its neighbors were checked independently.

Anything less is reported as "not established" or "skipped".

## Word count targets by section

| Section | Target |
|---------|--------|
| 1. The question | 200 words |
| 2. MCP exploration | 300 words |
| 3. CLI execution | 300 words |
| 4. MCP analysis | 600 words |
| 5. Methodology insight | 500 words |
| 6. Test environment | 200 words |
| **Total** | **~2,100 words** |

Within series target of 2,000-2,500 words.

---

## Open questions for the author

1. Should the post include an exact-search table at all, or stay with the two indexed databases?
2. Publication date and hold: unchanged here; the author decides.

## Research checklist (for RESEARCH status)

- [ ] Wait for the first BenchBox release after 0.6.0 and confirm it contains 100-probe recall and pgvector Q5
- [ ] Run both databases on the same machine at two or more sizes, and record everything the evidence gate asks for
- [ ] Capture real `list_available`, `get_benchmark_info`, `get_query_details` and `dry_run` MCP output
- [ ] Run `analyze_results` and `suggest_charts` on real result files and report what they return
- [ ] Decide on the chart (author-built from result JSON, or none)
- [ ] Record skips and refusals with reasons, and recheck Snowflake's status in the released version
- [ ] Fill the test environment from recorded values only

## References to check at research stage

- [Vector Search benchmark page](../../../docs/benchmarks/vector-search.md)
- [BenchBox #5225](https://github.com/BenchBox-dev/BenchBox/pull/5225) (100-probe recall and setup time),
  [#5228](https://github.com/BenchBox-dev/BenchBox/pull/5228) (platform support) and
  [#5166](https://github.com/BenchBox-dev/BenchBox/pull/5166) (pgvector Q5 and independent checks)
- DuckDB VSS extension documentation (HNSW index, `HNSW_INDEX_SCAN`)
- pgvector documentation, and vector documentation for any exact-only engine, for the versions actually used
