# Outline: Benchmarking vector search: recall, latency, and scale

[Article](../../../blog/2027-01-12-benchmarking-vector-search.md)

**Audience:** Data engineers and analytics practitioners evaluating vector search inside DuckDB + VSS.
**Format:** BenchBox in Action, post 8 (`technical-challenge`, ~1,200-1,400 words).
**Release gate:** `requires_release: 0.6.1`. Met: 0.6.1 contains core PRs #5225 (100-probe recall and setup time) and #5317 (`platform_optimizations.hnsw_settings`). On 2026-12-31 the draft's commands, at all four sizes, and the tuning guide's DuckDB example ran on the released wheel with DuckDB 2.0.1. Single-run recall@10 was 0.62, 0.32, 0.21 and 0.04, against published medians of 0.60, 0.31, 0.21 and 0.05. The DuckDB 1.5.5 to 2.0.1 checks again passed on recall and failed on latency. The published figures stay: the recheck was one run per size on a busy machine.
**Thesis:** An approximate index can stay fast while its answers deteriorate. From 10,000 to 1,000,000 synthetic vectors on DuckDB with default HNSW settings, `Q5` stayed faster than `Q1` while mean `recall@10` fell from 0.60 to 0.05, so check recall first, then latency, then build break-even.
**Evidence:** Measured tables in [Vector Search](../../../docs/benchmarks/vector-search.md); keep synthetic data, default settings, and single-host limits explicit. Direct tuning readers to [Tune the Vector Search Index](../../../docs/benchmarks/vector-search-tuning.md).

## Follow the drafted structure

1. **Define exact `Q1`, indexed `Q5`, and `recall@10`.**
2. **Show latency and recall across four sizes** with `vector_recall_by_size.png` and one link to the tuning guide.
3. **Give the reproducible 0.6.1+ CLI command** and explain `operator: HNSW_INDEX_SCAN`, `recall_at_10`, `min_recall_at_10`, and setup timing.
4. **Apply three operational checks:** recall floor before break-even, `tables.vectors.rows` across embedding widths (`vector_width_rows.png`), and separate recall/latency upgrade gates (DuckDB 1.5.5 vs 2.0.1 at 10K and 1M).
5. **State synthetic-data and single-query limits** and link primary docs.
