---
blogpost: true
date: December 17, 2026
author: Joe Harris
series: benchbox-in-action
post_number: 8
requires_release: 0.6.0
type: technical-challenge
tags: [benchbox, benchmarking, vector-search, hnsw, duckdb, methodology]
meta_description: "Verify that DuckDB used its HNSW vector index, compare recall@10 against exact search latency, and account for width-aware sizing before building an index."
---

# Did DuckDB use the index? Vector recall and latency

This started with a failed command:

```bash
uv run benchbox run --platform duckdb --benchmark vector_search --scale 0.1 \
  --compression zstd:3 --mode sql --force all --dry-run benchmark_runs/dryrun_previews
# Unknown benchmark: vector_search
```

Vector Search was registered, and a real run worked. Dry-run previews failed because they kept a separate hard-coded benchmark list that omitted Vector Search in 0.5.1. BenchBox 0.6.0 routes previews through the same registry and loader as real runs and fails loudly when a preview cannot be prepared ([#5051](https://github.com/BenchBox-dev/BenchBox/pull/5051)).

Once the preview ran, the harder question surfaced: when you evaluate approximate vector search, knowing that Q5 finished is not enough. You need to know whether DuckDB used an HNSW index and how much recall it traded for speed.

## Run it

These steps require BenchBox 0.6.0 (in 0.5.1, Q5 repeated Q1 instead of verifying an HNSW scan). The first command installs DuckDB's VSS extension once for your DuckDB version; the second runs the inspection script from a BenchBox checkout:

```bash
uv run -- python -c 'import duckdb; duckdb.connect().execute("INSTALL vss")'
uv run -- python examples/use_cases/vector_search.py --dimensions 64
```

The script is a separate, untimed inspection. It uses a temporary directory and prints a line like this for Q5:

```text
Q5: HNSW_INDEX_SCAN; shared IDs: [...]; recall@10: 80%
```

For timings, run the benchmark through the CLI (`benchbox run --platform duckdb --benchmark vector_search`) and inspect the saved result bundle, as described in the [Vector Search benchmark guide](../benchmarks/vector-search.md).

## What to look for

- **The plan.** Q5 is measured only when BenchBox sees `HNSW_INDEX_SCAN`. Before #5054, Q5 repeated the exact Q1 search, so older Q5 timings are not index timings.
- **Recall@10.** This is the share of the exact top ten that Q5 returned, in any order. Eight shared IDs means 0.8.
- **Latency.** Compare Q1 and Q5 within one run, with the same probe and the same requested result count.
- **Skips.** Without VSS or a verified index scan, Q5 is skipped. That means recall is unknown, not zero.

## One verified example

A development trace on DuckDB 2.0.1 with `benchbox-datagen` 0.4.2 ran 10,000 vectors at 64 dimensions with three measurements per query (host hardware and thread count were not logged for that trace). Q5 reached 0.80 recall@10 and reported 1,495 queries/s. Median latency was 0.700 ms for exact Q1 and 0.672 ms for indexed Q5, a ratio of about 1.04.

Do not read that as a speedup. Three samples of one repeated probe cannot establish tail latency, and 1,495 queries/s is a serial rate, not concurrent throughput. Because the trace predates revision stamping, the comparison script withholds it from published comparisons.

## Why width-aware sizing matters

A 1,536-dimensional embedding carries 24 times as many floats as a 64-dimensional one. In BenchBox 0.6.0, scale targets modeled data volume ([#5021](https://github.com/BenchBox-dev/BenchBox/pull/5021)), so wider embeddings produce fewer rows. At SF 0.01 under `benchbox-datagen` 0.4.4+, 64 dimensions writes 19,865 vectors, 384 writes 3,297, and 1,536 writes 812. A faster Q1 at a larger width can come from scanning fewer rows. Check `tables.vectors.rows` before comparing runs across widths, and do not compare the 0.4.2 example above against a 0.4.4+ dataset.

## The decision

Set a recall floor before looking at latency. If your application needs 0.95 recall@10, a 0.80 run fails regardless of speed. Once recall clears the floor, compare Q1 and Q5 on your own data across multiple probes and measure index build time separately, since the bundle does not isolate it. A 200 ms build that saves 0.5 ms per lookup breaks even after 400 lookups; if Q5 is no faster than Q1, the index never pays back.

## Sources

- [BenchBox PR #5051: dry runs use the registry](https://github.com/BenchBox-dev/BenchBox/pull/5051)
- [BenchBox PR #5054: measure only verified HNSW searches](https://github.com/BenchBox-dev/BenchBox/pull/5054)
- [BenchBox PR #5091: worked DuckDB vector search examples](https://github.com/BenchBox-dev/BenchBox/pull/5091)
- [Vector Search benchmark guide](../benchmarks/vector-search.md)
- [DuckDB VSS extension](https://duckdb.org/docs/stable/core_extensions/vss.html)
