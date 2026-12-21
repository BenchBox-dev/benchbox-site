---
title: "BenchBox in action: vector search across six engines (and what recall@k does to your numbers)"
series: benchbox-in-action
post_number: 2
status: OUTLINED
date: TBD
tags: [benchmarking, benchbox, mcp, vector-search, ann, recall, methodology]
slug: benchbox-in-action-vector-search-recall-latency
meta_description: "What BenchBox's vector search benchmark can and cannot compare across DuckDB, pgvector, Snowflake, ClickHouse, StarRocks and Doris, and why an approximate-search latency needs recall@10 and a verified index scan beside it."
---

# Outline: Vector search across six engines (and what recall@k does to your numbers)

> **Evidence gate.** This outline contains no measured result and no claim that six engines are verified.
> Release v0.6.0 documents verified approximate search (Q5) on DuckDB only. Before any sentence says an engine
> was loaded, ran exactly, or was compared, core item `vector-search-verified-engine-comparisons` must supply
> per-engine proof (see "Evidence gate" below). Adding engines to the list does not certify the rest.

## Thesis

Vector search is the first BenchBox benchmark where correctness is a continuous metric, not a pass/fail gate.
An approximate-nearest-neighbour (ANN) latency means something only beside its recall@10 and proof that the
query really used the index. In v0.6.0 BenchBox measures Q5 only when DuckDB's plan shows an `HNSW_INDEX_SCAN`,
scores it against an exact Q1 reference, and skips it otherwise; a skipped Q5 has no recall and no speedup.
The post argues how to read such numbers and where each engine's support ends. It does not rank engines.

## Why this fits the series

- Workflow arc matches post #1 (MCP discovery, CLI execution, MCP analysis, methodology insight)
- The methodology insight is the reading rule: approximate latency without recall and plan evidence says nothing
- No platform advocacy and no cross-engine winner: the finding is about how to read the numbers
- Open question for the author: whether a six-engine post is still the right frame (see "Open questions")

---

## What v0.6.0 supports, per engine

Source: BenchBox v0.6.0 (`benchbox/sql_compat/rules/benchmark_gate/vector_search_gate.py`,
`query_source/vector_search_variants.py`, `core/vector_search/{ann,benchmark,queries}.py`) and the site's
[Vector Search page](../../../docs/benchmarks/vector-search.md). "Rendering" means BenchBox has dialect SQL;
it does not mean the engine can load the data or run the query.

