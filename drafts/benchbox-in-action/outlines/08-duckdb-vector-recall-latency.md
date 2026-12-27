# Outline: Benchmarking vector search: recall, latency, and scale

[Draft](../drafts/08-duckdb-vector-recall-latency.md)

**Audience:** Data engineers and analytics practitioners evaluating vector search inside an analytical database (specifically DuckDB + VSS).
**Format:** BenchBox in Action, post 8 (`technical-challenge`, ~1,300-1,500 words).
**Requires release:** the first release after 0.6.0. BenchBox 0.6.0 scores recall for one probe and does not record index setup time. The draft carries `requires_release: 0.6.1`; confirm the number when the release is cut.
**Thesis:** An index can stay fast while its answers get worse. From 10,000 to 1,000,000 synthetic vectors, `Q5` stayed faster than `Q1` while mean recall@10 fell from 0.60 to 0.05, so check recall before latency and before break-even.
**Evidence:** The measured tables in [Vector Search](../../../docs/benchmarks/vector-search.md) are the source for numbers. Keep their limits beside them: synthetic data, default index settings, one machine. The one exception is the short `ef_search` passage, which uses development measurements from a temporary script. Label them as such, and do not compare their latencies with the measured tables.

## Sections

1. **What the benchmark can answer:** Four engineering questions, and clear bounds (not embedding relevance, authorization or concurrent throughput).
2. **Three terms defined up front:** Exact kNN search, HNSW and `recall@10`.
3. **What the benchmark runs:** Six-query table. `Q5` runs on DuckDB with VSS and PostgreSQL with pgvector; the post measures DuckDB only. A short note covers metadata filtering (`Q1` vs `Q3`), exact search only.
4. **Main finding:** Latency and recall at four sizes, the chart, the run conditions, and why the result does not predict recall on real embeddings. One short passage explains that more search effort buys recall and costs latency (noting the pre-PR development `ef_search` figures came from a temporary script), then points readers to `platform_optimizations.hnsw_settings` (core PR #5317) and `docs/benchmarks/vector-search-tuning.md` to sweep `ef_search`, `m`, and `ef_construction` through `benchbox run --tuning`.
5. **Run it and confirm the index was used:** The command for the smallest size, then `operator`, mean and lowest recall, setup time and latency. A skipped `Q5` means unknown recall, not zero.
6. **Three ways to use the numbers:**
   - Recall floor, then break-even from measured setup cost. Break-even means little when recall misses the floor.
   - Row counts across widths (`tables.vectors.rows`; modeled, not equal, byte volumes).
   - Upgrade check with separate recall and timing commands. DuckDB 1.5.5 against 2.0.1 is an example of the method: 2.0.1 was slower on several queries at 10,000 vectors and 16% to 28% faster on the exact queries at 1,000,000. `Q5` was not part of the larger test, and the 1,000,000-vector runs used commit `88620e0ecc`, ten threads, and separate database files per DuckDB version.
7. **Limits and sources.**
