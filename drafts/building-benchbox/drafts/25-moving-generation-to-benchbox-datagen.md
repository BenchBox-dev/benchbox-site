---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: building-benchbox
post_number: 25
type: architecture-design
requires_release: 0.6.0
tags: benchbox, benchmarking, data-generation, rust, tpc-h, tpc-ds, tpc-di, parquet
meta_description: "BenchBox v0.6.0 bundles benchbox-datagen, a Rust library with Python wheels that generates TPC-H, TPC-DS, TPC-DI, and synthetic datasets in seconds, no Java."
---

# Moving BenchBox data and query generation to Rust

> Install BenchBox, pick a scale factor, and generate byte-verified benchmark datasets and queries in seconds, with no C compiler or Java runtime.

**TL;DR**: BenchBox v0.6.0 bundles `benchbox-datagen`, a Rust data and query generator shipped as prebuilt Python wheels for eight macOS, Linux, and Windows targets. Datasets that previously needed C toolchains, Java 8, or slow Python loops now generate directly to delimited text or Parquet in seconds, verified byte for byte against the reference TPC tools. Use it automatically through `benchbox run`, pre-generate shared datasets once with `benchbox datagen`, or import `benchbox_datagen` directly in Python.

---

Every benchmark starts before query 1 runs: you have to generate the data and queries. In BenchBox v0.6.0, `benchbox-datagen` turns that setup step into a fast, deterministic, zero-dependency build. Installing BenchBox now pulls prebuilt Rust wheels for macOS (`x86_64`, `arm64`), Linux (glibc and musl on `x86_64` and `aarch64`), and Windows (`AMD64`, `ARM64`) from PyPI, with no C compiler and no Java runtime to configure.

Two terms used below: a **scale factor (SF)** sets dataset size (for TPC-H, SF 1 is roughly 1 GB), and a **golden digest** is a committed SHA-256 hash of generated output that catches unintended byte changes in CI.

## What `benchbox-datagen` generates

`benchbox-datagen` is a Rust workspace exposed to Python through PyO3. One package covers both benchmark data and TPC query generation (`qgen` for TPC-H and `dsqgen` for TPC-DS, using the query templates and distributions supplied by BenchBox):

| Benchmark | What native generation produces |
| --- | --- |
| TPC-H | Any scale factor, plus refresh sets matching `dbgen -U` byte for byte |
| TPC-DS | Scale factors from `0.009` up, plus refresh sets matching `dsdgen -update` |
| TPC-DS OBT | The 715-column One-Big-Table dataset computed directly from TPC-DS algorithms, with no database load or join step |
| TPC-DI | Full DIGen 1.1.0 staging file tree without Java, plus deterministic subscales (`0.01`, `0.1`, `1`) |
| SSB | Star Schema Benchmark tables following the SSB specification |
| Vector Search | Width-aware tables sized by target data volume rather than fixed row count |
| Synthetic and analytical suites | `amplab`, `clickbench`, `coffeeshop`, `flightdata`, `h2odb`, `joinorder_synthetic`, `nyctaxi`, `tpch_skew`, `tsbs_devops` |

Four output design choices make generated datasets easier to work with at scale:

- **Direct Parquet and streaming compression.** Write Parquet directly or stream gzip/zstd-compressed delimited files without writing an uncompressed intermediate copy to disk.
- **Byte-bounded Parquet row groups.** Row groups cap at 122,880 rows and 128 MiB, keeping wide tables (such as high-dimensional embeddings) memory-friendly for downstream readers.
- **Deterministic output across thread counts.** Synthetic generators process 65,536-row blocks, each with its own random stream, so running on 1 thread or 10 produces identical bytes.
- **Compatible multi-part naming.** Split tables use the same `.tbl.<part>` naming convention BenchBox loaders already expect.

## What users get in practice

### Multi-second generation across major workloads

BenchBox tracks native generation speed on hosted GitHub Linux runners against per-benchmark wall-time budgets (SF 1 TPC-H and TPC-DS within 5 s; SF 10 within 60 s delimited and 40 s Parquet):

| SF 1, hosted Linux | TPC-H delimited | TPC-H Parquet | TPC-DS delimited | TPC-DS Parquet |
| --- | ---: | ---: | ---: | ---: |
| Intel Xeon runner | 2.44 s | 2.51 s | 2.8-3.1 s | not recorded |
| AMD EPYC 7763 runner | 3.47-3.57 s | 3.64-3.66 s | 4.51-4.65 s | 4.28-4.30 s |

Vector Search completes SF 1 in 6.1 s as Parquet and 7.5 s as delimited text on hosted Linux even at its slowest embedding widths (within 8 s and 10 s budgets). In an earlier evaluation on a 10-core Apple Silicon Mac, the underlying `tpcgen-rs` Rust crates generated SF 1 in 1.3 s for TPC-H and 0.9 s for TPC-DS across all 10 cores (do not compare those numbers directly against the hosted Linux rows because the hardware differs).

### TPC-DI without Java 8

Running TPC-DI previously required installing Java 8 for the official DIGen tool. With `benchbox-datagen`, TPC-DI generates directly from Rust on every wheel platform with lower wall time and bounded memory. Measured across three runs each on the same 4-CPU Linux runner per scale (compare within each row, since runner hosts differ between scales):

