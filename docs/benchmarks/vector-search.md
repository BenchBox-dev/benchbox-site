---
tags: [advanced, concept, vector-search, custom-benchmark]
---

<!-- Copyright 2026 Joe Harris / BenchBox Project. Licensed under the MIT License. -->

# Vector Search Benchmark

> **CLI name:** `vector_search` - use `benchbox run --benchmark vector_search`
>
> **Query templates:** [every Vector Search query](queries/vector_search/index.md)

The Vector Search benchmark tests similarity-search performance across OLAP
databases that support array/vector operations. It covers exact kNN, filtered
kNN, and approximate (ANN) search over synthetic embedding data.

## Overview

| Property            | Value                                               |
| ------------------- | --------------------------------------------------- |
| **Total Queries**   | 6                                                   |
| **Data Source**     | Synthetic embeddings (reproducible)                 |
| **Default Dimensions** | 128                                              |
| **Primary Target**  | DuckDB (`array_cosine_similarity`, `array_distance`) |
| **Dialect Variants**| pgvector, ClickHouse, Snowflake, StarRocks, Doris  |

## Query Coverage

| ID / Area               | Description                                              |
| ----------------------- | -------------------------------------------------------- |
| Exact kNN (cosine)      | Exact k-nearest neighbors by cosine similarity           |
| Exact kNN (L2)          | Exact k-nearest neighbors by Euclidean distance          |
| Filtered kNN            | Metadata predicate + distance ordering                   |
| Large-k ground truth    | Ground-truth generation for recall evaluation            |
| ANN search              | Same SQL form; relies on HNSW index from load phase      |
| Multi-category filtered | Multi-predicate filtered similarity search               |

## Scale Factors

The scale factor controls the total number of vector components rather than the number of vectors. The `vectors` table holds

```text
vectors = max(1, floor(1,000,000 x 128 / dimensions x SF))
```

rows, so wider embeddings mean fewer vectors per scale factor. At SF 1 the default width produces about 1.3 GB of uncompressed output. Total bytes vary with width because each row also carries an ID, category, and document ID. At one dimension, the extra rows bring SF 1 delimited output to about 5 GB. `vector_queries` always holds 100 query vectors, at every scale factor and dimension count.

| Dimensions | Vectors at SF 0.01 | Vectors at SF 0.1 | Vectors at SF 1 |
| ---------: | -----------------: | ----------------: | --------------: |
|         64 |             20,000 |           200,000 |       2,000,000 |
|        128 |             10,000 |           100,000 |       1,000,000 |
|        768 |              1,666 |            16,666 |         166,666 |
|      1,536 |                833 |             8,333 |          83,333 |

The default of 128 dimensions gives the same data as earlier releases. In earlier releases the table held 1,000,000 vectors per scale factor at every dimension count, so a non-default `dimensions` value now produces more vectors (below 128) or fewer vectors (above 128) per scale factor, and data cached by an earlier release with non-default dimensions is regenerated. Dimensions up to 65,536 use the native generator; widths above 65,536 currently use the legacy generator, which is much slower.

## Usage

```bash
benchbox run --platform duckdb --benchmark vector_search --scale 1.0

benchbox run --platform duckdb --benchmark vector_search --scale 0.1 \
  --benchmark-option dimensions=64

benchbox run --platform duckdb --benchmark vector_search --scale 1.0 \
  --benchmark-option dimensions=768
```

The first command uses the defaults: 128-dimensional vectors at SF=1 (1M vectors). The second uses smaller vectors (200,000 of them at SF=0.1), and the third uses higher-dimensional embeddings (166,666 vectors at SF=1).

## Benchmark Options

| Option       | Default | Description                    |
| ------------ | ------: | ------------------------------ |
| `dimensions` |     128 | Embedding vector dimensionality (1 to 1,048,576; widths above 65,536 currently use the legacy generator); sets the vector count per scale factor |

## Platform Support

Vector Search targets engines with native array / vector operations:

| Platform        | Support      | Notes                                                   |
| --------------- | ------------ | ------------------------------------------------------- |
| DuckDB          | Primary      | Native `array_cosine_similarity` / `array_distance`     |
| PostgreSQL      | Via pgvector | Requires `pgvector` extension                           |
| ClickHouse      | Yes          | Dialect variant uses ClickHouse vector ops              |
| Snowflake       | Yes          | Dialect variant uses Snowflake vector ops               |
| StarRocks       | Yes          | Dialect variant uses StarRocks vector distance fns      |
| Doris           | Yes          | Dialect variant uses Doris array distance fns           |

## Notes

- Synthetic data is reproducible - the same seed produces identical embeddings
  across runs.
- ANN queries reuse kNN SQL but rely on an HNSW (or equivalent) index being
  built during the `load` phase.
- Recall is evaluated against the large-k ground-truth query; compare
  approximate vs. exact results after a run.

## See Also

- [AI Primitives](ai-primitives.md) - SQL-based AI functions on cloud platforms
- [Read Primitives](read-primitives.md) - companion SQL operation coverage
