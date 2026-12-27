# Post #4: Vortex - Testing composable encodings against Parquet

## Metadata

```yaml
title: "Testing Vortex against Parquet on DuckDB TPC-H"
series: table-formats
post_number: 4
date: YYYY-MM-DD
tags: [benchmarking, benchbox, table-formats, vortex, parquet, duckdb, columnar]
```

## Thesis

> Vortex advertises 10-20x faster scans and 5x faster writes than Parquet in microbenchmarks. On real TPC-H SF 1 queries in DuckDB 2.0.1 (BenchBox 0.6.0, `vortex-data 0.99.0`), we measured 1.48x faster end-to-end queries (`435.6 ms` vs `645.0 ms`), 4% smaller files (`252.7 MiB` vs `262.6 MiB`), and 2.17x slower conversion (`5.20 s` vs `2.40 s`). Here is why end-to-end SQL diverges from microbenchmarks and when Vortex pays off.

**Why reboot this post now:** Zero cloud budget required. Local DuckDB 2.0.1 (and DataFusion) SF 1 and SF 10 runs can be reproduced on one Apple M4 machine.

---

## 1. Test Vortex's headline speed claims against real TPC-H queries (~220 words)

- Introduce Vortex (originally built by SpiralDB, donated to Linux Foundation AI & Data in August 2025; now at `vortex-data 0.99.0`) as a columnar file format built around composable, per-column encodings.
- Contrast vendor microbenchmark claims (10-20x faster scans, 5x faster writes, 100x random access) against end-to-end SQL benchmarks where joins, aggregations, and hash tables share runtime with file scanning.

## 2. Inspect why Vortex scans faster than Parquet (~240 words)

- **File structure:** `VTXF` magic bytes, compressed column segments, and a bounded 64 KB postscript/footer designed for two-round-trip cloud reads and statistics pruning.
- **Type-aware composable encodings** (gloss each on first use):
  - **FSST** (Fast Static Symbol Table) for strings.
  - **ALP** (Adaptive Lossless floating-Point compression) for **floating-point numbers** (`float`/`double`); *never describe ALP as an integer encoding*.
  - **FastLanes / bit-packing / Frame-of-Reference / Delta** for integers.
- Note that Vortex selects segment encodings automatically rather than exposing a single general-purpose codec flag.

## 3. Convert and query Vortex files in BenchBox 0.6.0 (~200 words)

Show exact working commands (note that `benchbox convert --format vortex` uses Vortex's composable encodings and **ignores `--compression`**, so do not pass `--compression zstd`):

```bash
uv add vortex-data
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases generate --non-interactive
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format vortex
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases load,power \
  --table-mode external --table-format vortex --iterations 3 --non-interactive
```

Summarize current BenchBox 0.6.0 support accurately (DuckDB `Extension` via `read_vortex`; DataFusion `Experimental`; no cloud warehouse support, avoiding roadmap speculation).

## 4. Compare Vortex and Parquet zstd at SF 1 and SF 10 (~420 words)

- **SF 1 baseline already measured (DuckDB 2.0.1, `vortex-data 0.99.0`, `2026-12-27` receipt):**
  - Storage: Vortex `252.7 MiB` vs Parquet (`zstd`) `262.6 MiB` (4% smaller).
  - Conversion wall time: Vortex `5.20 s` vs Parquet (`zstd`) `2.40 s` (**2.17x slower to write**).
  - 22-query median runtime: Vortex `435.6 ms` (`17.0 ms` geomean) vs Parquet (`zstd`) `645.0 ms` (`25.6 ms` geomean), **1.48x faster**.
- **Required new measurements before drafting:**
  - Per-query SF 1 breakdown separating scan-heavy wins (e.g., Q1, Q6) from join-bound ties and any Parquet wins.
  - SF 10 DuckDB 2.0.1 run (size, convert time, and 22-query median) to test whether the 1.48x gap widens when working sets grow.
  - Optional DataFusion SF 1 check if `datafusion` Vortex support passes cleanly.

## 5. Decide when Vortex beats Parquet for your workload (~180 words)

One compact decision table (`Try Vortex` on DuckDB scan-heavy external workloads where write-once, read-many amortizes 2x slower conversion vs `Stay with Parquet` for cross-engine portability, faster writes, and mature cloud support). Note pre-1.0 ecosystem coupling neutrally without speculating on other vendors' roadmaps.

## 6. Verify test setup, limits, and references (~150 words)

- Hardware, OS, BenchBox 0.6.0, DuckDB 2.0.1, PyArrow 24.0.0, `vortex-data 0.99.0`, TPC-H derived-data disclaimer, and local-SSD page-cache limits.
- Verify exact Vortex vs ALP/BtrBlocks paper citation DOI before drafting.

---

## Research checklist before drafting

- [x] Verify BenchBox 0.6.0 SF 1 DuckDB 2.0.1 Vortex vs Parquet numbers (`2026-12-27` receipt).
- [ ] Extract per-query SF 1 deltas (Vortex vs Parquet `zstd`) from saved DuckDB result JSONs.
- [ ] Run TPC-H SF 10 on DuckDB 2.0.1 (Vortex vs Parquet `zstd`: storage, convert wall time, 22-query median).
- [ ] Test whether DataFusion experimental Vortex support passes SF 1 cleanly; report honestly if skipped.
- [ ] Verify the exact SIGMOD/VLDB citation DOI for Vortex vs ALP.

*Status: OUTLINE - READY FOR SF 10 AND PER-QUERY ANALYSIS*
