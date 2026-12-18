---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: benchbox-in-action
post_number: 8
requires_release: 0.6.0
type: technical-challenge
tags: [benchbox, benchmarking, vector-search, hnsw, duckdb, methodology]
meta_description: "Learn what a vector search benchmark tells you, how to check DuckDB's approximate index recall@10 alongside latency, and how to test widths and filters."
---

# Benchmarking vector search: recall, latency, and scale

> A vector search benchmark does not tell you whether your embeddings are good. It tells you whether your database index fired, how much accuracy it traded for speed, and when an exact scan is still the better choice.

**TL;DR**: Synthetic vector benchmarks measure the database retrieval step: distance math, scans, metadata filters, and approximate index lookup. With BenchBox 0.6.0 on DuckDB, you can verify that an approximate search actually used a Hierarchical Navigable Small World (HNSW) index, compare its `recall@10` against exact search latency, test metadata filtering and embedding width changes, and catch regressions across engine upgrades.

---

![Two-panel diagram contrasting Exact kNN search (BenchBox Q1, comparing the query vector against every row for guaranteed 100% recall) with HNSW layered graph lookup (BenchBox Q5, hopping from coarse Layer 2 through Layer 1 to dense Layer 0 via verified HNSW_INDEX_SCAN), plus a bottom recall@10 visual showing 8 matched IDs and 2 missed IDs out of 10 yielding 0.80 recall@10.](../images/v060_vector_hnsw_hero.png)

Teams adding semantic search or retrieval-augmented generation (RAG) to an analytical database usually face the same four engineering questions:

1. **Do I even need an approximate index yet, or is an exact scan fast enough at my table size?**
2. **If I build an index, how much accuracy do I lose to get that speedup?**
3. **What happens to latency when queries filter by tenant or category, or when embeddings jump from 128 to 1,536 dimensions?**
4. **Did an engine upgrade silently slow retrieval down or degrade recall?**

A synthetic vector search benchmark answers those database questions cleanly and reproducibly, without requiring a production corpus or external API keys. Be just as clear about what it does **not** measure: it tests retrieval mechanics, not embedding quality, document relevance, authorization logic, or concurrent serving throughput.

## Three terms that decide how to read results

- **Exact k-nearest-neighbor (kNN) search** compares a query vector against every candidate row to return the guaranteed top *k* matches. It has perfect recall and scales linearly with row count and vector width.
- **HNSW (Hierarchical Navigable Small World)** is a graph-based approximate nearest-neighbor (ANN) index. Instead of scanning every row, HNSW builds layered proximity graphs and walks from coarse upper layers down to dense local neighborhoods. That cuts search latency on large tables at the cost of build time, extra memory, and occasional missed neighbors.
- **Recall@10** is the fraction of the true exact top 10 returned by an approximate search, in any order. Eight matching IDs out of ten is `0.80`. Latency without recall is meaningless because a fast search that misses the right neighbors is useless.

## What BenchBox's `vector_search` workload tests

BenchBox ships a six-query `vector_search` benchmark built on reproducible synthetic embeddings. Each query isolates a different retrieval question:

| Query | Workload | What it lets you evaluate |
| --- | --- | --- |
| `Q1` | Exact cosine top 10 | Exact baseline for `Q5` (indexed) and `Q3` (filtered) |
| `Q2` | Exact Euclidean (L2) top 10 | Distance-operator cost against `Q1` on unit vectors |
| `Q3` | Exact cosine top 10 within `category_01` | Whether selective metadata filtering reduces scan work |
| `Q4` | Exact cosine top 100 | Cost of returning 100 neighbors instead of 10 |
| `Q5` | DuckDB HNSW approximate cosine top 10 | Verified HNSW index latency and `recall@10` against `Q1` |
| `Q6` | Exact cosine top 20 across three categories (probe 2) | Multi-category lookup (different probe and *k*, so compare separately from `Q1`) |

## Run it and confirm the index fired

In BenchBox 0.6.0, install DuckDB's `vss` extension once for your DuckDB version (needed only for `Q5`; the five exact queries run without it), then run the workload into an isolated directory:

```bash
python -c 'import duckdb; duckdb.connect().execute("INSTALL vss")'

BENCHBOX_OUTPUT_DIR=/tmp/vs-run BENCHBOX_RESULTS_DIR=/tmp/vs-run/results \
  benchbox run --platform duckdb --benchmark vector_search --mode sql \
  --phases generate,load,power --scale 0.01 --benchmark-option dimensions=64 \
  --compression zstd:3 --iterations 3 --seed 42 --non-interactive
```

Open the saved JSON bundle and inspect `benchmark.vector_search`:

