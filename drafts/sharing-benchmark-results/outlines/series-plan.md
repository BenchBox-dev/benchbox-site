# "Sharing Benchmark Results" Content Plan

**Concept:** What a shared benchmark result has to record before a reader can rely on it, when two results can be compared, and which measurements turned out to be wrong (following `STYLE_GUIDE.md` v2.3).
**Audience:** Readers of published BenchBox results, and engineers who measure database performance themselves.

**Posts:**

Location is the single maintained copy. Publication order is managed in `drafts/PUBLICATION_SCHEDULE.md`.

| # | Title | Location | Key insight |
| --- | --- | --- | --- |
| 1 | Introducing the BenchBox Results Explorer | [Article](../../../blog/2026-09-15-results-explorer-introduction.md) | Result trust model, DuckDB TPC-H SF 10 walkthrough, submission workflow |
| 2 | Reading query plans alongside benchmark results | [Article](../../../blog/2026-12-23-reading-query-plans-alongside-benchmark-results.md) | Off-timer plan capture, `show-plan`, `compare --include-plans`, `plan-history` |
| 3 | How the Results Explorer qualifies comparisons | [Draft](../drafts/03-results-explorer-qualifies-comparisons.md) ([outline](03-results-explorer-qualifies-comparisons.md)) | Separates display, comparison, and ranking; suppresses unsupported winner claims |
| 4 | Three memory checks that measured the wrong thing | [Draft](../drafts/04-memory-checks-that-measured-the-wrong-thing.md) ([outline](04-memory-checks-that-measured-the-wrong-thing.md)) | Runner RSS, host-wide `vm_stat`, and `POLARS_TEMP_DIR` each measured the wrong signal |
