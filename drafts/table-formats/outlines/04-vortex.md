# Outline: Testing Vortex against Parquet on DuckDB TPC-H

**Series:** `table-formats` (Post #4) · **Title (46 chars):** `Testing Vortex against Parquet on DuckDB TPC-H`
**Tags:** `[benchmarking, benchbox, table-formats, vortex, parquet, duckdb, columnar]`
**Status:** Outline (needs SF 10 DuckDB runs and per-query profiling before drafting).

**Thesis:** On real TPC-H SF 1 queries in DuckDB 2.0.1 (`research/format-measurements-v060-2026-12-27.md`, BenchBox 0.6.0, `vortex-data 0.99.0`), Vortex ran 1.48x faster than Parquet `zstd` (`435.6 ms` vs `645.0 ms`), stored 4% fewer bytes (`252.7 MiB` vs `262.6 MiB`), and took 2.17x longer to convert (`5.20 s` vs `2.40 s`). This post tests where end-to-end SQL diverges from scan microbenchmarks and measures which queries drive the speedup.

## Proposed article sections

### 1. Test Vortex's headline speed claims against real TPC-H queries (~200 words)
Introduce Vortex (originally built by SpiralDB, donated to Linux Foundation AI & Data; measured at `vortex-data 0.99.0`, citing [Vortex documentation](https://docs.vortex.dev/); never cite DOI `10.1145/3626246.3653396`, which is Google's unrelated BigQuery stream engine). Contrast scan microbenchmark claims against end-to-end SQL where joins and aggregations share runtime with file scans.

### 2. Check which encodings Vortex applies and profile where time moves (~220 words)
- Gloss Vortex's composable encodings on first use: **FSST** (strings), **ALP** (Adaptive Lossless floating-Point compression for `float`/`double`; never describe ALP as an integer encoding), and **FastLanes / bit-packing / Frame-of-Reference / Delta** (integers).
- Treat the speedup mechanism empirically: report which queries sped up in per-query DuckDB profiling rather than attributing gains to unverified file-format internals.

### 3. Convert and query Vortex files in BenchBox 0.6.0 (~200 words)
Show exact working install and CLI commands (noting `benchbox convert --format vortex` ignores `--compression`):

```bash
pip install "benchbox[table-formats]==0.6.0" "duckdb==2.0.1"
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases generate --non-interactive
benchbox convert --input ./benchmark_runs/datagen/tpch_sf1__backend_native --format vortex
benchbox run --platform duckdb --benchmark tpch --scale 1 --phases load,power \
  --table-mode external --table-format vortex --iterations 3 --non-interactive
```

Distinguish **BenchBox 0.6.0 integration coverage** (DuckDB `Extension` via `read_vortex`; DataFusion `Experimental`) from Vortex's broader external ecosystem without speculating on cloud warehouse roadmaps.

### 4. Compare Vortex and Parquet zstd at SF 1 and SF 10 (~400 words)
- Anchor on the `2026-12-27` SF 1 receipt (`252.7` vs `262.6 MiB`, `5.20 s` vs `2.40 s` convert, `435.6` vs `645.0 ms` median / `17.0` vs `25.6 ms` geomean).
- Add required new runs: per-query SF 1 breakdown separating scan-heavy wins from join-bound queries, SF 10 DuckDB 2.0.1 runs (size, convert time, 22-query median), and an optional DataFusion check if experimental support passes cleanly.

### 5. Decide when Vortex beats Parquet for your workload (~160 words)
One compact decision table (`Try Vortex` for DuckDB scan-heavy read-many workloads that amortize 2x slower conversion vs `Stay with Parquet` for cross-engine portability and faster writes).

### 6. Verify test setup, limits, and references (~140 words)
Hardware, BenchBox 0.6.0, DuckDB 2.0.1, PyArrow 24.0.0, `vortex-data 0.99.0`, TPC-H derived-data disclaimer, local-SSD page-cache limits, and links to [docs.vortex.dev](https://docs.vortex.dev/) and `vortex-data/vortex`.

## Complete required runs before drafting
- [x] Verify BenchBox 0.6.0 SF 1 DuckDB 2.0.1 Vortex vs Parquet numbers (`2026-12-27` receipt).
- [ ] Extract per-query SF 1 deltas and profiles from saved DuckDB result JSONs.
- [ ] Run TPC-H SF 10 on DuckDB 2.0.1 (storage, convert wall time, 22-query median).
- [ ] Test whether DataFusion experimental Vortex support passes SF 1 cleanly; report honestly if skipped.
