---
blogpost: true
date: December 19, 2026
author: Joe Harris
series: benchbox-0.5-to-0.6-releases
post_number: 2
requires_release: 0.6.0
type: release-notes
tags: benchbox, release, datagen, rust, tpc-di, ci-cd, semi-structured, methodology
meta_description: "BenchBox v0.6.0 brings fast Rust data generation, real TPC-DI on three engines, safer CI/CD automation with typed exit codes and timeouts, and query plans."
---

# BenchBox v0.6.0: faster data generation, real TPC-DI, and safer CI/CD automation

> Spend less time setting up benchmarks and more time understanding why queries run the way they do.

**TL;DR**: BenchBox v0.6.0 ships built-in Rust data generation (`benchbox-datagen`), a rebuilt beta TPC-DI extract-transform-load (ETL) workload across three engines, safer CI/CD gates (`--timeout`, `results validate`, typed exit codes, and spend opt-ins), and query plan inspection across the CLI, Results Explorer, and Model Context Protocol (MCP). It also adds paired `WHERE` filter checks, verified DuckDB vector search, and an experimental Parquet VARIANT workload.

---

![BenchBox v0.6.0 overview across four areas: built-in Rust data generation, beta TPC-DI on three engines, safer CI/CD gates with typed exit codes, and query plan capture alongside WHERE and vector checks.](./images/v060_release_overview_hero.png)

## Highlights at a glance

| What's new | What you can do with it |
| --- | --- |
| **Built-in Rust data generation** | Generate TPC-H, TPC-DS, TPC-DI, and synthetic datasets on supported wheel platforms without managing a C compiler or Java 8 |
| **Rebuilt TPC-DI (beta)** | Benchmark real ETL integration (historical load, two incremental updates, and a 258-test audit) on DuckDB, DataFusion, and ClickHouse Local |
| **Query plans next to timings** | Capture plans outside the query timer with `--capture-plans` and inspect them in the CLI, Results Explorer, or MCP |
| **Safer automated runs** | Cap stalled jobs with `--timeout`, validate bundles with `benchbox results validate`, gate regressions with typed exit codes, and require opt-ins for cloud spend |
| **Paired `WHERE` filter checks** | Test whether your database drops redundant dashboard filters and avoids unnecessary table scans |
| **Verified Vector Search** | Compare embedding widths at matched data sizes and check DuckDB Hierarchical Navigable Small World (HNSW) `recall@10` alongside latency |
| **Parquet VARIANT (experimental)** | Compare shredding layouts, codecs, row-group sizes, and storage modes on DuckDB 2.x (plus Spark 4 and DataFusion 56.0.0 via Python `read_external()`) |

## Fast, zero-setup data generation

Installing BenchBox v0.6.0 now includes `benchbox-datagen` (`>=0.4.5,<0.5`), a Rust library with prebuilt Python wheels for eight macOS, Linux, and Windows targets. It is the default generator for most supported workloads where a wheel is available.

Datasets that previously took minutes or gigabytes of memory in Python now generate in seconds at scale factor (SF) 1 on hosted Linux, and delimited TPC-H and TPC-DS outputs match the reference TPC tools byte for byte at tested scales. The official TPC-DI generator, DIGen, requires Java 8; `benchbox-datagen` reproduces its source tree without Java or a separate TPC download. Cached datasets stay valid across patch updates whenever a benchmark's registered output contract does not change, and unsupported options fail by name instead of falling back silently.

## Real TPC-DI data integration on three engines

TPC-DI tests whether an engine can load a warehouse from raw source files, apply two incremental updates, and pass a 258-test automated audit. BenchBox's earlier TPC-DI timed synthetic read queries on pre-built tables, so v0.6.0 withdraws those 33 results and replaces them with the specification's workload.

The beta runs on **DuckDB**, **DataFusion**, and **ClickHouse Local**. Before running standard scales (3, 5, 10, or 100), deterministic subscales at `0.01`, `0.1`, and `1` let you run the full audit locally for fast iteration without building a full SF 3 warehouse. BenchBox TPC-DI results are derived from TPC-DI and are not audited TPC results. See the [TPC-DI benchmark guide](../benchmarks/tpc-di.md).