| Engine | Rendering (Q1-Q4, Q6) | Loading | Exact execution | Q5 / verified index |
| --- | --- | --- | --- | --- |
| DuckDB | Reference SQL (`array_cosine_similarity`, `array_distance`) | Documented end to end | Documented, Q1-Q6 | HNSW via VSS; measured only if the plan shows `HNSW_INDEX_SCAN`, else skipped |
| PostgreSQL + pgvector | Variant (`<=>`, `<->`) | Not established by the site docs | Not established | Verified-index Q5: core develop (#5166), not in v0.6.0; unreleased until the next release. v0.6.0 skips Q5 off DuckDB |
| Snowflake | Variant (`VECTOR_COSINE_SIMILARITY`, `VECTOR_L2_DISTANCE`) | Refused: no `COPY INTO` a `VECTOR` column | Blocked by the benchmark gate | None |
| ClickHouse | Variant (`cosineDistance`, `L2Distance`) | Not established | Not established | Q5 skipped; no verified index support |
| StarRocks | Variant (`cosine_similarity`, `l2_distance`) | Not established | Not established; Q2 skipped before 3.4 | Q5 skipped; no verified index support |
| Doris | Variant (`cosine_distance`, `l2_distance`) | Not established | Not established | Q5 skipped; no verified index support |

"Not established" means neither the v0.6.0 source nor the site docs show it working; it is not a claim that it fails.
Each cell must be replaced by recorded evidence (version, command, output) before the post states it.

---

## Section 1: The question (~200 words)

**Key points:**
- TPC-H, TPC-DS, ClickBench: correctness is binary. Vector search with an index is different: ANN accepts a
  controlled loss of correctness for lower latency, measured by recall@k, the fraction of the true top-k found.
- Define HNSW, recall@10 and "exact search" before using them.
- BenchBox renders vector SQL in several dialects, but the SQL is not identical across engines: Q1-Q4 and Q6 have
  per-dialect variants, and Q5 exists only as the DuckDB HNSW query.
- The question: what does a vector-search latency tell you, and what must sit beside it?

**Hook sentence (blockquote, keep only if the evidence gate passes):**
> "The result carries an extra object, `vector_search`, with a recall@10 and a probe id. That object is the difference between a measurement and a rumour."

**TL;DR (frontmatter draft, 280 chars target, no engine count until the gate passes):**
> An approximate vector-search latency means little without recall@10 and proof the index was used. BenchBox v0.6.0 measures Q5 only when DuckDB's plan shows an HNSW index scan, and otherwise skips it with no recall and no speedup.

---

## Section 2: MCP exploration (~300 words)

**Narrative:** Use the MCP discovery tools to find the benchmark and read Q5, then dry-run only where the platform is supported.

**Key points to hit (each verified against the actual MCP output at research time):**
- `list_available` and `get_benchmark_info(benchmark="vector_search")`: capture the real output; do not assume
  the platform list or a per-platform index step.
- `get_query_details` for Q5 with `platform="duckdb"` and with another platform: record whether it returns the DuckDB
  HNSW query or a skip. Do not describe Q5 as identical to Q1: v0.6.0 describes Q5 as DuckDB HNSW cosine top-10
  requiring VSS and a verified index scan.
- `run_benchmark` with `dry_run=True`: show only what the output states. It is not known that a dry run reports index creation.

**What to show:** Captured tool output, not a reconstruction.

**Transition (only if the captured output supports it):** where Q5 is available and where it is skipped.

---

## Section 3: CLI execution (~300 words)

**Narrative:** Show the commands that were actually run, for the engines that actually ran.

**Commands:** none are fixed until verified. Use the site's runnable DuckDB form as the base:

```bash
benchbox run --platform duckdb --benchmark vector_search --scale 0.1
```

Run it from a BenchBox 0.6.0 install with VSS installed on the author's machine. Other engines get a command
only after the evidence gate shows that engine loads and runs; a refused or skipped run is reported as such.
Do not use `--benchmark vector-search`, a cloud platform name or an extension install that has not been run.

**What was held constant vs varied (to be filled from the real run):** BenchBox and engine versions, vector
count and width (state the actual count from the result; do not assume 100k, 128 dimensions or a probe count),
datagen hash, probe set, k, iteration count, cache state, timing boundary.

**Key output to highlight:** a Q5 table filled from results, with one row per engine that produced a Q5 measurement.
An engine whose Q5 was skipped or unsupported gets "skipped (reason)" in every metric column.

| Platform | Q5 status | Q5 latency (ms) | recall@10 | Index evidence |
| --- | --- | --- | --- | --- |
| [engine] | [measured or skipped, with reason] | [from result, else n/a] | [from result, else n/a] | [plan operator and probe id, else n/a] |

**Transition:** state only what the table shows.

---

## Section 4: MCP analysis (~600 words)

**Narrative:** Use BenchBox's analysis tools on real result files, and say plainly where they do not help.

### What a latency comparison can and cannot say

- `analyze_results` compares by `geometric_mean` by default and has no recall-aware option in v0.6.0; do not
  describe a recall-ranked view it does not produce.
- A latency from a measured Q5 and a latency from an exact query are different operations. Compare Q5 only within
  the same index backend (site docs); no ranking across engines or cohorts.
- No direction is assumed in advance: whether an indexed Q5 was faster or slower than Q1, or what its recall was,
  comes from the run, including the small-scale DuckDB case where the site docs show a Q5 recall below 1.0.

### Q1 vs Q5 (speedup table)

- Only for an engine with a measured Q5. Speedup = Q1 latency / Q5 latency from the same run, shown beside recall@10.
- Skipped or unsupported Q5: no recall and no speedup. Never write 0 or 1.0.
- PostgreSQL + pgvector Q5 with a verified HNSW index exists only on core develop (#5166), not in v0.6.0, and is unreleased until the next release. A post on a released version cannot claim it; for any pgvector claim the evidence gate still applies.
- Exact Q5 recall of 1.0 is not an assumption anywhere in this post.

### Chart recommendation

- Run `suggest_charts` on the real result files and report what it recommends. v0.6.0's visualization tool has no
  recall-versus-latency scatter, so a scatter is either produced by the author from the result JSON (say so) or dropped.
- If drawn: X axis Q5 latency, Y axis recall@10, one marker per measured engine and cohort, with the index backend
  and versions in the caption. With one measured engine it is a single point and is not a frontier.

### What aggregate means hide

- A mean over Q1-Q6 mixes exact queries with the ANN query (when it ran). Say why the mean cannot be read without
  the per-query status, not that one engine is rewarded.

---

## Section 5: Methodology insight (~500 words)

**The core argument:** ANN latencies are comparable only at matched recall, on the same data and probes, with the
index use verified. BenchBox v0.6.0 records recall@10 and the probe id for the DuckDB HNSW Q5.

**Sub-points:**

1. **The comparison unit is an operating point:** a (latency, recall) pair at fixed index parameters. State the
   parameters BenchBox actually uses (DuckDB HNSW, cosine metric); do not invent efSearch or nprobe knobs.
2. **How BenchBox scores Q5 on DuckDB:** it runs the exact Q1 search as the reference, builds an HNSW index on a
   temporary copy of the vectors, checks the plan for `HNSW_INDEX_SCAN`, and records recall@10 and latency
   percentiles for probe 1. Q4 is not the recall ground truth in v0.6.0; do not repeat the old claim.
3. **Skips are results:** if VSS is missing or the plan does not use the index, Q5 is skipped and the bundle has no ANN metrics.
4. **Independent truth:** any claim about another engine needs its own exact reference computed on matching data.
5. **Exact search is a valid choice.** BenchBox presents the data; it does not recommend a recall target.

**Closing thought:** the same rule applies to any benchmark with a quality metric beside a speed metric.

---

## Section 6: Test environment (~200 words)

**Template to fill from recorded runs only:**

```
Hardware: [machine spec for each engine, from the run]
BenchBox: [version]; datagen: [version and hash]
Engines (each with actual version, and extension version where relevant):
  - DuckDB [version] + VSS [version]
  - [any other engine that passed the evidence gate]
Benchmark: vector_search at [scale], [vector count] vectors, [width] dimensions, [probe count] probes
Methodology: [iterations, cache state, timing boundary, k, query order, from the run]
Raw results: [result bundle path or id]
Limitations: [from the run; at least synthetic data, one index configuration, small scale]
```

No cost figures, cloud runs or extension installs unless the author runs and records them.

---

## Evidence gate

No six-engine statement ships until core item `vector-search-verified-engine-comparisons` provides, for each engine
named in the post:

- the engine and extension versions and the BenchBox version
- the exact command and the result bundle or output
- load evidence (schema created, row count matches) on identical generated data
- exact execution evidence for Q1-Q4 and Q6, with an independent truth where a recall is claimed
- for any Q5 claim: a plan showing the index scan, a probe set and k comparable to the others, and recall@10 against the exact reference
- the timing boundary used

Anything less is reported as "not established" or "skipped", per engine. Two extra verified engines do not certify the rest.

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

1. Keep six engines, or reduce to the engines that pass the evidence gate (DuckDB alone overlaps post 8, which is out of scope here)?
2. Is a post whose subject is "Q5 is verified only on DuckDB in v0.6.0, with pgvector unreleased" the intended story?
3. Snowflake is refused at v0.6.0 (no `COPY INTO` a `VECTOR` column): drop it, or wait for a staged-load adapter?
4. Should any non-local engine run at all? No cloud run, extension install or cost figure is planned.
5. Publication date and hold: unchanged here; the author decides.

## Research checklist (for RESEARCH status)

- [ ] Wait for core `vector-search-verified-engine-comparisons`; list which engines it proves
- [ ] Record BenchBox, engine and extension versions per engine
- [ ] Per engine: record rendering, load, exact execution and Q5 status separately, with output
- [ ] DuckDB: run the verified Q5 and capture recall@10, probe id, operator and latency percentiles
- [ ] Capture real `list_available`, `get_benchmark_info`, `get_query_details` and `dry_run` MCP output
- [ ] Run `analyze_results` and `suggest_charts` on real result files and report what they return
- [ ] Decide on the chart (author-built from result JSON, or none)
- [ ] Record skips and refusals (Snowflake load, StarRocks before 3.4 Q2, Q5 off DuckDB) with reasons
- [ ] Fill the test environment from recorded values only

## References to check at research stage

- [Vector Search benchmark page](../../../docs/benchmarks/vector-search.md)
- BenchBox v0.6.0 source for the files named above
- DuckDB VSS extension documentation (HNSW index, `HNSW_INDEX_SCAN`)
- pgvector, ClickHouse, StarRocks, Doris and Snowflake vector documentation for the versions actually used