| TPC-DI scale | Native median | DIGen median | Native peak memory |
| --- | ---: | ---: | ---: |
| 3 | 3.02 s | 11.01 s | 176 MiB |
| 10 | 7.97 s | 18.49 s | 451 MiB |
| 100 | 122.95 s | 146.82 s | 4,501 MiB |

### Consistent dataset sizes across embedding widths

Vector Search now sizes the `vectors` table by modeled output bytes rather than a fixed row count. At SF 1, delimited output stays consistent at 1.31 GB for 1-dimensional vectors (34,599,983 rows), 1.34 GB for 128-dimensional vectors (1,000,000 rows), and 1.34 GB for 1,536-dimensional vectors (81,270 rows), so comparing embedding widths tests matched data volume instead of wildly different table sizes.

### Verified byte parity across operating systems

Unifying generation into one Rust library replaces a mix of platform-specific C binaries, Java 8 DIGen, and memory-heavy Python scripts (which took up to two minutes or 3 GiB at SF 1) with one consistent codebase:

- **TPC-H and TPC-DS:** CI checks SHA-256 digests of every delimited table against `dbgen` and `dsdgen` at SF 10 (identical across all 8 TPC-H and 24 TPC-DS tables) and verifies Parquet output in both directions with `EXCEPT ALL` in DuckDB. Carried patches keep fractional TPC-DS row counts aligned (submitted upstream as `tpcgen-rs` PR #677) and preserve four distinct suppliers per part on small fractional TPC-H scales.
- **TPC-DS OBT:** Verified against the prior join-based build with zero differences in either direction of `EXCEPT ALL` across all 715 columns.
- **TPC-DI and queries:** TPC-DI staging files are verified file by file against a DIGen reference run across all eight wheel platforms with Java absent, and native query generation replays against a frozen corpus of `qgen` and `dsqgen` outputs.
- **Synthetic suites:** Committed golden digests lock output bytes so any intentional generator change is versioned explicitly.

### Caches that stay valid across updates

Starting with `benchbox-datagen` 0.4.5, the library publishes per-benchmark output contracts (golden cases and digests) and guarantees that patch releases never alter existing outputs. BenchBox v0.6.0 pins `>=0.4.5,<0.5` against those contracts rather than a single exact version, so routine patch upgrades keep your cached datasets and saved results valid whenever a benchmark's bytes did not change.

If you request an option `benchbox-datagen` does not yet support (such as sorted or partitioned TPC-DI data, or Vector Search above 65,536 dimensions), BenchBox stops and names the option instead of switching backends silently.

## How to get the most value from it

### 1. Run benchmarks with zero extra setup

Native generation is the default in BenchBox v0.6.0, with no optional extra required:

```bash
pip install benchbox
benchbox run --platform duckdb --benchmark tpch --scale 1
```

### 2. Pre-generate once and reuse across platforms

When comparing multiple engines on the same dataset, run `benchbox datagen` once with a fixed seed into a shared folder, then point each engine run at that directory with `--phases load,power`:

```bash
benchbox datagen --benchmark tpch --scale 1 --seed 42 --output ./data/tpch_sf1
benchbox run --platform duckdb --benchmark tpch --scale 1 --output ./data/tpch_sf1 --phases load,power
benchbox run --platform datafusion --benchmark tpch --scale 1 --output ./data/tpch_sf1 --phases load,power
```

Adding `--timeout SECONDS` caps runaway generation jobs cleanly in CI (exiting `124`).

### 3. Generate Parquet directly for columnar engines

Generating directly to Parquet avoids writing text files and re-parsing them during load, saving both disk space and wall time on engines like DuckDB, DataFusion, Polars, and Spark. For delimited formats, `--compression zstd` compresses parts on the fly as they write.

### 4. Use `benchbox-datagen` standalone in Python

You can also install `benchbox-datagen` on its own in any Python data-engineering project, notebook, or test suite to generate deterministic TPC or synthetic Parquet tables in a few lines of code:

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

## Upgrade notes and what comes next

- **Native-only benchmarks in v0.6.0:** TPC-DI (Java/DIGen removed), Vector Search (legacy NumPy generator removed), and TPC-DS OBT use `benchbox-datagen` exclusively. `--datagen-backend legacy` remains available for benchmarks that still carry a legacy generator.
- **Baselines to refresh:** Rerun pre-0.6.0 baselines for native SSB, TPC-DS OBT, and Vector Search caches before comparing them against v0.6.0 results.
- **Staged retirement:** The remaining bundled C tools and legacy Python generators will retire once native generation covers every supported operation, scale, and wheel target and affected published baselines have been refreshed.

Try `benchbox-datagen` in BenchBox v0.6.0 or standalone from PyPI, and [open an issue](https://github.com/BenchBox-dev/BenchBox/issues) if there is a benchmark, output option, or platform target you want prioritized next.

## Sources

- [`benchbox-datagen` repository](https://github.com/BenchBox-dev/benchbox-datagen)
- [BenchBox CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/main/CHANGELOG.md)
- [BenchBox Results Explorer](https://benchbox.dev/results/)
