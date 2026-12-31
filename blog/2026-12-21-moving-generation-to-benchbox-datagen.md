---
blogpost: true
date: December 21, 2026
author: Joe Harris
series: generating-data-and-queries
post_number: 3
type: architecture-design
requires_release: 0.6.0
tags: benchbox, benchmarking, data-generation, rust, tpc-h, tpc-ds, tpc-di, parquet
meta_description: "BenchBox v0.6.0 bundles benchbox-datagen, a Rust library with Python wheels that generates TPC-H, TPC-DS, TPC-DI, and synthetic datasets without C or Java."
---

# Moving BenchBox data and query generation to Rust

> Install BenchBox, pick a scale factor, and generate verified benchmark datasets and TPC queries without configuring a C compiler or Java 8.

**TL;DR**: BenchBox v0.6.0 bundles `benchbox-datagen` (`>=0.4.5,<0.5`), a Rust data and query generator shipped as prebuilt Python wheels for eight macOS, Linux, and Windows targets. It is the default generator for most supported benchmarks on wheel platforms, generating TPC-H, TPC-DS, TPC-DI, TPC-DS OBT, and synthetic suites quickly with verified parity on reference cases. Use it automatically through `benchbox run`, pre-generate shared datasets once with `benchbox datagen`, or import `benchbox_datagen` directly in Python to write Parquet or Arrow streams.

---

![Grouped bar chart showing benchbox-datagen 0.3.0 vs DIGen 1.1.0 median wall times on the same 4-CPU Linux runner per scale: 3.02 s vs 11.01 s at SF 3, 7.97 s vs 18.49 s at SF 10, and 122.95 s vs 146.82 s at SF 100.](./images/v060_datagen_tpcdi_speedup.png)

Every benchmark starts before query 1 runs: you have to generate the data and queries. In BenchBox v0.6.0, `benchbox-datagen` makes that setup step fast and deterministic with no local Rust toolchain or separate generator installation. Installing BenchBox pulls prebuilt Rust wheels for eight platform targets across three OS families: macOS (`x86_64`, `arm64`), Linux (glibc 2.28+ and musl 1.2+ on `x86_64` and `aarch64`), and Windows (`AMD64`, `ARM64`).

Two terms used below: a **scale factor (SF)** sets dataset size (for TPC-H, SF 1 is roughly 1 GB), and a **golden digest** is a committed SHA-256 hash of generated output that catches unintended byte changes in CI.

## How to get the most value from it

### 1. Run benchmarks with zero extra setup

Native generation is the default in BenchBox v0.6.0 on supported wheel platforms:

```bash
pip install "benchbox[duckdb,datafusion]==0.6.0"
benchbox run --platform duckdb --benchmark tpch --scale 1
```

### 2. Pre-generate once and reuse across platforms

When comparing multiple engines on the same dataset, run `benchbox datagen` once into a shared folder, then point each engine run at that directory with `--phases load,power`:

```bash
benchbox datagen --benchmark tpch --scale 1 --output ./data/tpch_sf1 --timeout 300
benchbox run --platform duckdb --benchmark tpch --scale 1 --output ./data/tpch_sf1 --phases load,power
benchbox run --platform datafusion --benchmark tpch --scale 1 --output ./data/tpch_sf1 --phases load,power
```

`--timeout SECONDS` stops runaway generation jobs cleanly in CI (exit code `124`). Pass `--seed 42` for seeded synthetic benchmarks such as `ssb` or `clickbench`, or to pin TPC-H query parameter generation (native TPC-H table data itself does not vary by seed).

### 3. Convert to Parquet or compress on `benchbox run`

In BenchBox, `benchbox run --table-format parquet` uses the native library to write Parquet without reparsing delimited text. Version 0.6.0 still writes the delimited files first and keeps both copies, so allow about 1 GB of extra disk space for TPC-H at SF 1. To write only Parquet, use the standalone library shown in the next section. `--compression zstd` compresses delimited output as parts write.

### 4. Write Parquet or Arrow streams directly in standalone Python

