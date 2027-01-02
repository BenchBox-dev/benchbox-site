# "Reading Less Data" Content Plan

**Concept:** What makes a query read less data, and when reading less still gives the answer you need (following `STYLE_GUIDE.md` v2.3).
**Audience:** Data engineers who want faster or cheaper queries, and need to know what each technique costs.

**Posts:**

Location is the single maintained copy. Publication order is managed in `drafts/PUBLICATION_SCHEDULE.md`.

| # | Title | Location | Key insight |
| --- | --- | --- | --- |
| 1 | LIMIT is not sampling: what you save and what you lose | [Draft](../drafts/01-limit-is-not-sampling.md) ([outline](01-limit-is-not-sampling.md)) | Returning fewer rows, reading less data, paying less, and getting typical rows are four different outcomes (requires 0.6.1) |
| 2 | Two top 100 queries, one operator, 24 times the reading | [Draft](../drafts/02-two-top-100-queries.md) ([outline](02-two-top-100-queries.md)) | The same `TOP_N` operator read 4.1% or 100% of a table depending on physical storage order (requires 0.6.1) |
| 3 | Benchmarking vector search: recall, latency, and scale | [Draft](../drafts/03-duckdb-vector-recall-latency.md) ([outline](03-duckdb-vector-recall-latency.md)) | Default DuckDB HNSW stayed fast while mean recall@10 fell from 0.60 to 0.05 across 10K-1M synthetic vectors (requires 0.6.1) |
| 4 | Sort, split or partition: what speeds up queries? | [Draft](../drafts/04-sort-split-or-partition.md) ([outline](04-sort-split-or-partition.md)) | Sorting by date made 8 of 22 queries faster and 4 slower at SF 10, while the total barely moved (requires 0.6.1) |