- **`operator`:** BenchBox records `Q5` only when DuckDB's plan confirms `HNSW_INDEX_SCAN` ([#5054](https://github.com/BenchBox-dev/BenchBox/pull/5054)). If `vss` is missing or the planner falls back to a full scan, BenchBox skips `Q5` instead of reporting exact-scan timings as indexed times. A skipped `Q5` means recall is unknown, not zero.
- **`recall_at_10`:** Average overlap between `Q5` and the exact `Q1` top 10 across successful measurements.
- **`latency_ms` and `queries_per_second`:** Measured `Q5` latency (p50, p95, p99) and serial query rate for one repeated probe, excluding temporary table copy, HNSW build, and exact-reference setup.

To inspect the actual shared neighbor IDs rather than summary stats, run `examples/use_cases/vector_search.py --dimensions 64` from a BenchBox checkout for a separate, untimed check.

## Four ways to get real value from the numbers

### 1. Set a recall floor before comparing latency

Compare `Q1` (exact) and `Q5` (indexed) within the same run so both use the same probe and top 10. Consider a development trace on DuckDB 2.0.1 with `benchbox-datagen` 0.4.2 (10,000 vectors, 64 dimensions, three measurements per query; host hardware and threads not logged): `Q5` achieved `0.80` recall@10 (1,495 serial queries/s) with a median latency of 0.672 ms against 0.700 ms for exact `Q1` (a ratio of about 1.04).

Two lessons jump out of that single run. First, if your application requires `0.95` recall@10, a `0.80` configuration fails regardless of how fast it runs. Second, on small tables an exact scan is often just as fast as HNSW while avoiding index memory and build overhead. Always measure index build cost separately (the bundle does not isolate it) and calculate the break-even point: a 200 ms build that saves 0.5 ms per lookup pays back after 400 lookups, whereas a `Q5` that is no faster than `Q1` never pays back.

### 2. Test whether metadata filters help or hurt

Compare `Q1` (all rows) against `Q3` (`category_01`, same probe and top 10) to measure whether narrowing candidates offsets filter evaluation cost on your engine. Remember that `Q3` and `Q6` measure exact filtered scans, not filtered HNSW indexes.

### 3. Watch row counts when sweeping embedding widths

A 1,536-dimensional embedding holds 24 times as many floats as a 64-dimensional one. In BenchBox 0.6.0, scale targets modeled data volume rather than a fixed row count ([#5021](https://github.com/BenchBox-dev/BenchBox/pull/5021)), so wider embeddings produce fewer rows at the same scale factor:

| Dimensions | Vectors at SF 0.01 | Vectors at SF 0.1 | Vectors at SF 1 |
| ---: | ---: | ---: | ---: |
| 64 | 19,865 | 198,656 | 1,986,566 |
| 128 (default) | 10,000 | 100,000 | 1,000,000 |
| 384 | 3,297 | 32,977 | 329,774 |
| 768 | 1,637 | 16,377 | 163,770 |
| 1,536 | 812 | 8,127 | 81,270 |

Check `tables.vectors.rows` before comparing runs across widths: a faster `Q1` at 1,536 dimensions at fixed scale can come from scanning far fewer rows. (Because the 0.4.2 trace above predates width-aware sizing, do not compare its timings directly with `benchbox-datagen` 0.4.4+ datasets.)

![Horizontal bar chart and reference table showing how width-aware sizing scales vector row counts at fixed SF 1: 64 dimensions holds 1,986,566 rows, 128 dimensions (default) holds 1,000,000 rows, 384 dimensions holds 329,774 rows, 768 dimensions holds 163,770 rows, and 1,536 dimensions holds 81,270 rows (24.4x fewer rows at matched byte volume), alongside SF 0.01 and SF 0.1 counts.](../images/v060_vector_width_rows.png)

### 4. Gate DuckDB and VSS upgrades on both speed and recall

Before upgrading DuckDB or its `vss` extension, save a baseline bundle and replay the same command after upgrading with identical hardware, threads, scale, dimensions, and seed:

```bash
benchbox compare baseline.json candidate.json --fail-on-regression 10%
```

`benchbox compare` flags timing regressions (exit code `3`) and incomparable runs (exit code `4`), but it does not gate recall. Check `benchmark.vector_search.recall_at_10` on both bundles against your recall tolerance before signing off on the upgrade: a drop from `0.80` to `0.70` is a quality regression even if median latency drops.

## Sources

- [Vector Search benchmark guide](../benchmarks/vector-search.md)
- [DuckDB VSS extension documentation](https://duckdb.org/docs/stable/core_extensions/vss.html)
- [BenchBox PR #5054: measure only verified HNSW searches](https://github.com/BenchBox-dev/BenchBox/pull/5054)
- [BenchBox PR #5021: width-aware Vector Search sizing](https://github.com/BenchBox-dev/BenchBox/pull/5021)
