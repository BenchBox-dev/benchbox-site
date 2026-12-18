---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: building-benchbox
post_number: 24
requires_release: 0.6.0
type: release-notes
tags: benchbox, release, datagen, rust, tpc-di, ci-cd, semi-structured, methodology
meta_description: "BenchBox v0.6.0 brings fast Rust data generation, real TPC-DI on three engines, safer CI/CD automation with typed exit codes and timeouts, and query plans."
---

# BenchBox v0.6.0: faster data generation, real TPC-DI, and safer CI/CD automation

> Spend less time setting up benchmarks and more time understanding why queries run the way they do.

**TL;DR**: BenchBox v0.6.0 bundles Rust-powered data generation out of the box (no compiler or Java required), ships a rebuilt TPC-DI workload that runs the real ETL and audit on DuckDB, DataFusion, and ClickHouse Local, and makes CI/CD benchmark gates safer with distinct exit codes, run timeouts, built-in result validation, and explicit cloud-spend opt-ins. It also adds captured query plans in the Results Explorer and MCP, an experimental Parquet VARIANT benchmark, stacked `WHERE` filter simplification checks, and verified DuckDB vector search.

---

![BenchBox v0.6.0 at a glance across four areas: built-in Rust data generation with prebuilt wheels for 8 platforms (2.4 to 4.7 s SF 1 TPC-H and TPC-DS, 3.6x faster TPC-DI SF 3 vs DIGen, cache-safe contracts), rebuilt beta TPC-DI with 258 automated audit tests across DuckDB, DataFusion, and ClickHouse Local plus laptop subscales, safer CI/CD automation with typed exit codes 0, 3, 4, 5, 6, and 124, and query plan capture alongside 46 WHERE probes and verified DuckDB HNSW recall@10.](../images/v060_release_overview_hero.png)

## Highlights at a glance

| What's new | What you can do with it |
| --- | --- |
| **Built-in Rust data generation** | Generate TPC-H, TPC-DS, TPC-DI, and synthetic datasets in seconds with `pip install benchbox`, with no C compiler or Java 8 setup |
| **Rebuilt TPC-DI (beta)** | Benchmark real data integration (historical load, incremental updates, and a 258-test audit) on DuckDB, DataFusion, and ClickHouse Local, with fast laptop subscales |
| **Query plans next to timings** | Run `--capture-plans` and inspect how engines actually executed each query in the Results Explorer or via MCP |
| **Parquet VARIANT (experimental)** | Compare shredding layouts, codecs, row-group sizes, and storage modes on DuckDB 2.x (plus Spark 4 and DataFusion via Python `read_external()`) |
| **Paired `WHERE` filter checks** | Test whether your database drops redundant dashboard filters and avoids unnecessary table scans |
| **Honest Vector Search** | Compare embedding widths at matched data sizes and check DuckDB HNSW recall@10 alongside latency |
| **Safer automated runs** | Cap runaway jobs with `--timeout`, validate bundles in CI with `benchbox results validate`, and prevent accidental cloud spend |

## Fast, zero-setup data generation

Benchmarking should not start with debugging a C compiler or hunting down Java 8. Installing BenchBox v0.6.0 now includes `benchbox-datagen`, a Rust library with prebuilt wheels for macOS, Linux, and Windows.

In practice, datasets that used to take minutes or gigabytes of memory in Python now generate in seconds, TPC-DI runs without Java, and generated TPC-H and TPC-DS tables match the official tools byte for byte across operating systems. Your cached datasets also stay valid across generator patch updates whenever the generated data does not change. If you request an option the Rust generator does not support yet, BenchBox stops and tells you which option failed instead of silently switching to an older path.

## Real TPC-DI data integration on three engines

TPC-DI tests whether an engine can load a warehouse from raw files, apply two incremental updates, and pass a 258-test automated audit. BenchBox's earlier TPC-DI only timed synthetic queries on mock tables, so v0.6.0 withdraws those 33 results and replaces them with the real workload.

You can now run the rebuilt beta workload out of the box on **DuckDB**, **DataFusion**, and **ClickHouse Local** with no Java dependency. For quick local development and testing before running standard scales (3, 5, 10, or 100), deterministic subscales at `0.01`, `0.1`, and `1` let you run the full audit on a laptop in seconds. BenchBox TPC-DI results are derived from TPC-DI and are not audited TPC results. See the [TPC-DI benchmark guide](../benchmarks/tpc-di.md).

## See *why* a query ran fast or slow

A timing tells you how long a query took; a query plan tells you what the engine did. Add `--capture-plans` to any BenchBox run to save captured `EXPLAIN` plans outside the query timer (under 2.1% median overhead at TPC-H and TPC-DS SF 1 on DuckDB, with no impact on recorded query times).

