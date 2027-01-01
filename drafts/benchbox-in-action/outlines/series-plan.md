# "BenchBox in Action" Content Plan

**Concept:** Evidence-backed benchmarking investigations using BenchBox's CLI and analysis tools, following `STYLE_GUIDE.md` v2.3 (1,100-2,000 words, neutral on platforms, reproducible commands and receipts).
**Audience:** Data engineers and benchmark authors evaluating query engines, execution modes, and measurement methodology.

**Posts:**

Location is the single maintained copy. Publication order is managed in `drafts/PUBLICATION_SCHEDULE.md`.

| # | Title | Location | Methodology insight |
| --- | --- | --- | --- |
| 1 | BenchBox in action: discovering the SQL vs DataFrame optimization gap | [Article](../../../blog/2026-02-05-datafusion-sql-vs-dataframe.md) | Same engine, different interfaces; 9.4x gap reveals decorrelation architecture |
| 2 | Compare vector search on DuckDB and PostgreSQL | [Outline](02-vector-search-recall-latency.md) | Paired recall-latency comparison on DuckDB VSS and PostgreSQL pgvector with matched recall@10 and verified HNSW plans (requires 0.6.1) |
| 3 | Scale factor effects on query rankings | Idea, no file yet | Query rankings change across scale factors |
| 4 | Cloud vs embedded cost-per-query | Idea, no file yet | Comparing TPC-H cost on cloud warehouses vs local DuckDB |
| 5 | Tuned vs untuned benchmarking | Idea, no file yet | Measuring platform-specific tuning impact |
| 6 | DataFrame translation challenges | Idea, no file yet | Where DataFrame implementations diverge from SQL semantics |
| 7 | Why one min/max query replaced our platform branch | [Draft](../drafts/06-platform-specific-optimization-patterns.md) ([outline](06-platform-specific-optimization-patterns.md)) | Dead platform branch caught on retest; `min != max` won 16/16 real TPC-DS and 23/24 synthetic tests and cut Q16/Q94/Q95 by 8-51% |
| 8 | Benchmarking vector search: recall, latency, and scale | [Draft](../drafts/08-duckdb-vector-recall-latency.md) ([outline](08-duckdb-vector-recall-latency.md)) | Default DuckDB HNSW stayed fast while mean recall@10 fell from 0.60 to 0.05 across 10K-1M synthetic vectors (requires 0.6.1) |
| 9 | Did the database drop the weaker WHERE filter? | [Article](../../../blog/2026-12-24-did-the-database-drop-the-weaker-where-filter.md) ([outline](09-where-filter-simplification.md)) | Matching counts, remaining predicates, and avoided scans are distinct observations in paired WHERE runs |
| 10 | Validating data platforms in CI/CD with BenchBox | [Article](../../../blog/2026-12-26-validating-data-platforms-in-ci-cd-with-benchbox.md) ([outline](10-ci-cd-data-platform-validation.md)) | Scheduled CI/CD monitoring of data platforms across time and versions with persisted result history, plan history, and upgrade gates |
| 11 | LIMIT is not sampling: what you save and what you lose | [Draft](../drafts/11-limit-is-not-sampling.md) ([outline](11-limit-is-not-sampling.md)) | Returning fewer rows, reading less data, paying less, and getting typical rows are four different outcomes (requires 0.6.1) |
| 12 | Two top 100 queries, one operator, 24 times the reading | [Draft](../drafts/12-two-top-100-queries.md) ([outline](12-two-top-100-queries.md)) | The same `TOP_N` operator read 4.1% or 100% of a table depending on physical storage order (requires 0.6.1) |
| 13 | Sort, split or partition: what speeds up queries? | [Draft](../drafts/13-sort-split-or-partition.md) ([outline](13-sort-split-or-partition.md)) | Sorting by date made 8 of 22 queries faster and 4 slower at SF 10, while the total barely moved (requires 0.6.1) |
