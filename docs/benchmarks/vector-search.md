---
tags: [advanced, concept, vector-search, custom-benchmark]
---

<!-- Copyright 2026 Joe Harris / BenchBox Project. Licensed under the MIT License. -->

# Vector Search Benchmark

> **CLI name:** `vector_search` - use `benchbox run --benchmark vector_search`
>
> **Query templates:** [every Vector Search query](queries/vector_search/index.md)

Vector Search compares exact k-nearest-neighbor (kNN) SQL with and without
metadata filters on analytical databases. The same synthetic embeddings let
you compare how engines rank vectors and what changes when a query filters the
candidate rows. This is a baseline for the retrieval step, not a measure of
embedding relevance or retrieval-augmented generation (RAG) quality.

[ANN-Benchmarks](https://ann-benchmarks.com/) inspired the methodology:
use a common workload and distinguish search speed from retrieval accuracy.
We surveyed [VectorDBBench](https://github.com/zilliztech/VectorDBBench) for
workload context. BenchBox generates its own data; it does not use either
project's datasets or claim conformance with either benchmark.

## Overview

| Property            | Value                                               |
| ------------------- | --------------------------------------------------- |
| **Total Queries**   | 6                                                   |
| **Data Source**     | Synthetic embeddings (reproducible)                 |
| **Default Dimensions** | 128                                              |
| **Primary Target**  | DuckDB (`array_cosine_similarity`, `array_distance`) |

## Query Coverage

| ID | Workload |
| --- | --- |
| Q1 | Top 10 by cosine similarity |
| Q2 | Top 10 by Euclidean (L2) distance |
| Q3 | Top 10 by cosine similarity within one category |
| Q4 | Top 100 by cosine similarity (large-k query) |
| Q5 | Repeats Q1's top-10 cosine SQL |
| Q6 | Top 20 by cosine similarity within three categories |

<span id="notes"></span>

The six queries use only two distinct probe vectors: Q1–Q5 use probe 1 and
Q6 uses probe 2. The released benchmark does not build an HNSW index during
loading. Q5 does not demonstrate indexed approximate nearest-neighbor (ANN)
execution, and Q4 is a larger exact result, not a recall measurement. Normal
BenchBox results do not report recall.

## Scale Factors

| Scale | Vectors | Notes                               |
| ----: | ------: | ----------------------------------- |
|  0.01 |  ~10 K  | Quick smoke test                    |
|   0.1 | ~100 K  | Dev / CI                            |
|   1.0 |   ~1 M  | Default - representative workload   |

## Usage

```bash
benchbox run --platform duckdb --benchmark vector_search --scale 1.0

benchbox run --platform duckdb --benchmark vector_search --scale 0.1 \
  --benchmark-option dimensions=64

benchbox run --platform duckdb --benchmark vector_search --scale 1.0 \
  --benchmark-option dimensions=768
```

The first command uses the defaults: 128-dimensional vectors at SF=1 (about 1M vectors). The second uses smaller vectors for quick tests, and the third uses higher-dimensional embeddings.

## Benchmark Options

| Option       | Default | Description                    |
| ------------ | ------: | ------------------------------ |
| `dimensions` |     128 | Embedding vector dimensionality |

## Platform Support

DuckDB is the reference platform for the end-to-end examples above. BenchBox
also renders dialect-specific SQL for engines such as PostgreSQL (using
`pgvector`), ClickHouse, Snowflake, StarRocks, and Doris. A SQL rendering alone
does not establish that a platform can create the schema, load the embeddings,
and run all six queries. For known restrictions, see the
[compatibility matrix](../compat/capability-matrix.md).

In particular, the Snowflake `VECTOR` SQL is not a recipe for loading directly
into a `VECTOR` column with `COPY INTO`. The DataFusion rendering in the query
catalog is for reference only, not executable on DataFusion.

## See Also

- [AI Primitives](ai-primitives.md) - SQL-based AI functions on cloud platforms
- [Read Primitives](read-primitives.md) - companion SQL operation coverage
