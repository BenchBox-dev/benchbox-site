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

**TL;DR**: We ran BenchBox's Vector Search benchmark on DuckDB at four table sizes with default index settings. The approximate index was faster than exact search at every size, but its mean `recall@10` fell from 0.60 at 10,000 vectors to 0.05 at 1,000,000. The data is synthetic and the runs used one machine, so your numbers will differ. The method carries over: check recall first, then latency, then the cost of building the index.

---

![Two-panel diagram contrasting an exact search that compares the query with every row and an HNSW index that walks from coarse to dense graph layers, plus a recall@10 example in which 8 of 10 neighbors match (0.80).](../images/vector_hnsw_hero.png)

Teams that add semantic search or retrieval-augmented generation (RAG) to an analytical database usually face four engineering questions:

1. **Is an exact scan fast enough at my table size?**
2. **If I build an index, how many of the right neighbors do I lose?**
3. **What changes when queries filter by category, or when embeddings get wider?**
4. **Did an engine upgrade make retrieval slower or less accurate?**

A synthetic benchmark can help with all four without a production corpus or an API key. It tests how the database retrieves vectors. It does not test embedding quality, document relevance, authorization or concurrent throughput.

## Three terms to know first

- **Exact k-nearest-neighbor (kNN) search** compares a query vector with every candidate row and returns the true top *k*.
- **HNSW (Hierarchical Navigable Small World)** is an approximate index. It links nearby vectors in a layered graph and walks the graph instead of scanning every row. That saves time per search, but it costs build time and memory, and it can miss neighbors.
- **Recall@10** is the fraction of the true top 10 that the approximate search returned, in any order. Eight matching IDs out of ten is `0.80`.

## What the benchmark runs

| Query | Workload | What it tells you |
| --- | --- | --- |
| `Q1` | Exact cosine top 10 | The baseline for `Q3` and `Q5` |
| `Q2` | Exact Euclidean (L2) top 10 | The cost of a different distance operator |
| `Q3` | Exact cosine top 10 within `category_01` | Whether a metadata filter reduces work |
| `Q4` | Exact cosine top 100 | The cost of returning 100 neighbors instead of 10 |
| `Q5` | Approximate cosine top 10 with an HNSW index | Index latency and recall |
| `Q6` | Exact cosine top 20 across three categories | A wider filter, with a different probe and *k* |

`Q5` runs on DuckDB with the VSS extension, and on PostgreSQL with `pgvector` already enabled. This post measures DuckDB only. The two databases use different indexes, so do not rank their `Q5` results together.

Compare `Q1` with `Q3` to see whether a filter reduces work on your engine. Both are exact searches, so they say nothing about how an HNSW index behaves with a filter.

## Speed held up, recall did not

We used 128-dimensional vectors, DuckDB 2.0.1 and default index settings:

| Vectors | Q1 exact (ms) | Q5 indexed (ms) | Mean recall@10 |
| ---: | ---: | ---: | ---: |
| 10,000 | 1.12 | 0.73 | 0.60 |
| 50,000 | 4.42 | 1.01 | 0.31 |
| 100,000 | 8.54 | 1.16 | 0.21 |
| 1,000,000 | 37.34 | 1.61 | 0.05 |

![Paired bar charts for 10,000, 50,000, 100,000 and 1,000,000 vectors. Mean recall@10, where a longer bar is better, falls from 0.60 to 0.31, 0.21 and 0.05. In the latency chart, where a shorter bar is better, exact Q1 rises from 1.12 to 37.34 ms while indexed Q5 rises from 0.73 to 1.61 ms.](../images/vector_recall_by_size.png)

Each value is the median of three runs, with 20 timed measurements per query in each run. The runs used BenchBox commit `01f512e2ca`, eight threads and an Apple M4 with 16 GB of memory.

If you looked only at latency, the index would seem to get better as the table grew. Recall shows the opposite: on average, the index missed four in ten of the true neighbors at the smallest size and about nineteen in twenty at the largest. At one million vectors, some probes found none.

Do not read this as DuckDB's recall on your data. The synthetic vectors point in random directions, and the index settings stay at their defaults as the table grows. Real embeddings usually have more structure. The result shows why you must measure recall at the size you plan to run, not what that recall will be.

