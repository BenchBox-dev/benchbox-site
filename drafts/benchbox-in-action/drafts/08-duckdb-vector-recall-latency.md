---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: benchbox-in-action
post_number: 8
requires_release: 0.6.1
type: technical-challenge
tags: [benchbox, benchmarking, vector-search, hnsw, duckdb, methodology]
meta_description: "We measured DuckDB's approximate vector index from 10,000 to 1,000,000 vectors. It stayed faster than exact search while mean recall@10 fell from 0.60 to 0.05."
---

# Benchmarking vector search: recall, latency, and scale

> At one million vectors, the index answered about 23 times faster than an exact search. It also found only about one in twenty of the right neighbors.

**TL;DR**: We ran BenchBox's Vector Search benchmark on DuckDB across four table sizes with default index settings. The approximate index stayed faster than exact search at every size, while mean `recall@10` fell from 0.60 at 10,000 vectors to 0.05 at 1,000,000. Synthetic vectors and single-host runs will not match your workload, yet the method carries over: check recall first, then latency, then build break-even.

---

![Two-panel diagram contrasting an exact search that compares the query with every row and an HNSW index that walks from coarse to dense graph layers, plus a recall@10 example in which 8 of 10 neighbors match (0.80).](../images/vector_hnsw_hero.png)

Teams adding semantic search or retrieval-augmented generation (RAG) to DuckDB need to know whether exact search is fast enough, how much accuracy an approximate index gives up, and whether an engine upgrade regresses retrieval. A synthetic benchmark answers those questions without a production corpus or an API key.

## Compare exact Q1 against indexed Q5

We contrast two cosine-distance (angle between vectors) top-10 queries from BenchBox's [Vector Search benchmark](../benchmarks/vector-search.md) (which also defines filtered and Euclidean queries `Q2` through `Q4` and `Q6`):

- **`Q1` (exact k-nearest-neighbor, kNN)** compares a probe (a single test query vector) against every row and returns the true top 10.
- **`Q5` (HNSW, Hierarchical Navigable Small World)** walks a layered graph index via DuckDB's VSS (Vector Similarity Search) extension to save per-query work at the cost of build time, memory, and potential missed neighbors.

We score accuracy with **`recall@10`**: the fraction of the true top 10 returned by `Q5` in any order (eight matching IDs out of ten is `0.80`).

## Measure recall alongside latency as tables grow

We measured 128-dimensional vectors on DuckDB 2.0.1 with default HNSW index settings (median of three runs, 20 timed measurements per query, BenchBox commit `01f512e2ca`, 8 threads, Apple M4 with 16 GB RAM):

| Vectors | Q1 exact (ms) | Q5 indexed (ms) | Mean recall@10 |
| ---: | ---: | ---: | ---: |
| 10,000 | 1.12 | 0.73 | 0.60 |
| 50,000 | 4.42 | 1.01 | 0.31 |
| 100,000 | 8.54 | 1.16 | 0.21 |
| 1,000,000 | 37.34 | 1.61 | 0.05 |

![Paired bar charts for 10,000, 50,000, 100,000 and 1,000,000 vectors. Mean recall@10, where a longer bar is better, falls from 0.60 to 0.31, 0.21 and 0.05. In the latency chart, where a shorter bar is better, exact Q1 rises from 1.12 to 37.34 ms while indexed Q5 rises from 0.73 to 1.61 ms.](../images/vector_recall_by_size.png)

Looking only at latency makes the index appear stronger as the table grows. Recall shows the opposite: on average, default HNSW missed four in ten true neighbors at 10,000 rows and nineteen in twenty at 1,000,000 rows, where some probes found zero true neighbors.

Synthetic vectors point in random directions and keep default index settings as tables grow, so real embeddings will score differently. Measure recall at the table size you plan to run rather than assuming a small-scale result holds at scale.