## See why a query ran fast or slow

A timing tells you how long a query took; a query plan shows how the engine planned it. Add `--capture-plans` to collect static `EXPLAIN` plans outside the query timer (observed median whole-command overhead of +1.62% on TPC-H and +2.06% on TPC-DS across three paired hosted-Linux DuckDB SF 1 multi-phase runs using power-only plan capture, with recorded query times untouched).

Published results in the [Results Explorer](https://benchbox.dev/results/) can now display captured plans beside timings, and AI agents can query them through MCP's `get_query_plan` tool. Compare logical plan structure across runs with fingerprints, and inspect physical operator details in the Explorer or JSON export when checking scan methods or join algorithms.

![Live Results Explorer Execution plans panel for a published DuckDB TPC-H SF 1 run, showing Q1's operator tree, physical operators, and SHA-256 plan fingerprint.](./images/v060_query_plans_explorer_hero.png)

## Three targeted analytical workloads

v0.6.0 adds focused workloads for three common production questions:

- **Paired `WHERE` filter checks (`read_primitives`).** Forty-six catalog predicate-simplification challenges and paired width generators test whether a database simplifies stacked dashboard filters. Run with `--benchmark-option paired=true --capture-plans --analyze-plans` to compare answers, surviving predicates, and rows scanned. See [Investigating WHERE clause simplification](../benchmarks/where-simplification.md).
- **Verified DuckDB Vector Search.** Vector Search sizes the `vectors` table by modeled data volume so comparing 64-dimensional and 1,536-dimensional embeddings tests matched dataset sizes. On DuckDB, Q5 reports approximate search latency and `recall@10` only when the plan confirms an `HNSW_INDEX_SCAN`. See the [Vector Search benchmark guide](../benchmarks/vector-search.md).
- **Parquet VARIANT vs JSON vs structs (`semi_structured`, experimental).** Inspired by Ramona C. Truta's Parquet VARIANT study (independent work, not reviewed or endorsed by Truta), this experimental benchmark runs on DuckDB 2.x to compare unshredded, envelope, deep, and mixed VARIANT layouts against plain JSON text and structs with oracle-checked answers. Spark 4 and DataFusion (via the optional `datafusion-variant` binding on DataFusion 56.0.0 for single-file layouts; mixed multi-file layout is unsupported there) can read the same Parquet files via Python `read_external()`. See the [semi-structured benchmark guide](../benchmarks/semi-structured.md).

## Broader workloads, current engines, and safer CI runs

- **More complete platform coverage:** Polars, DataFusion, and ClickHouse Local add TPC-H throughput and refresh functions; CedarDB gains TPC-H refresh and TPC-DS maintenance; ClickHouse tuning files support native `clickhouse_settings` and `clickhouse_query_settings` (failing if a setting cannot apply) and `GROUP BY ALL` queries keep query settings (`benchbox-sqlglot` 30.40.0.9).
- **Current engine versions:** Tested defaults move to DuckDB 2.0.1, Polars 2.1.0, DataFusion 55.0.0 (56.0.0 for the optional VARIANT binding), `chdb` 4.5.0+, ClickHouse Server 26.8 LTS, Trino 484, and StarRocks 4.1.8.
- **Safer automation and CI:** `--timeout SECONDS` stops stalled runs or data generation cleanly (exits `124` and writes a partial `TIMED_OUT` record). `benchbox results validate --json` checks result bundles (exit `5`), and `benchbox compare` uses typed exit codes (`3` for a performance regression or missing/failed baseline query under `--fail-on-regression`, `4` for incomparable runs, `1` for errors). Unattended runs require explicit opt-ins for billable cloud platforms, driver auto-installs, hosted submissions, and default `maintainer-run` labels (exiting `6` if omitted).
- **Spec-faithful official mode:** `--official` runs the full qualification, cold power, and throughput sequence seeded from the load end time, and refuses explicit `--seed`, `--iterations`, and nonzero warm-ups.

## Before you upgrade from 0.5.x

- **Removed deprecated flags and timeout helpers:** Switch to `--platform name:mode`, `compute_resource`, `compute_size`, `--execution-engine`, and `--timeout SECONDS` / `execution.timeout_seconds`. Deprecated CLI flags error with the replacement name, old `benchbox.utils` timeout helpers are removed, and old timeout config keys warn and are ignored.
- **Retired legacy generators:** TPC-DI (Python generator), Vector Search (NumPy generator), and `tpcds_obt` (`dsdgen`+DuckDB build) refuse `--datagen-backend legacy`. Drop `benchbox[tpcdi]` and any sorting, partitioning, or clustering options for TPC-DI, and regenerate TPC-DI data.
- **Baselines to rerun:** Refresh 0.5.x baselines before comparing against 0.6.0 for SSB, non-moderate TPC-H Skew, TPC-Havoc Q6 and Q19, Read Primitives, ClickBench, Vector Search, TPC-DS OBT, ClickHouse, and DataFusion. Cold and warm results are no longer mixed by `compare`.
- **DuckDB 2.x databases:** DuckDB 1.x cannot open database files written by DuckDB 2.x; use a separate `--output` directory when testing both versions.
- **Result schema 2.14:** Result bundles move from schema 2.4 to 2.14 (with a published JSON Schema for bundle v2). See the [v0.6.0 CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.0/CHANGELOG.md) for every migration detail.

## Try it

```bash
# Install with the DuckDB extra and confirm your version
pip install "benchbox[duckdb]==0.6.0"
benchbox --version

# Check whether DuckDB simplifies stacked WHERE filters
benchbox run --platform duckdb --benchmark read_primitives \
  --scale 0.01 --seed 42 --iterations 2 --non-interactive \
  --queries optimizer_simplify_redundant_lower,optimizer_simplify_impossible_range \
  --benchmark-option paired=true --capture-plans --analyze-plans

# Run a quick local TPC-DI subscale check (no Java needed)
benchbox run --platform duckdb --benchmark tpcdi --scale 0.01 \
  --phases generate,load,power \
  --platform-option allow_third_party_extensions=true

# Validate saved result bundles
benchbox results validate ./benchmark_runs/results --json
```

Thanks to **Albert T. Wong** for the engine upgrades, StarRocks tuned templates, Presto load fix, and ClickBench Q43 report. **Andrew Lamb**, **Kevin Liu**, `clflushopt`, and the other [`tpcgen-rs`](https://github.com/datafusion-contrib/tpcgen-rs) contributors built the Rust foundation behind `benchbox-datagen`. **Phil Eaton** and **Ramona C. Truta** inspired the `WHERE` simplification and experimental `semi_structured` workloads (Truta did not review or endorse BenchBox's benchmark). **Shannon Barrow**, **Mimoune Djouallah**, and the contributors to the shared TPC-DI audit SQL made the rebuilt TPC-DI workload possible. See the [v0.6.0 CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.0/CHANGELOG.md#thanks) for full acknowledgements, including SQLGlot, `datafusion-variant`, and ClickBench.

Companion posts cover [moving generation to Rust](2026-12-21-moving-generation-to-benchbox-datagen.md), [rebuilding TPC-DI](2026-12-22-rebuilding-tpc-di-in-benchbox.md), [reading query plans](2026-12-23-reading-query-plans-alongside-benchmark-results.md), vector search recall and latency, [`WHERE` filter simplification](2026-12-24-did-the-database-drop-the-weaker-where-filter.md), and [validating data platforms in CI/CD](2026-12-26-validating-data-platforms-in-ci-cd-with-benchbox.md). If you run into an upgrade snag or want to share feedback, [open an issue](https://github.com/BenchBox-dev/BenchBox/issues).

## Sources

- [BenchBox v0.6.0 CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.0/CHANGELOG.md)
- [TPC-DI benchmark guide](../benchmarks/tpc-di.md)
- [Semi-structured Parquet VARIANT guide](../benchmarks/semi-structured.md)
- [Investigating WHERE clause simplification](../benchmarks/where-simplification.md)
- [Vector Search benchmark guide](../benchmarks/vector-search.md)
- [CI Performance Regression Guide](../guides/ci-performance-regression.md)
