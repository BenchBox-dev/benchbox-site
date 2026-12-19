# Outline: Moving BenchBox data and query generation to Rust

**Reader:** BenchBox users, data engineers who generate benchmark or test datasets, and maintainers evaluating native Rust generators for Python tools.

**Post type:** Architecture/design.

**Target length:** 1,200-1,500 words.

**Thesis:** BenchBox v0.6.0 bundles `benchbox-datagen`, a Rust data and query generator shipped as prebuilt Python wheels for eight targets. Focus on what native generation does, practical CLI and Python workflows first, scoped format/parity guarantees (clearly distinguishing BenchBox defaults from standalone library options), and how output-contract pinning preserves caches.

**Status the post keeps:** BenchBox 0.6.0 ships `benchbox-datagen>=0.4.5,<0.5` as the default generator for supported workloads on wheel targets (NYC Taxi still downloads real trip data; FlightData uses native synthesis below SF 0.1; TPC-DI subscales downsample native SF 3 in Python), retiring Python TPC-DI, NumPy Vector Search, and `dsdgen`/DuckDB TPC-DS OBT outright.

## Sections

1. **Opening and TL;DR.** Positive, user-first framing: zero-compiler prebuilt wheels across eight targets, fast generation, verified reference parity on tested scales. Define scale factor and golden digest.
2. **How to get the most value from it (workflows first).**
   - Default zero-config `benchbox run` (`benchbox[duckdb,datafusion]`).
   - Pre-generate once with `benchbox datagen` and share across platforms (`--phases load,power`, `--timeout`; note `--seed` applies to seeded synthetic benchmarks and TPC-H query parameter generation rather than native TPC-H tables).
   - Separate Parquet paths: `benchbox run --table-format parquet` (native conversion without reparsing text, retaining source files) vs standalone Python `write_tables(..., format="parquet")` (direct Parquet with no intermediate text files).
3. **What `benchbox-datagen` generates.** Coverage table (distinguishing BenchBox defaults vs standalone library options and TPC-DI Python downsampling) plus streaming compression, fixed-width vector 128 MiB row groups, deterministic thread-independent output, and multi-part naming.
4. **What users get in practice.**
   - Hosted-Linux SF 1 speed table with explicit wheel versions (`0.4.2` and `0.4.4` for TPC-H/TPC-DS, `0.4.4` for Vector Search slowest medians across five tested widths, Xeon TPC-DS Parquet marked unrecorded).
   - TPC-DI without Java 8 (`benchbox-datagen 0.3.0` vs official DIGen 1.1.0 on same-host Linux at SF 3, 10, 100; note `digen_report.txt` run metadata normalized).
   - Width-aware Vector Search sizing (comparing 0.4.3 fixed-component model vs 0.4.4+ 1.31-1.34 GB target across 1, 128, 1,536 dims).
   - Scoped parity guarantees (exact delimited parity on reference cases, content equivalence for Parquet, registered output contracts under `>=0.4.5,<0.5`).
5. **Upgrade notes.** Native by default with Python TPC-DI, NumPy Vector Search, and `dsdgen`/DuckDB TPC-DS OBT retired; full list of baselines to refresh aligned with `v0.6.0/CHANGELOG.md`.
6. **Upstream sources and acknowledgements.** `clflushopt`, Andrew Lamb, Kevin Liu, and `datafusion-contrib/tpcgen-rs` (Apache-2.0, including two SHA-pinned carried patches and upstream PRs #677, #679, issue #678), official TPC reference kits and specifications, Star Schema Benchmark paper and `eyalroz/ssb-dbgen` / `vadimtk/ssb-dbgen`, `apache/arrow-rs` + `PyO3` / `pyo3-arrow`, clearly distinguishing Apache-2.0 crates, MIT-licensed `benchbox-datagen`, and TPC-governed assets.