The default settings are also only one point on a trade-off. DuckDB's `ef_search` setting controls how many candidates each search considers, and changing it needs no index rebuild. In a separate development test run before tuning-file support landed, raising `ef_search` from the default of 64 to 1,024 at 100,000 vectors lifted mean recall@10 from 0.21 to 0.89, while median latency rose from 0.55 to 1.75 ms. At 1,000,000 vectors, 4,096 reached only 0.76 and took about 18 ms, against about 33 ms for exact search. More search effort bought recall and cost latency.

Those development figures came from a temporary script, so their latencies do not belong beside the table above and are not recommended settings. In the first BenchBox release after 0.6.0 ([PR #5317](https://github.com/BenchBox-dev/BenchBox/pull/5317)), you can sweep `ef_search`, `m`, and `ef_construction` directly with `benchbox run --tuning hnsw.yaml` using `platform_optimizations.hnsw_settings` on both DuckDB and PostgreSQL; see [Tune the Vector Search Index](../benchmarks/vector-search-tuning.md) for the tuning file format and validation commands.

## Run it and confirm the index was used

This post needs the first BenchBox release after 0.6.0. In 0.6.0, recall covers one probe, index setup time is not recorded, `Q5` is skipped on PostgreSQL, and the recall check under "Check upgrades for speed and recall separately" is not available.

Install the VSS extension once for the DuckDB version and user that run BenchBox. BenchBox never installs it. Then run the smallest size from the table:

```bash
python -c 'import duckdb; duckdb.connect().execute("INSTALL vss")'

BENCHBOX_OUTPUT_DIR=/tmp/vs-run BENCHBOX_RESULTS_DIR=/tmp/vs-run/results \
  benchbox run --platform duckdb --benchmark vector_search --mode sql \
  --phases generate,load,power --scale 0.01 --benchmark-option dimensions=128 \
  --iterations 20 --seed 42 --non-interactive
```

At 128 dimensions, scales `0.05`, `0.1` and `1` give the other three sizes. Use a new output directory for each one.

Open the main result JSON and read `benchmark.vector_search`:

- **`operator`** must be `HNSW_INDEX_SCAN`. BenchBox checks the query plan and skips `Q5` if the index was not used. A skipped `Q5` means that recall is unknown, not zero. If any of the 100 probes cannot be scored through the index, `Q5` fails.
- **`recall_at_10`** is the mean over all 100 generated probes.
- **`min_recall_at_10`** is the lowest recall of any probe. A good mean can hide probes that the index serves badly.
- **`table_copy_ms`** and **`index_build_ms`** are the setup cost, which `Q5` latency excludes.
- **`latency_ms`** times one repeated probe, one query at a time. It does not measure concurrent throughput.

BenchBox scores recall after the timed queries, so scoring does not change the timings.

## Three ways to use the numbers

### 1. Set a recall floor, then work out break-even

Decide what recall your application needs before you look at latency. If the floor is 0.95, every row in the table above fails, however fast it was.

If recall passes, ask how long the index takes to pay for itself. Add `table_copy_ms` and `index_build_ms`, divide by the median time that `Q5` saves over `Q1`, and round up. In our runs:

| Vectors | Setup (s) | Break-even lookups | Mean recall@10 |
| ---: | ---: | ---: | ---: |
| 10,000 | 0.34 | 866 | 0.60 |
| 50,000 | 2.50 | 734 | 0.31 |
| 100,000 | 6.74 | 909 | 0.21 |
| 1,000,000 | 122.07 | 3,451 | 0.05 |

These are medians of three runs, so dividing the rounded columns gives slightly different answers. At 10,000 vectors, break-even ranged from 745 to 1,270 lookups.

Taken alone, 3,451 lookups to repay a two-minute build looks like a good deal. It is not, because those lookups return mostly wrong neighbors. Break-even means little until recall meets your floor.

### 2. Check row counts when you change the width

A 1,536-dimensional embedding holds 24 times as many values as a 64-dimensional one. BenchBox scales by modeled data volume, so wider embeddings produce fewer rows at the same scale factor:

| Dimensions | Vectors at SF 0.01 | Vectors at SF 0.1 | Vectors at SF 1 |
| ---: | ---: | ---: | ---: |
| 64 | 19,865 | 198,656 | 1,986,566 |
| 128 (default) | 10,000 | 100,000 | 1,000,000 |
| 384 | 3,297 | 32,977 | 329,774 |
| 768 | 1,637 | 16,377 | 163,770 |
| 1,536 | 812 | 8,127 | 81,270 |

Check `tables.vectors.rows` before you compare widths. A faster `Q1` at 1,536 dimensions may simply scan fewer rows. Recall changes with row count too, so a width sweep at a fixed scale does not isolate the effect of width.

![Horizontal bar chart and reference table showing vector row counts at SF 1: from 1,986,566 vectors at 64 dimensions down to 81,270 vectors at 1,536 dimensions (24.4x fewer rows from modeled data volume, not equal file sizes). A longer bar means more rows to search, not a better result.](../images/vector_width_rows.png)

### 3. Check upgrades for speed and recall separately

Run the same command before and after an upgrade. Keep the hardware, threads, scale, width and seed the same, and install the matching VSS build. Then run both checks from a BenchBox checkout at your release's tag:

```bash
uv run -- python examples/use_cases/vector_results.py candidate.json \
  --baseline baseline.json --max-recall-loss 0.05
uv run -- benchbox compare baseline.json candidate.json --fail-on-regression 10%
```

The first command checks recall, and the second checks timing. Neither covers the other. For both, exit 0 means that no regression over the limit was found, 1 an error, 3 a regression, and 4 a refused comparison.

The recall check refuses runs whose data or settings differ. The timing check can print a warning about different data and still exit 0. Do not use its result if it prints that warning or if the recall check exits 4.

As an example, we compared DuckDB 1.5.5 with 2.0.1 on the same 10,000 vectors, in three alternating pairs of runs. The timing check exited 3 for all three pairs. `Q5` had a median of 0.68 ms on 1.5.5 and 0.82 ms on 2.0.1. The recall check exited 0: mean recall was 0.59 and 0.60, which is within the variation between runs.

That told us to look further, not that DuckDB 2.0.1 is slower in general. The differences were fractions of a millisecond on one small dataset and one machine. So we repeated the exact queries at 1,000,000 vectors, again in three pairs of runs. This time 2.0.1 was 16% to 28% faster on all five. We did not run `Q5` in that test, so it says nothing about the index. The 1,000,000-vector runs also used BenchBox commit `88620e0ecc` and ten threads (differing from the eight-thread 10,000-vector test, so compare versions within each test rather than times across them), and each DuckDB version loaded its own database file, so storage differences are part of the result. Repeat a suspected regression at the size you care about before you act on it.

## What this does not show

- Results on real embeddings, other engines or other widths.
- Which index settings to use. The `ef_search` figures are a development test, not a tuning guide.
- Concurrent serving throughput, or the memory that the index uses.
- Whether the retrieved documents are relevant to a user's question.

Start with exact search and measure it at your real table size. If it is too slow, build an index, and keep it only if recall on your own data meets the floor you chose.

## Sources

- [Vector Search benchmark guide](../benchmarks/vector-search.md): the full measurements and their limits
- [Tune the Vector Search Index](../benchmarks/vector-search-tuning.md): `platform_optimizations.hnsw_settings` tuning files for DuckDB and PostgreSQL
- [DuckDB VSS extension documentation](https://duckdb.org/docs/stable/core_extensions/vss.html)
- [BenchBox PR #5317: tune HNSW settings and report Q5 recall](https://github.com/BenchBox-dev/BenchBox/pull/5317)
- [BenchBox PR #5225: recall over 100 probes and index setup time](https://github.com/BenchBox-dev/BenchBox/pull/5225)
- [BenchBox PR #5054: measure only verified HNSW searches](https://github.com/BenchBox-dev/BenchBox/pull/5054)
- [BenchBox PR #5021: width-aware Vector Search sizing](https://github.com/BenchBox-dev/BenchBox/pull/5021)
