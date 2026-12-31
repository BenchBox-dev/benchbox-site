# "Designing New Benchmarks" Content Plan

**Concept:** Choices about what a BenchBox benchmark covers and how large it is (following `STYLE_GUIDE.md` v2.3).
**Audience:** Benchmark authors, and BenchBox users deciding which benchmark answers their question.

**Posts:**

Location is the single maintained copy. Publication order is managed in `drafts/PUBLICATION_SCHEDULE.md`.

| # | Title | Location | Key insight |
| --- | --- | --- | --- |
| 1 | One SF, one gigabyte: harmonizing scale factors across BenchBox | [Article](../../../blog/2026-04-26-scale-factor-harmonization.md) | Adjustable benchmarks target ~1 GB at SF 1; spec-locked benchmarks unchanged |
| 2 | Splitting approximate analytics across BenchBox read and write benchmarks | [Article](../../../blog/2026-05-18-sketch-functions-databricks-response.md) | Approximate analytics split across `read_primitives` and `write_primitives` |
| 3 | Parquet VARIANT benchmark, built on Ramona C. Truta's study | [Draft](../drafts/03-parquet-variant-benchmark.md) ([outline](03-parquet-variant-benchmark.md)) | Held for v0.6.1 until SF 1+ measurements exist; oracle-checked `semi_structured` suite |

*Idea without a file: DataFrame benchmarking, translating SQL to Polars/Pandas.*
