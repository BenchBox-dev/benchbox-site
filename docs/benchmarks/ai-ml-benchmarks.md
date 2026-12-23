---
tags: [advanced, reference, ai-ml]
---

# AI & ML Benchmarks

Benchmarks for AI / ML workloads that modern cloud databases increasingly handle natively - currently vector similarity search, with SQL-based AI functions covered under Primitives.

## Why AI/ML Benchmarks?

Analytical databases can retrieve similar vectors and filter them by metadata
in the same SQL query. BenchBox uses reproducible synthetic embeddings so you
can compare that retrieval work without an external embedding service.

## AI/ML Benchmarks in BenchBox

| Benchmark | Focus | Reference platform |
| --- | --- | --- |
| **Vector Search** | Exact and filtered kNN over synthetic embeddings | DuckDB |

On DuckDB with VSS or PostgreSQL with `pgvector`, Q5 compares an indexed search
against the exact top 10 and reports recall alongside latency. See the benchmark page for the
[measurement limits](vector-search.md#measuring-approximate-search-on-duckdb).

Synthetic embeddings are generated locally with a fixed seed, so there is no per-query API cost regardless of scale.

## Included Benchmarks

- [Vector Search Benchmark](vector-search.md)

> [!NOTE]
> **AI Primitives** - SQL-based AI functions (Snowflake Cortex, BigQuery ML,
> Databricks AI) - is a related but distinct workload registered under
> ``Primitives`` in the benchmark registry. See
> [BenchBox Primitives](benchbox-primitives.md) for coverage.

## See Also

- [BenchBox Primitives](benchbox-primitives.md) - Core SQL operation primitives (includes AI Primitives)
- [BenchBox Experimental](benchbox-experimental.md) - Other emerging benchmarks
