# Outline: Moving BenchBox data and query generation to Rust

**Reader:** BenchBox users, data engineers who generate benchmark or test datasets, and maintainers evaluating native Rust generators for Python tools.

**Post type:** Architecture/design.

**Target length:** 1,200-1,500 words.

**Thesis:** BenchBox v0.6.0 bundles `benchbox-datagen`, a Rust data and query generator shipped as prebuilt Python wheels for 8 platforms. Focus on what native generation does, why it helps users (speed, zero C/Java setup, direct Parquet, byte-for-byte parity, cache-preserving output contracts), and how to get the most value from it via `benchbox run`, `benchbox datagen`, and standalone Python.

**Status the post keeps:** BenchBox 0.6.0 ships `benchbox-datagen>=0.4.5,<0.5` with output contracts as the default generator, retiring the legacy generators from normal use (TPC-DI, Vector Search, and TPC-DS OBT legacy generators removed outright).

## Sections

1. **Opening and TL;DR.** Positive, user-first framing: zero-setup prebuilt wheels on 8 platforms, direct Parquet/delimited generation in seconds, byte-for-byte verification. Define scale factor and golden digest.
2. **What `benchbox-datagen` generates.** Coverage table (TPC-H, TPC-DS, TPC-DS OBT, TPC-DI, SSB, Vector Search, 9 synthetic suites + `qgen`/`dsqgen`) and key output capabilities (direct Parquet/streaming compression, byte-bounded row groups, deterministic thread-independent bytes, multi-part naming).
3. **What users get in practice.**
   - Hosted-Linux SF 1 speed table (TPC-H, TPC-DS, Vector Search budgets) and Mac `tpcgen-rs` context (no cross-host ratios).
   - TPC-DI without Java 8 (same-host Linux comparison table vs DIGen at SF 3, 10, 100).
   - Width-aware Vector Search sizing (1.31-1.34 GB at SF 1 across 1, 128, 1,536 dims).
   - Byte-for-byte verification across OSes and output contracts (`>=0.4.5,<0.5`) that keep caches valid across patch updates.
   - Explicit errors for unsupported options.
4. **How to get the most value from it.**
   - Default zero-config `benchbox run`.
   - Pre-generate once with `benchbox datagen` and share across platforms (`--phases load,power`, `--seed`, `--timeout`).
   - Direct Parquet and streaming zstd compression.
   - Standalone Python usage (`pip install benchbox-datagen`, `row_counts`, `write_tables`).
5. **Upgrade notes.** Native by default with legacy retired, baselines to refresh, forward-looking CTA.
6. **Upstream sources and acknowledgements.** Andrew Lamb, Kevin Liu, and `datafusion-contrib/tpcgen-rs` (Apache-2.0 + upstream PRs #677, #679, issue #678), official TPC reference kits and specifications, Star Schema Benchmark paper and `eyalroz/ssb-dbgen` / `vadimtk/ssb-dbgen`, and `apache/arrow-rs` + `PyO3` / `pyo3-arrow`.
