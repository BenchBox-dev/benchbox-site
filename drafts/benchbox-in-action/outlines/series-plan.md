# "BenchBox in Action" Content Plan

**Concept:** Evidence-backed benchmarking investigations using BenchBox's CLI and analysis tools, following `STYLE_GUIDE.md` v2.3 (1,100-2,000 words, neutral on platforms, reproducible commands and receipts).
**Audience:** Data engineers and benchmark authors evaluating query engines, execution modes, and measurement methodology.

**Posts:**

Location is the single maintained copy. Publication order is managed in `drafts/PUBLICATION_SCHEDULE.md`.

| # | Title | Location | Methodology insight |
| --- | --- | --- | --- |
| 1 | BenchBox in action: discovering the SQL vs DataFrame optimization gap | [Article](../../../blog/2026-02-05-datafusion-sql-vs-dataframe.md) | Same engine, different interfaces; 9.4x gap reveals decorrelation architecture |
| 2 | Compare vector search on DuckDB and PostgreSQL | [Outline](02-vector-search-recall-latency.md) | ANN latencies require matched recall@10 and verified HNSW plans (reframed on `next` for 0.6.1) |
| 3 | Scale factor effects on query rankings | Idea, no file yet | Query rankings change across scale factors |
| 4 | Cloud vs embedded cost-per-query | Idea, no file yet | Comparing TPC-H cost on cloud warehouses vs local DuckDB |
| 5 | Tuned vs untuned benchmarking | Idea, no file yet | Measuring platform-specific tuning impact |
| 6 | DataFrame translation challenges | Idea, no file yet | Where DataFrame implementations diverge from SQL semantics |
| 7 | Why one min/max query replaced our platform branch | [Draft](../drafts/06-platform-specific-optimization-patterns.md) ([outline](06-platform-specific-optimization-patterns.md)) | Dead platform branch caught on retest; `min != max` won 16/16 real TPC-DS and 23/24 synthetic tests and cut Q16/Q94/Q95 by 8-51% |
| 8 | Benchmarking vector search: recall, latency, and scale | [Draft](../drafts/08-duckdb-vector-recall-latency.md) ([outline](08-duckdb-vector-recall-latency.md)) | How HNSW recall and latency behave across dataset sizes on DuckDB (`0.6.1` rework on `next`) |
| 9 | Did the database drop the weaker WHERE filter? | [Article](../../../blog/2026-12-24-did-the-database-drop-the-weaker-where-filter.md) ([outline](09-where-filter-simplification.md)) | Matching counts, remaining predicates, and avoided scans are distinct observations in paired WHERE runs |
| 10 | Validating data platforms in CI/CD with BenchBox | [Article](../../../blog/2026-12-26-validating-data-platforms-in-ci-cd-with-benchbox.md) ([outline](10-ci-cd-data-platform-validation.md)) | Scheduled CI/CD monitoring of data platforms across time and versions with persisted result history, plan history, and upgrade gates |
