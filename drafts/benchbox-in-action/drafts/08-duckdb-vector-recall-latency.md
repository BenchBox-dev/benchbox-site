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

> How much faster does an approximate vector search need to be before you accept two missing neighbors out of ten?

**TL;DR**: Synthetic vector benchmarks measure the database retrieval step: distance math, scans, metadata filters, and approximate index lookup. With BenchBox 0.6.0 on DuckDB, you can verify that an approximate search used a Hierarchical Navigable Small World (HNSW) index, evaluate its `recall@10` alongside exact search latency, test metadata filtering and embedding width changes, and catch regressions across engine upgrades.

---

![Two-panel diagram contrasting Exact kNN scanning every row for guaranteed 100% recall with HNSW coarse-to-fine graph hops via verified HNSW_INDEX_SCAN, plus a recall@10 overlap example showing 8 of 10 matches (0.80).](../images/v060_vector_hnsw_hero.png)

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

In BenchBox 0.6.0, install DuckDB's `vss` extension once for the DuckDB version and user that run BenchBox (needed only for `Q5`; BenchBox never installs it, and the five exact queries run without it), then run the workload into an isolated directory:

```bash
python -c 'import duckdb; duckdb.connect().execute("INSTALL vss")'

BENCHBOX_OUTPUT_DIR=/tmp/vs-run BENCHBOX_RESULTS_DIR=/tmp/vs-run/results \
  benchbox run --platform duckdb --benchmark vector_search --mode sql \
  --phases generate,load,power --scale 0.01 --benchmark-option dimensions=64 \
  --compression zstd:3 --iterations 3 --seed 42 --non-interactive
```

With v0.6.0's width-aware sizing, this command generates 19,865 vectors at SF 0.01 and width 64 (the illustrative 0.4.2 trace in section 1 below used the pre-0.4.4 fixed count of 10,000 vectors, so expect different raw timings on v0.6.0).

Open the saved JSON bundle and inspect `benchmark.vector_search`:

- **`operator`:** BenchBox records `Q5` only when DuckDB's plan confirms `HNSW_INDEX_SCAN` ([#5054](https://github.com/BenchBox-dev/BenchBox/pull/5054)). If `vss` is missing or the planner falls back to a full scan, BenchBox skips `Q5` (and `benchmark.vector_search` can be absent entirely) instead of reporting exact-scan timings as indexed times. Missing approximate-search evidence means recall is unknown, not zero.
- **`recall_at_10`:** Average overlap between `Q5` and the exact `Q1` top 10 across successful measurements.
- **`latency_ms` and `queries_per_second`:** Measured `Q5` latency (p50, p95, p99) and serial query rate for one repeated probe, excluding temporary table copy, HNSW build, and exact-reference setup.

To inspect the actual shared neighbor IDs rather than summary stats, check out the repository at tag `v0.6.0` and run `uv run -- python examples/use_cases/vector_search.py --dimensions 64` from its root. The script is not a CLI subcommand; it prints IDs from a separate, untimed run, and rebuilding the index can change which neighbors match.

## Four ways to get real value from the numbers

### 1. Set a recall floor before comparing latency

Compare `Q1` (exact) and `Q5` (indexed) within the same run so both use the same probe and top 10. As a historical illustration from a documented development trace on DuckDB 2.0.1 with `benchbox-datagen` 0.4.2 (10,000 vectors, 64 dimensions, three measurements per query; host hardware and threads not logged): `Q5` achieved `0.80` recall@10 (1,495 serial queries/s) with a median latency of 0.672 ms against 0.700 ms for exact `Q1` (a ratio of about 1.04). Note that this 0.4.2 trace predates v0.6.0's width-aware sizing: the v0.6.0 command above generates 19,865 vectors at SF 0.01 and width 64, so treat the 0.4.2 numbers as an illustration of how to read recall beside latency rather than the exact timings you will see on v0.6.0.

Two points follow from that single run. First, if your application requires `0.95` recall@10, a `0.80` configuration fails regardless of how fast it runs. Second, three samples of one probe cannot establish a speed difference: a ratio of about 1.04 (0.700 / 0.672) is not evidence that HNSW is faster, or that an exact scan matches it, at this or any other table size. Test more than one probe outside this workload before applying a result to production.

Index build cost is not part of `Q5` latency: BenchBox builds the index on a temporary copy of the IDs and embeddings, outside the timed measurements, and the bundle does not record that build time or its memory. Time the build in your own session, then calculate the break-even point. As a hypothetical, a 200 ms build that saves 0.5 ms per lookup pays back after 400 lookups (200 / 0.5), whereas a `Q5` that is no faster than `Q1` never pays back.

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

Check `tables.vectors.rows` before comparing runs across widths: a faster `Q1` at 1,536 dimensions at fixed scale can come from scanning far fewer rows.

![Horizontal bar chart and reference table showing width-aware vector row counts at fixed SF 1: from 1,986,566 vectors at 64 dimensions down to 81,270 vectors at 1,536 dimensions (24.4x fewer rows from modeled data volume, not equal file sizes).](../images/v060_vector_width_rows.png)

### 4. Gate DuckDB and VSS upgrades on both speed and recall

Before upgrading DuckDB or its `vss` extension, save a baseline bundle and replay the same command after upgrading with identical hardware, threads, scale, dimensions, and seed:

```bash
benchbox compare baseline.json candidate.json --fail-on-regression 10%
```

`benchbox compare` exits `3` for a timing or availability regression, `4` for a refused comparison, and `1` for an error. It does not gate recall, and a data hash mismatch only warns with exit `0`. Before comparing, require `duckdb-hnsw` for `Q5` in both `benchmark.query_revisions` mappings and verified `HNSW_INDEX_SCAN` measurements on both sides; otherwise discard the `Q5` delta, because a skipped `Q5` gives no quality comparison. Then check `benchmark.vector_search.recall_at_10` on both bundles against a tolerance you chose beforehand: with a maximum loss of `0.05`, a drop from `0.80` to `0.75` is at the limit, and `0.70` fails even if median latency drops.

## Sources

- [Vector Search benchmark guide](../benchmarks/vector-search.md)
- [DuckDB VSS extension documentation](https://duckdb.org/docs/stable/core_extensions/vss.html)
- [BenchBox PR #5054: measure only verified HNSW searches](https://github.com/BenchBox-dev/BenchBox/pull/5054)
- [BenchBox PR #5021: width-aware Vector Search sizing](https://github.com/BenchBox-dev/BenchBox/pull/5021)