Outside BenchBox, any Python project, notebook, or test suite can install `benchbox-datagen` standalone and write Parquet directly without any delimited staging files, or consume zero-copy Arrow batches via `__arrow_c_stream__`:

```bash
pip install benchbox-datagen
```

```python
import benchbox_datagen

print(benchbox_datagen.row_counts("tpch", 1.0)["lineitem"])

files = benchbox_datagen.write_tables("tpch", 1.0, "out/tpch_sf1", format="parquet")
for f in files:
    print(f.table, f.rows, f.bytes)
```

## What `benchbox-datagen` covers

`benchbox-datagen` is a Rust workspace built on the Apache-2.0 [`datafusion-contrib/tpcgen-rs`](https://github.com/datafusion-contrib/tpcgen-rs) crates, [`arrow-rs`](https://github.com/apache/arrow-rs), and [`PyO3`](https://github.com/PyO3/pyo3). One package covers both data generation and TPC query generation (`qgen` for TPC-H and `dsqgen` for TPC-DS, taking query templates and distributions from BenchBox at call time):

| Benchmark | What native generation produces |
| --- | --- |
| TPC-H | Any scale factor, plus refresh sets matching `dbgen -U` on tested scales |
| TPC-DS | Fractional scales from `0.009` through `1` and whole numbers from `1` up, plus refresh sets on the `dsdgen` scale grid |
| TPC-DS OBT | The 715-column One-Big-Table dataset computed directly from TPC-DS algorithms, with no database load or join step |
| TPC-DI | Full DIGen 1.1.0 staging file tree at whole scales `>= 3` without Java (BenchBox downsamples native SF 3 in Python for `0.01`, `0.1`, and `1` subscales) |
| SSB | Star Schema Benchmark tables following the SSB specification |
| Vector Search | Width-aware tables sized by target data volume rather than fixed component count |
| Synthetic suites | `amplab`, `clickbench`, `coffeeshop`, `h2odb`, `joinorder_synthetic`, `tpch_skew`, `tsbs_devops`, plus `flightdata` synthetic generation below SF 0.1 (BenchBox downloads real `nyctaxi` data rather than generating it natively) |

Four design choices make generated datasets easier to work with at scale:

- **Direct Parquet and streaming compression.** Standalone `write_tables(..., format="parquet")` writes Parquet directly, and delimited writers stream gzip or zstd without writing an uncompressed copy first.
- **Byte-bounded vector row groups.** Parquet row groups cap at 122,880 rows, and fixed-width float vectors add a 128 MiB estimated byte ceiling so wide embedding tables stay memory-friendly.
- **Deterministic output across thread counts.** Synthetic generators process 65,536-row blocks, each with its own random stream, so running on 1 thread or 10 produces identical bytes.
- **Compatible multi-part naming.** Split TPC-H, TPC-DS, and SSB delimited tables use the `.tbl.<part>` naming convention BenchBox loaders expect.

## What users get in practice

### Fast generation across major workloads

BenchBox tracks native generation speed on hosted GitHub Linux runners against per-benchmark wall-time budgets (SF 1 TPC-H and TPC-DS within 5 s; SF 10 within 60 s delimited and 40 s Parquet). Observed with `benchbox-datagen` 0.4.2 and 0.4.4 (TPC-H/TPC-DS) and 0.4.4 (Vector Search):

| SF 1, hosted Linux | TPC-H delimited | TPC-H Parquet | TPC-DS delimited | TPC-DS Parquet |
| --- | ---: | ---: | ---: | ---: |
| Intel Xeon runner | 2.44 s | 2.51 s | 2.8-3.1 s | not recorded |
| AMD EPYC 7763 runner | 3.47-3.57 s | 3.64-3.66 s | 4.51-4.65 s | 4.28-4.30 s |

For Vector Search at SF 1 on hosted Linux (0.4.4 wheel), the slowest median across five tested widths (1, 2, 7, 128, and 1,536 dimensions) was 6.1 s for Parquet (width 2) and 7.5 s for delimited text (width 128), both inside their 8 s and 10 s budgets. In an earlier probe on a 10-core Apple Silicon Mac, the upstream `tpcgen-rs` CLI generated SF 1 in 1.3 s for TPC-H and 0.9 s for TPC-DS across all 10 cores (do not compare those numbers directly against hosted Linux because the hardware differs). On CoffeeShop, ClickBench, Join Order (synthetic), AMPLab, and TSBS DevOps, native generation runs over 25x faster at SF 1 than the legacy Python generators.

![Two-panel chart of SF 1 native generation times on hosted Linux runners vs CI budgets: TPC-H and TPC-DS (wheels 0.4.2 and 0.4.4) under 5.0 s, and Vector Search slowest medians across five widths (wheel 0.4.4) at 6.1 s Parquet and 7.5 s delimited.](./images/v060_datagen_sf1_budgets.png)

### TPC-DI without Java 8

The official TPC-DI generator, DIGen, requires Java 8. `benchbox-datagen` reproduces DIGen 1.1.0's source tree in Rust without Java or a separate TPC download. Measured with the published `benchbox-datagen` 0.3.0 wheel against DIGen 1.1.0 across three runs each on the same 4-CPU Linux runner per scale (compare within each row, since runner hosts differ across scales):

| TPC-DI scale | Native median | DIGen median | Native peak memory |
| --- | ---: | ---: | ---: |
| 3 | 3.02 s | 11.01 s | 176 MiB |
| 10 | 7.97 s | 18.49 s | 451 MiB |
| 100 | 122.95 s | 146.82 s | 4,501 MiB |

### Consistent dataset sizes across embedding widths

BenchBox 0.5.x's NumPy Vector Search generator wrote a fixed row count, and `benchbox-datagen` 0.4.3 wrote a fixed component budget (4.96 GB at 1 dimension vs 1.34 GB at 128 dimensions at SF 1). Starting with `benchbox-datagen` 0.4.4, Vector Search sizes the `vectors` table by modeled output bytes. At SF 1, delimited output stays consistent at 1.31 GB for 1-dimensional vectors (34,599,983 rows), 1.34 GB for 128-dimensional vectors (1,000,000 rows), and 1.34 GB for 1,536-dimensional vectors (81,270 rows), so width comparisons test matched data volume.

![Before and after comparison of Vector Search SF 1 delimited size: benchbox-datagen 0.4.3 fixed-component sizing wrote 4.96 GB at 1 dim vs 1.34 GB at 128 dim, whereas width-aware sizing in 0.4.4+ holds output near 1.34 GB across 1, 128, and 1,536 dims.](./images/v060_datagen_vector_sizing.png)

### Verified parity and cache-safe output contracts

Unifying generation into one Rust library replaces a mix of platform-specific C binaries and memory-heavy Python generators (which took up to two minutes or 3 GiB at SF 1) with one verified pipeline:

- **TPC-H and TPC-DS:** Delimited tables match `dbgen` and `dsdgen` SHA-256 digests across tested reference scales up to SF 10 (all 8 TPC-H and 24 TPC-DS tables), and Parquet output is verified for content equivalence in both directions with `EXCEPT ALL` in DuckDB. Two small SHA-pinned patches carried on `tpcgen-rs` keep fractional TPC-DS row counts aligned ([PR #677](https://github.com/datafusion-contrib/tpcgen-rs/pull/677)) and preserve four distinct suppliers per part on fractional TPC-H scales ([PR #679](https://github.com/datafusion-contrib/tpcgen-rs/pull/679), which intentionally differs from `dbgen` between SF `0.0102` and `< 0.0241` where `dbgen` repeats a supplier).
- **TPC-DS OBT:** Verified against the prior join-based build with zero differences in either direction of `EXCEPT ALL` across all 715 columns.
- **TPC-DI and queries:** All 476 TPC-DI staging files match DIGen 1.1.0 digests (with `digen_report.txt` run metadata normalized) across all eight wheel targets with Java absent, and native query generation replays against a frozen `qgen`/`dsqgen` corpus.
- **Output contracts (`>=0.4.5,<0.5`):** Starting with 0.4.5, `benchbox-datagen` exports per-benchmark manifests of golden cases and SHA-256 digests and commits that patch releases never change or drop an existing case. BenchBox v0.6.0 validates against those registered contracts rather than a single exact patch pin, keeping your cached datasets valid across patch updates whenever a benchmark's contract holds.
- **Explicit errors:** If you request an option `benchbox-datagen` does not support (such as organized TPC-DI data or Vector Search above 65,536 dimensions), BenchBox stops and names the option instead of switching backends silently.

## Upgrade notes

- **Native by default; three legacy generators removed:** `benchbox-datagen` is the default generator across most BenchBox v0.6.0 benchmarks on wheel platforms. The legacy built-in Python TPC-DI generator, NumPy Vector Search generator, and `dsdgen`+DuckDB `tpcds_obt` build are removed outright (`0.5.1` was their last release); `--datagen-backend legacy` remains available only where a previous generator is still present.
- **Generator-affected baselines to refresh:** Rerun pre-0.6.0 baselines for SSB, non-moderate TPC-H Skew, ClickBench, Vector Search, and TPC-DS OBT before comparing them against v0.6.0 results. See the [v0.6.0 release overview](2026-12-19-v0-6-0-release-overview.md) for the complete release upgrade checklist.

Try `benchbox-datagen` in BenchBox v0.6.0 or standalone from PyPI, and [open an issue](https://github.com/BenchBox-dev/BenchBox/issues) if there is a benchmark, output option, or platform target you want prioritized next.

## Upstream sources and acknowledgements

`benchbox-datagen` itself is MIT-licensed and builds on open-source Rust crates (Apache-2.0) and separately governed benchmark specifications:

- **clflushopt, Andrew Lamb, Kevin Liu, and the [`datafusion-contrib/tpcgen-rs`](https://github.com/datafusion-contrib/tpcgen-rs) contributors** (`tpchgen`, `tpchgen-arrow`, `tpcdsgen`, `tpcdsgen-arrow`, Apache-2.0): Their Rust TPC-H and TPC-DS generators form the base of `benchbox-datagen`. `benchbox-datagen` carries two small SHA-pinned patches submitted upstream ([PR #677](https://github.com/datafusion-contrib/tpcgen-rs/pull/677), [PR #679](https://github.com/datafusion-contrib/tpcgen-rs/pull/679)) and proposed TPC-DS refresh-set support ([issue #678](https://github.com/datafusion-contrib/tpcgen-rs/issues/678)).
- **TPC reference specifications and kits (TPC):** Official `dbgen`/`qgen` (TPC-H), `dsdgen`/`dsqgen` (TPC-DS 4.0.0), and DIGen 1.1.0 / PDGF v2.5 (TPC-DI) define the data distributions, refresh sets, query parameter rules, and parity oracles; TPC-derived Rust modules and dictionaries are governed by the TPC legal notice in `THIRD_PARTY_LICENSES`.
- **Star Schema Benchmark specification and `ssb-dbgen`:** Patrick O'Neil, Elizabeth O'Neil, and Xuedong Chen's *"The Star Schema Benchmark"* (Revision 3, 2009), cross-checked against [`eyalroz/ssb-dbgen`](https://github.com/eyalroz/ssb-dbgen) and [`vadimtk/ssb-dbgen`](https://github.com/vadimtk/ssb-dbgen).
- **Apache Arrow Rust and Python bindings:** [`apache/arrow-rs`](https://github.com/apache/arrow-rs) (`arrow` and `parquet` crates, Apache-2.0) handles in-memory batches and native Parquet writing, while [`PyO3`](https://github.com/PyO3/pyo3) and [`pyo3-arrow`](https://crates.io/crates/pyo3-arrow) expose prebuilt Python wheels and the zero-copy Arrow PyCapsule stream interface.

## Sources

- [`benchbox-datagen` repository](https://github.com/BenchBox-dev/benchbox-datagen)
- [BenchBox v0.6.0 CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.0/CHANGELOG.md)
- [BenchBox Results Explorer](https://benchbox.dev/results/)