Default settings are also only one point on the latency-recall curve. In BenchBox 0.6.1 ([PR #5317](https://github.com/BenchBox-dev/BenchBox/pull/5317)), you can sweep `ef_search` (query-time search breadth), `m` (graph links per vector), and `ef_construction` (build-time search breadth) directly via `benchbox run --tuning hnsw.yaml` on both DuckDB and PostgreSQL; see [Tune the Vector Search Index](../benchmarks/vector-search-tuning.md) for the tuning format and validation commands.

## Run the benchmark and verify HNSW_INDEX_SCAN

Requires BenchBox 0.6.1 or later (earlier 0.6.0 scored only one probe, omitted index build time, and lacked the recall gate below). Install DuckDB's VSS extension once for your user, then run the 10,000-vector size:

```bash
python -c 'import duckdb; duckdb.connect().execute("INSTALL vss")'

BENCHBOX_OUTPUT_DIR=/tmp/vs-run BENCHBOX_RESULTS_DIR=/tmp/vs-run/results \
  benchbox run --platform duckdb --benchmark vector_search --mode sql \
  --phases generate,load,power --scale 0.01 --benchmark-option dimensions=128 \
  --iterations 20 --seed 42 --non-interactive
```

At 128 dimensions, scale factors `0.05`, `0.1`, and `1` produce the remaining three sizes (use a fresh output directory for each). Open the result JSON and inspect `benchmark.vector_search`:

- **`operator`** must equal `HNSW_INDEX_SCAN`. BenchBox inspects the query plan and skips `Q5` if the index was unused (leaving recall unknown rather than zero), and fails `Q5` if any of the 100 probes cannot be scored through the index.
- **`recall_at_10`** reports the mean over 100 generated probes; **`min_recall_at_10`** exposes worst-case probes hidden by a strong mean.
- **`table_copy_ms`** and **`index_build_ms`** capture setup cost separately from **`latency_ms`** (single-query timing; BenchBox scores recall after timing finishes).

## Apply recall, width, and upgrade checks

### Set a recall floor before calculating break-even

Pick your minimum acceptable recall before reading latency numbers. If your floor is 0.95, every default row above fails regardless of speed.

Once recall clears your floor, divide setup cost (`table_copy_ms + index_build_ms`) by the median time `Q5` saves over `Q1` and round up:

| Vectors | Setup (s) | Break-even lookups | Mean recall@10 |
| ---: | ---: | ---: | ---: |
| 10,000 | 0.34 | 866 | 0.60 |
| 50,000 | 2.50 | 734 | 0.31 |
| 100,000 | 6.74 | 909 | 0.21 |
| 1,000,000 | 122.07 | 3,451 | 0.05 |

*(Values are medians of three runs, so dividing rounded columns differs slightly; at 10,000 vectors, break-even ranged from 745 to 1,270 lookups.)* Repaying a two-minute build in 3,451 lookups looks cheap until you check recall: those lookups miss 95% of true neighbors. Calculate break-even only after recall meets your floor.

### Check row counts before comparing embedding widths

A 1,536-dimensional embedding stores 24 times as many values as a 64-dimensional one. BenchBox scales by target data size, so wider embeddings produce fewer rows at the same scale factor (SF): at SF 1, row count drops 24.4x from `1,986,566` vectors at 64 dimensions to `81,270` vectors at 1,536 dimensions.

![Horizontal bar chart and reference table showing vector row counts at SF 1: from 1,986,566 vectors at 64 dimensions down to 81,270 vectors at 1,536 dimensions (24.4x fewer rows from modeled data volume, not equal file sizes). A longer bar means more rows to search, not a better result.](../images/vector_width_rows.png)

Check `tables.vectors.rows` before comparing widths. A faster `Q1` at 1,536 dimensions can just be scanning fewer rows, and recall shifts with row count too.

### Gate engine upgrades on recall and latency separately

Run the identical command before and after an upgrade on the same hardware, threads, scale, width, seed, and matching VSS build, then run both checks from a BenchBox checkout at your release tag:

```bash
uv run -- python examples/use_cases/vector_results.py candidate.json \
  --baseline baseline.json --max-recall-loss 0.05
uv run -- benchbox compare baseline.json candidate.json --fail-on-regression 10%
```

The first command checks recall; the second checks latency. For both, exit `0` means pass, `1` error, `3` regression, and `4` refused comparison. The recall gate refuses mismatched data or settings; discard the timing check if it prints a mismatch warning or if the recall check exits `4`.

As an example, comparing DuckDB 1.5.5 against 2.0.1 at 10,000 vectors (three alternating pairs) tripped the latency gate on all three pairs (`Q5` median `0.68 ms` vs `0.82 ms`) while recall passed (`0.59` vs `0.60`, within run noise).

Because fractions of a millisecond on 10,000 rows rarely decide production performance, we repeated the five exact queries at 1,000,000 vectors (three pairs, `Q5` omitted): DuckDB 2.0.1 ran 16% to 28% faster on all five. Those 1M runs used BenchBox commit `88620e0ecc`, 10 threads, and separate database files per version, so compare engine versions within each test rather than across scales, and always verify small-scale regressions at your target row count.

## Account for synthetic data and single-query limits

This test covers single-query retrieval on synthetic 128-dimensional vectors on DuckDB. It leaves out real embeddings, tuned HNSW settings, other vector engines, index memory footprint, concurrent serving throughput, and document relevance.

Start with exact search at your real table size. Build an index when exact scans miss your latency budget, and keep it only once recall on your own data clears your floor.

## Sources

- [Vector Search benchmark guide](../benchmarks/vector-search.md): full measurements and limits
- [Tune the Vector Search Index](../benchmarks/vector-search-tuning.md): `platform_optimizations.hnsw_settings` tuning files for DuckDB and PostgreSQL
- [DuckDB VSS extension documentation](https://duckdb.org/docs/stable/core_extensions/vss.html)
- [BenchBox PR #5317: tune HNSW settings and report Q5 recall](https://github.com/BenchBox-dev/BenchBox/pull/5317)
- [BenchBox PR #5225: recall over 100 probes and index setup time](https://github.com/BenchBox-dev/BenchBox/pull/5225)
- [BenchBox PR #5054: measure only verified HNSW searches](https://github.com/BenchBox-dev/BenchBox/pull/5054)
- [BenchBox PR #5021: width-aware Vector Search sizing](https://github.com/BenchBox-dev/BenchBox/pull/5021)

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
