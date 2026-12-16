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
| Q5 | Approximate cosine top 10 with DuckDB's HNSW index |
| Q6 | Top 20 by cosine similarity within three categories |

<span id="notes"></span>

Q1–Q5 use probe 1 and Q6 uses probe 2. On unit vectors, cosine and L2 give
essentially the same ranking. Q2 measures the cost of a different operator.
Q4 requests a larger exact result; it is not the reference for Q5.

## Measuring approximate search on DuckDB

To run Q5, install the [DuckDB VSS extension](https://duckdb.org/docs/stable/core_extensions/vss.html)
once for the DuckDB version and user that run BenchBox. In that DuckDB session, run:

```sql
INSTALL vss;
```

BenchBox does not install extensions for this workload. It loads VSS, obtains
the exact top 10 from the original table with Q1, and builds a cosine HNSW
index on a temporary copy of the IDs and embeddings. Allow memory for that
copy and the index. Neither setup nor the reference search counts toward Q5
latency. The index does not persist in the database.

BenchBox checks the plan for `HNSW_INDEX_SCAN`. Without VSS or that operator,
Q5 is skipped, not timed as a scan. A dry run shows the candidate SQL, but
does not prepare its temporary table or probe, verify the plan or measure recall.

In result bundles from schema 2.13, `benchmark.vector_search` reports:

- `recall_at_10`: the fraction of the ten exact IDs that Q5 returned, averaged
  over successful measurements. Seven matching IDs means 0.7, regardless of order.
- `latency_ms`: p50, p95 and p99 for those measurements.
- `queries_per_second`: measured calls divided by their total execution time in seconds.
- `measurements`, `probe_id`, `query_id` and `operator`: the sample count and
  the search these numbers describe.

This is a serial rate for repeated searches with **one probe**, not concurrent
serving throughput. A single measurement cannot characterize tail latency.
Earlier versions repeated Q1 for Q5, so their Q5 timings are not comparable.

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

DuckDB is the reference platform for the end-to-end examples above. BenchBox
also renders dialect-specific SQL for engines such as PostgreSQL (using
`pgvector`), ClickHouse, Snowflake, StarRocks, and Doris. A SQL rendering alone
does not establish that a platform can create the schema, load the embeddings,
and run all six queries. For known restrictions, see the
[compatibility matrix](../compat/capability-matrix.md).

BenchBox refuses Vector Search runs on BigQuery, DataFusion SQL, QuestDB,
Redshift, SQLite and Snowflake. BigQuery cannot load repeated vector fields
from CSV, and Snowflake cannot `COPY INTO` a `VECTOR` column directly.
StarRocks versions before 3.4 skip Q2 because they lack `l2_distance`.
Only DuckDB with VSS can provide the indexed Q5 measurement.

## See Also

- [AI Primitives](ai-primitives.md) - SQL-based AI functions on cloud platforms
- [Read Primitives](read-primitives.md) - companion SQL operation coverage
