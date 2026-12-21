# Outline: Benchmarking vector search: recall, latency, and scale

[Draft](../drafts/08-duckdb-vector-recall-latency.md)

**Audience:** Data engineers and analytics practitioners evaluating vector search inside an analytical database (specifically DuckDB + VSS).
**Format:** BenchBox in Action, post 8 (`technical-challenge`, ~1,000-1,200 words).
**Requires release:** 0.6.0.
**Thesis:** A synthetic vector search benchmark does not judge embedding quality; its real value is verifying whether an approximate index (HNSW) actually fired, measuring recall@10 alongside latency, testing filters and embedding widths honestly, and catching engine-upgrade regressions.

## Sections

1. **What a vector search benchmark is (and is not) useful for:** Four concrete engineering questions it answers (exact vs indexed break-even, recall vs latency trade-off, metadata filtering and embedding width effects, upgrade regression checks) and clear bounds (not embedding relevance or concurrent serving throughput).
2. **Three terms defined up front:** Exact kNN search, HNSW (Hierarchical Navigable Small World, defined before repeated use), and `recall@10`.
3. **What BenchBox's `vector_search` workload tests:** Six-query table (Q1-Q6) mapping each query to the engineering question it isolates.
4. **Run it and confirm the index fired:** BenchBox 0.6.0 CLI command (`benchbox[duckdb]` + `INSTALL vss`), what `benchmark.vector_search` records (`HNSW_INDEX_SCAN`, `recall_at_10`, latency/QPS, and why `benchmark.vector_search` may be absent entirely when Q5 is skipped rather than reporting zero recall). Clearly label the worked trace adjacent to the command as a documented historical 0.4.2 run (10,000 vectors vs 19,865 in 0.6.0 at SF 0.01 and width 64).
5. **Four practical experiments:**
   - Recall floor before latency + index build break-even rule (grounded in the documented 0.4.2 trace, not presented as fresh 0.6.0 output; three samples of one probe support no speed claim; break-even is a hypothetical).
   - Metadata filtering (`Q1` vs `Q3`).
   - Width-aware sizing table (`tables.vectors.rows` across 64 to 1,536 dimensions at SF 0.01/0.1/1; modeled, not equal, byte volumes; 24.4x row-count ratio at 64 vs 1,536).
   - Engine upgrade regression check (`benchbox compare` exits 3/4/1; Q5 revision and verified-operator check before comparing; separate `recall_at_10` tolerance).
6. **Sources:** Site Vector Search benchmark guide, DuckDB VSS docs, PRs `#5054` and `#5021`.
