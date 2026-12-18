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

# Did DuckDB use the index? Checking vector search recall and latency

We started with a failed command:

```bash
uv run benchbox run --platform duckdb --benchmark vector_search --scale 0.1 \
  --compression zstd:3 --mode sql --force all --dry-run benchmark_runs/dryrun_previews
# Unknown benchmark: vector_search
```

Vector Search was registered, and a real run worked. The cause was that the dry-run preview kept its own hard-coded list of benchmark classes, and in 0.5.1 that list did not include Vector Search. [Pull request #5051](https://github.com/BenchBox-dev/BenchBox/pull/5051) makes previews use the same registry and loader as real runs. It also makes a preview that cannot be prepared fail instead of saving a misleading result.

With the preview working, a better question came up. If you evaluate vector search, you do not want "did Q5 run?" You want to know whether DuckDB used an approximate index and what accuracy that cost.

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

A development run on DuckDB 2.0.1 with benchbox-datagen 0.4.2 used 10,000 vectors, 64 dimensions and three measurements per query. Q5 had recall@10 of 0.80 and a reported rate of 1,495 queries/s. Median latency was 0.700 ms for exact Q1 and 0.672 ms for indexed Q5, a ratio of about 1.04.

That is not a demonstrated speedup. Three samples of one repeated probe are not a workload, they say nothing about tail latency, and that 1,495 queries/s figure is a serial rate, not concurrent capacity. The run predates the revision stamping that the comparison script requires.

## Why width-aware sizing matters

A 1,536-dimensional embedding has 24 times as many floating-point values as a 64-dimensional one. In BenchBox 0.6.0, scale targets a modeled data volume ([#5021](https://github.com/BenchBox-dev/BenchBox/pull/5021)), so wider embeddings get fewer vectors. At SF 0.01, 64 dimensions gives 19,865 vectors under benchbox-datagen 0.4.4+, 384 gives 3,297 and 1,536 gives 812. A faster Q1 at a larger width can come from scanning fewer rows. Check `tables.vectors.rows` before you compare runs across widths. The example above predates this sizing, so do not compare its timings with a 0.4.4+ dataset.

## The decision

Set a recall floor before you look at latency. If the application needs 0.95 recall@10, a 0.80 run fails that floor whatever its speed. If recall passes, compare Q1 and Q5 on your own data, with more than one probe, and measure index build cost yourself. The bundle does not isolate it. A hypothetical 200 ms build and 0.5 ms saved per lookup break even after 400 lookups. If Q5 is no faster, no crossover exists.

## Sources

- [BenchBox PR #5051: dry runs use the registry](https://github.com/BenchBox-dev/BenchBox/pull/5051)
- [BenchBox PR #5054: measure only verified HNSW searches](https://github.com/BenchBox-dev/BenchBox/pull/5054)
- [BenchBox PR #5091: worked DuckDB vector search examples](https://github.com/BenchBox-dev/BenchBox/pull/5091)
- [Vector Search benchmark guide](../benchmarks/vector-search.md)
- [DuckDB VSS extension](https://duckdb.org/docs/stable/core_extensions/vss.html)