Published results in the [Results Explorer](https://benchbox.dev/results/) can now display those plans beside timings, and AI agents can inspect them directly through MCP's `get_query_plan` tool. You can compare how DuckDB and Polars executed the same query, inspect join types behind an unexpected result, and check plan fingerprints to see whether a speed shift came from a different plan or from hardware and data.

![Live BenchBox Results Explorer Execution plans panel for a published DuckDB TPC-H SF 1 run, showing the Captured plan selector set to Q1 stream 0 power run 1, the SHA-256 plan fingerprint, and the DuckDB operator tree from Project and Sort through PERFECT_HASH_GROUP_BY Aggregate to SEQ_SCAN on lineitem.](../images/v060_query_plans_explorer_hero.png)

## Three new tools for real analytical questions

v0.6.0 adds targeted workloads for three questions teams hit regularly in production:

- **Parquet VARIANT vs JSON vs typed structs (`semi_structured`, experimental).** Inspired by Ramona C. Truta's Parquet VARIANT study (independent work, not reviewed or endorsed by Truta), this experimental benchmark runs on DuckDB 2.x to compare unshredded, envelope, deep, and mixed VARIANT layouts against plain JSON text and structs with oracle-checked answers, and lets Spark 4 and DataFusion read the same Parquet files via Python (`read_external()`). See the [semi-structured benchmark guide](../benchmarks/semi-structured.md).
- **Did the database drop the weaker `WHERE` filter?** Read Primitives adds 46 predicate-simplification challenges. Run with `--benchmark-option paired=true --capture-plans --analyze-plans` to execute generated dashboard-style filters beside hand-written simplifications in one session and see which predicates survived and how many rows were actually scanned. See [Investigating WHERE clause simplification](../benchmarks/where-simplification.md).
- **Did DuckDB actually use its vector index?** Vector Search now sizes the `vectors` table by modeled data volume so comparing 64-dimensional and 1,536-dimensional embeddings tests a comparable dataset size rather than wildly different file sizes. On DuckDB, Q5 measures approximate search only when the plan confirms an `HNSW_INDEX_SCAN` and reports recall@10 alongside latency. See the [Vector Search benchmark guide](../benchmarks/vector-search.md).

## Broader workloads, current engines, and safer CI runs

- **More complete platform coverage:** Polars, DataFusion, and ClickHouse Local now run TPC-H throughput and refresh functions; CedarDB gains TPC-H refresh and TPC-DS maintenance; ClickHouse tuning files support native `clickhouse_settings` and `clickhouse_query_settings` (failing loudly if a setting cannot apply) and `GROUP BY ALL` queries work cleanly again.
- **Current engine versions:** v0.6.0 updates tested defaults to DuckDB 2.0.1, Polars 2.1.0, DataFusion 55.0.0, `chdb` 4.5.0+, ClickHouse Server 26.8 LTS, Trino 484, and StarRocks 4.1.8.
- **Safer automation and CI:** Use `--timeout SECONDS` to stop hung benchmarks or data generation cleanly (exits 124 and keeps a partial diagnostic record). Validate saved result files or folders with `benchbox results validate --json`, and gate CI pipelines on `benchbox compare` exit codes (`3` for a regression, `4` for incomparable results). Unattended runs now require explicit opt-ins before touching billable cloud platforms or auto-installing drivers (exiting `6` if omitted).
- **Spec-faithful official mode:** `--official` now follows the full TPC qualification, power, and throughput sequence automatically and uses the load end time as the seed.

## Before you upgrade from 0.5.x

- **Removed deprecated flags:** Switch to `--platform name:mode`, `compute_resource`, `compute_size`, `--execution-engine`, and `--timeout SECONDS` (old aliases now error with the replacement name).
- **TPC-DI and Vector Search data:** Regenerate TPC-DI datasets for the rebuilt workload (`benchbox[tpcdi]` is gone), and note that Vector Search is now native-only (0.5.1 was the last release with the NumPy generator).
- **DuckDB 2.x databases:** DuckDB 1.x cannot open database files written by DuckDB 2.x; use a fresh `--output` directory when testing both versions.
- **Baselines to rerun:** Refresh 0.5.x baselines before comparing against 0.6.0 for native SSB, TPC-DS OBT, DuckDB (timers now include Arrow result fetch), cold-vs-warm comparisons (now kept separate), ClickHouse (now defaults to engine-managed `max_threads`), and Vector Search caches.
- **Result readers:** Result bundles use schema 2.14 (a full JSON Schema is now published for bundle v2). See the [full CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/main/CHANGELOG.md) for every migration detail.

## Try it

```bash
# Confirm your version
benchbox --version

# Check whether DuckDB simplifies stacked WHERE filters
benchbox run --platform duckdb --benchmark read_primitives \
  --scale 0.01 --seed 42 --iterations 2 --non-interactive \
  --queries optimizer_simplify_redundant_lower,optimizer_simplify_impossible_range \
  --benchmark-option paired=true --capture-plans --analyze-plans

# Try a smoke run of the experimental Parquet VARIANT benchmark
benchbox run --platform duckdb --benchmark semi_structured --scale 0.01 \
  --phases generate,load,power --table-mode external \
  --benchmark-option layout=envelope --seed 42 --non-interactive

# Run a quick local TPC-DI subscale check (no Java needed)
benchbox run --platform duckdb --benchmark tpcdi --scale 0.01 \
  --phases generate,load,power \
  --platform-option allow_third_party_extensions=true

# Validate saved result bundles
benchbox results validate ./benchmark_runs/results --json
```

Thanks to **Albert T. Wong** for the ClickHouse, Presto, and Trino contributions in this release. Companion deep dives in this series cover moving generation to Rust, rebuilding TPC-DI, publishing query plans, DuckDB vector search, `WHERE` filter simplification, and validating data platforms in CI/CD. If you run into an upgrade snag or want to share feedback, [open an issue](https://github.com/BenchBox-dev/BenchBox/issues).

---

## References

- [BenchBox CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/main/CHANGELOG.md)
- [benchbox-datagen](https://github.com/BenchBox-dev/benchbox-datagen)
- [TPC-DI benchmark guide](../benchmarks/tpc-di.md)
- [Semi-structured Parquet VARIANT guide](../benchmarks/semi-structured.md)
- [Investigating WHERE clause simplification](../benchmarks/where-simplification.md)
- [Vector Search benchmark guide](../benchmarks/vector-search.md)
- [CI Performance Regression Guide](../guides/ci-performance-regression.md)
- [Results Explorer](https://benchbox.dev/results/)
