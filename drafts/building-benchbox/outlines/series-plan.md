# "Building BenchBox" Content Plan

**Concept:** Engineering decisions behind BenchBox: the trade-offs, evaluations, and design choices that shaped the tool (following `STYLE_GUIDE.md` v2.3).
**Audience:** Developers building CLI tools, benchmark maintainers, and BenchBox users inspecting how the harness works.

**Posts:**

Location is the single maintained copy. Publication order is managed in `drafts/PUBLICATION_SCHEDULE.md`.

| # | Title | Location | Key insight |
| --- | --- | --- | --- |
| 1 | Why we deleted Plotly and wrote our own ASCII charts | [Article](../../../blog/2026-02-15-why-we-deleted-plotly.md) | Zero-dep inline ASCII charting beat 10+ plotting libraries for CLI and LLM workflows |
| 2 | BenchBox v0.1.2 changes summary | [Article](../../../blog/2026-02-15-v0-1-2-release-summary.md) | Visualization, DataFrame coverage, platform expansion, reliability updates |
| 3 | BenchBox v0.1.3 release summary | [Article](../../../blog/2026-02-23-v0-1-3-release-summary.md) | ASCII chart completion, driver pinning, bulk loading |
| 4 | BenchBox v0.1.4: release summary | [Article](../../../blog/2026-03-03-v0-1-4-release-summary.md) ([outline](04-v0-1-4-release-summary.md)) | EXPLAIN ANALYZE plan capture, `power_bar` charts, result pipeline accuracy fixes |
| 5 | DuckDB tpch extension vs BenchBox TPCH | [Article](../../../blog/2026-03-03-duckdb-tpch-extension-vs-benchbox.md) | Extension mode for quick in-engine checks vs BenchBox reproducibility controls |
| 6 | Extracting textcharts from BenchBox | [Article](../../../blog/2026-03-10-extracting-textcharts.md) | Extraction exposed hidden coupling and forced cleaner chart APIs |
| 7 | BenchBox v0.1.5 release summary | [Article](../../../blog/2026-03-10-v0-1-5-release-summary.md) | Textcharts extraction, table format loading, mutation testing |
| 8 | BenchBox v0.2.0: Alpha to Beta | [Article](../../../blog/2026-04-01-v0-2-0-release-summary.md) | Cloud platform hardening, on-demand answer downloads, Redshift reliability |
| 9 | BenchBox v0.2.1: MPP wave, vector search, and harmonized scale factors | [Article](../../../blog/2026-04-26-v0-2-1-release-summary.md) | 6 new platforms, Vector Search/FlightData, ClickHouse deployment mode split |
| 10 | One SF, one gigabyte: harmonizing scale factors across BenchBox | [Article](../../../blog/2026-04-26-scale-factor-harmonization.md) | Adjustable benchmarks target ~1 GB at SF 1; spec-locked benchmarks unchanged |
| 11 | What we built on top of SQLGlot | [Archived](../archived/11-what-we-built-on-top-of-sqlglot.md) | Retired 2026-12-27; superseded by published Post 20 (`benchbox-sqlglot` fork) |
| 12 | Splitting approximate analytics across read and write benchmarks | [Article](../../../blog/2026-05-18-sketch-functions-databricks-response.md) | Approximate analytics split across `read_primitives` and `write_primitives` |
| 13 | BenchBox v0.3.0: JoinOrder fix, approximate analytics, and prompt composer | [Article](../../../blog/2026-05-18-v0-3-0-release-overview.md) | `/prompts/`, JoinOrder data-contract fix, approximate/sketch coverage |
| 14 | Reworking JoinOrder around the IMDb 2013 dataset | [Article](../../../blog/2026-05-18-joinorder-imdb-2013-dataset.md) | Full IMDb 2013 JOB dataset at SF 1, 113 queries, manifest-backed data identity |
| 15 | BenchBox v0.4.0: new org, DuckLake, and result provenance | [Article](../../../blog/2026-08-31-v0-4-0-release-overview.md) | Org move, Explorer provenance labels, DuckLake beta |
| 16 | Introducing the BenchBox Results Explorer | [Article](../../../blog/2026-09-15-results-explorer-introduction.md) | Result trust model, DuckDB TPC-H SF 10 walkthrough, submission workflow |
| 17 | How the Results Explorer qualifies comparisons | [Draft](../drafts/17-results-explorer-qualifies-comparisons.md) ([outline](17-results-explorer-qualifies-comparisons.md)) | Separates display, comparison, and ranking; suppresses unsupported winner claims |
| 19 | A 'spezial' new look for the BenchBox project | [Article](../../../blog/2026-10-07-site-redesign.md) | Block-character logo, burgundy and cream palette, site navigation |
| 20 | Why BenchBox ships its own SQLGlot fork | [Article](../../../blog/2026-11-07-why-benchbox-ships-its-own-sqlglot-fork.md) | Bundled SQLGlot fork verified across ten engines after translation bugs shifted answers |
| 21 | BenchBox v0.5.0: one SQL translator, execution engines, and loud tuning failures | [Article](../../../blog/2026-11-06-v0-5-0-release-overview.md) | Bundled SQLGlot, execution-engine provenance, fail-loudly tuning |
| 22 | TPC-DS One-Big-Table: denormalized data modelling | [Article](../../../blog/2026-11-10-tpcds-one-big-table.md) | 90 query templates pinned to TPC-DS answers; 9 recorded incompatible |
| 23 | Three memory checks that measured the wrong thing | [Draft](../drafts/23-memory-checks-that-measured-the-wrong-thing.md) ([outline](23-memory-checks-that-measured-the-wrong-thing.md)) | Runner RSS, host-wide `vm_stat`, and `POLARS_TEMP_DIR` each measured the wrong signal |
| 24 | BenchBox v0.6.0: faster data generation, real TPC-DI, and safer CI/CD | [Article](../../../blog/2026-12-19-v0-6-0-release-overview.md) ([outline](24-v0-6-0-release-overview.md)) | Rust data generation, rebuilt TPC-DI, CI/CD guards, plans, vector search, VARIANT |
| 25 | Moving BenchBox data and query generation to Rust | [Article](../../../blog/2026-12-21-moving-generation-to-benchbox-datagen.md) ([outline](25-moving-generation-to-benchbox-datagen.md)) | Prebuilt Rust `benchbox-datagen` wheels, shared-directory reuse, contract pinning |
| 26 | Rebuilding TPC-DI in BenchBox | [Article](../../../blog/2026-12-22-rebuilding-tpc-di-in-benchbox.md) ([outline](26-rebuilding-tpc-di-in-benchbox.md)) | Java-free TPC-DI beta, historical + incremental ETL, 258-test cross-engine parity |
| 27 | Reading query plans alongside benchmark results | [Article](../../../blog/2026-12-23-reading-query-plans-alongside-benchmark-results.md) ([outline](27-publishing-query-plans-with-benchmark-results.md)) | Off-timer plan capture, `show-plan`, `compare --include-plans`, `plan-history` |
| 28 | Parquet VARIANT benchmark, built on Ramona C. Truta's study | [Draft](../drafts/28-parquet-variant-benchmark.md) ([outline](28-parquet-variant-benchmark.md)) | Held for v0.6.1 until SF 1+ measurements exist; oracle-checked `semi_structured` suite |
| 29 | BenchBox v0.6.1: faster data, in the layout you need | [Outline](29-v0-6-1-release-overview.md) | Direct Parquet, Delta and Iceberg output with less disk space; sorted, split and partitioned files in one command (requires 0.6.1) |
| 30 | Generating sorted and split Parquet, Delta, and Iceberg | [Draft](../drafts/30-generating-sorted-and-split-parquet-delta-and-iceberg.md) ([outline](30-generating-sorted-and-split-parquet-delta-and-iceberg.md)) | Direct Parquet, Delta, and Iceberg in Rust; parallel sorting, one faster Parquet writer, and split-file generation (`requires_release: 0.6.1`) |

*Post number 18 is intentionally unused. Backlog unnumbered idea: DataFrame benchmarking: translating SQL to Polars/Pandas.*
