---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: building-benchbox
post_number: 30
type: technical-challenge
requires_release: 0.6.1
hold: "Publication withheld until BenchBox 0.6.1 is on PyPI and release checks pass"
tags: benchbox, benchmarking, data-generation, rust, parquet, delta-lake, iceberg, performance
meta_description: "BenchBox v0.6.1 writes test data once, in the format and layout you ask for. Here is what went wrong on the way, and what we learned about fast generators."
---

# Generate your test data once: what BenchBox v0.6.1 taught us

In [post 25](2026-12-21-moving-generation-to-benchbox-datagen.md), we originally wrote that BenchBox v0.6.0 uses `benchbox-datagen` to write Parquet "without reparsing delimited text". That was true, yet incomplete: v0.6.0 wrote delimited text first, generated the data again as Parquet, and kept both copies on disk.

BenchBox v0.6.1 writes the data once, in the format and layout you ask for. We reached that point after a closed pull request, a 19-minute sort, an odd timing result that led us to delete three Parquet writers, and a benchmark claim withdrawn because the baseline had written zero bytes. AI agents wrote much of the code, and independent reviews caught several of these mistakes before release.

## Ask for the files you want, and get only those

For most benchmarks, one `benchbox run` command now writes finished Parquet, Delta Lake, or Iceberg tables directly with no delimited text left behind ([PR #5271](https://github.com/BenchBox-dev/BenchBox/pull/5271), [PR #5339](https://github.com/BenchBox-dev/BenchBox/pull/5339)). You can also sort, cluster, partition, or split tables in the same command:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 1 --table-format parquet
```

Native benchmark coverage matches v0.6.0; v0.6.1 adds direct output formats, physical layouts, split-file generation, and Parquet loading on more platforms. See the [organized data generation guide](../usage/organized-data-generation.md) and the [v0.6.1 changelog](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.1/CHANGELOG.md) for the full option list and platform limits.

Writing finished tables directly has two exceptions:

- **TPC-DI:** It cannot generate or load Delta Lake or Iceberg. `benchbox run --table-format parquet` converts its input files to Parquet.
- **Organized Delta Lake and Iceberg tables:** If you sort, cluster, or partition some tables, BenchBox still writes the benchmark's other tables as delimited text first and converts them.

## Fix the generator, not the step after it

Our first plan kept table reorganization in a Python post-processing pass after Rust generation. When memory climbed at larger scales, we opened [PR #5037](https://github.com/BenchBox-dev/BenchBox/pull/5037) to bound that Python step. Review raised 116 issues across its code and claims, and we closed the pull request unmerged.

Even the Rust replacement repeated that habit twice: Python read back a generated Parquet file to fix one column type, and read whole tables into memory to commit Delta Lake and Iceberg tables. Both turned one write into a write, read, and rewrite.

We stopped patching files downstream and moved both responsibilities into `benchbox-datagen` ([datagen PR #106](https://github.com/BenchBox-dev/benchbox-datagen/pull/106), [datagen PR #107](https://github.com/BenchBox-dev/benchbox-datagen/pull/107)). The generator now writes final column types and local table metadata directly. Whenever a downstream step has to rewrite the generator's output, fix the generator instead.

## Time the largest case before you ship

Our first Rust sort ([datagen PR #67](https://github.com/BenchBox-dev/benchbox-datagen/pull/67)) hit its correctness and memory targets, and missed speed by an order of magnitude. With `benchbox-datagen` 0.4.9 on a GitHub-hosted 4-core Linux runner (AMD EPYC 9V74) using Zstandard compression, sorting H2ODB at scale factor (SF) 10 took a median of 1,114 seconds across three runs, nearly 19 minutes, and peaked at 36 GB of temporary files. Plain unsorted H2ODB took 62 seconds on the same machine. (SF sets a benchmark's dataset size; for TPC-H, SF 1 is roughly 1 GB, while other benchmarks define their own scale.)

That implementation wrote many small sorted pieces and merged them on one thread. The pull request noted that its tests skipped timing; a small test had already approached a full benchmark's time limit, and nobody compared the two before merge.

Larger sorted pieces and one parallel merge ([datagen PR #115](https://github.com/BenchBox-dev/benchbox-datagen/pull/115)) cut H2ODB SF 10 in `benchbox-datagen` 0.4.10 to 61.1 seconds sorted, matching plain output with identical bytes:

| H2ODB SF 10 (`benchbox-datagen`, hosted 4-core Linux, medians of 3) | Plain | Sorted |
| --- | ---: | ---: |
| 0.4.9 (first Rust sort) | 62 s | 1,114 s |
| 0.4.10 (parallel merge) | 60.9 s | 61.1 s |

BenchBox v0.6.0 never ran that slow sort because v0.6.0 passed no layout options to the Rust library. Only standalone users of `benchbox-datagen` 0.4.7 through 0.4.9 could hit it.

A sort key that differs from generation order still adds real work. In the same 0.4.10 hosted runs, sorted TPC-H SF 10 took 51.3 seconds against 27.6 seconds plain, nearly twice as long.

## Follow up the result that looks wrong

After `benchbox-datagen` 0.4.10 shipped, a hosted 4-core Linux check looked backwards: sorted ClickBench SF 10 finished in a median of 31.7 seconds across three runs, while plain ClickBench took 62.8 seconds. Extra sort work cannot make a run twice as fast, so the plain path had to be at fault.

The writer code explained why. We had fixed each earlier memory bug by adding another Parquet writer, leaving four in the library. Only sorted output used the newest writer, which encoded row groups (Parquet's horizontal row blocks) in parallel inside a memory cap. The slower plain path had passed earlier reviews because it still beat Python.

We routed every Parquet path through that single parallel writer and deleted the other three ([datagen PR #119](https://github.com/BenchBox-dev/benchbox-datagen/pull/119), +500/-939 lines across code, tests, and docs). In a separate alternating run of `benchbox-datagen` 0.4.10 and 0.4.11 on hosted 4-core Linux (SF 10, plain Parquet, medians of 3), six datasets became 1.5 to 3.2 times as fast with identical output bytes:

![Paired horizontal bar chart comparing benchbox-datagen 0.4.10 and 0.4.11 median plain Parquet generation times at SF 10 on hosted 4-core Linux across six datasets: ClickBench 64.66 to 20.02 s, H2ODB 65.26 to 27.22 s, AMPLab 25.50 to 10.63 s, Vector Search 34.29 to 18.81 s, synthetic NYC Taxi 28.29 to 16.66 s, and synthetic FlightData 94.65 to 63.34 s.](../images/v061_datagen_writer_speedup.png)

*Library comparison (`benchbox-datagen` 0.4.10 vs 0.4.11), SF 10 plain Parquet on hosted 4-core Linux, alternating runs, medians of 3.*

Three caveats belong beside those bars:

- **Higher memory use.** Parallel row-group encoding trades RAM for speed, so 0.4.11 used more memory.
- **Small shifts elsewhere.** Other native benchmarks, including TPC-H and TPC-DS, changed by at most 8%. TSBS DevOps grew about 3.5% slower (14.13 s to 14.62 s across eight extra alternating pairs at SF 10).
- **Synthetic-only rows.** BenchBox normally downloads real NYC Taxi data, and real FlightData from SF 0.1 up, so those two bars cover synthetic generation only.

[Post 25](2026-12-21-moving-generation-to-benchbox-datagen.md)'s fixed SHA-256 output digests made both rewrites low-risk: every digest check passed across 0.4.10 and 0.4.11, proving nobody's bytes changed.

## Split files first; add workers only when you need them

We first built multi-file output for multi-worker jobs ([PR #5167](https://github.com/BenchBox-dev/BenchBox/pull/5167)), where each worker runs `benchbox datagen --datagen-part K/N` and a final pass checks the combined set. Most users just wanted multiple files without coordinating workers.

Multiple workers on one machine can cost more than they save. On one 10-core Mac generating TPC-H SF 10 delimited text with `benchbox-datagen` 0.4.6, four workers took 24.1 seconds plus 3.6 seconds to verify, against 20.6 seconds for one ordinary run.

BenchBox now separates file count from worker count. Pass `--file-layout parts=N` to write multiple files in one ordinary run ([PR #5510](https://github.com/BenchBox-dev/BenchBox/pull/5510)). Use `--datagen-part` to distribute work across machines or retry one failed share; we have not timed `--datagen-part` across real multi-machine clusters.

One overloaded word caused part of that detour. We used "parts" for output files, worker shares, and sorted layouts alike, so rules written for one leaked into the others until each concept got its own option.

## Check that both sides of a comparison did the work

An early test appeared to show large speedups for native sorted output over the legacy Python generator. Raw artifacts showed that all nine legacy SF 1 runs had written zero bytes of Parquet, and the two sides had run on different processors. We withdrew the speed claim before release ([PR #5028](https://github.com/BenchBox-dev/BenchBox/pull/5028)).

Our comparison checks now fail unless both sides hold equal rows and values ([PR #5319](https://github.com/BenchBox-dev/BenchBox/pull/5319)), and speed checks alternate library versions on the same machine ([datagen PR #119](https://github.com/BenchBox-dev/benchbox-datagen/pull/119)).

Read our own timings with that same limit in mind: every timing in this post measures `benchbox-datagen` (0.4.6 through 0.4.11), rather than BenchBox v0.6.0 against v0.6.1. Because v0.6.0 accepts any 0.4.x wheel from 0.4.5 up, a fresh v0.6.0 install can already pull 0.4.11's faster writer. What ships with v0.6.1 is writing finished tables once, with no duplicate text copy.

## Try it on your own benchmark

Check the [organized data generation guide](../usage/organized-data-generation.md) for clustering, partitioning, and platform limits, and the [v0.6.1 changelog](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.1/CHANGELOG.md) for the full release notes. To close the note from [post 26](2026-12-22-rebuilding-tpc-di-in-benchbox.md), BenchBox now sorts, clusters, or splits TPC-DI source files for non-standard evaluation runs (partitioning remains unsupported; see [TPC-DI input files](../usage/organized-data-generation.md#tpc-di-input-files)).

Run TPC-H SF 1 on DuckDB with sorted or split Parquet in one command (add `--phases generate` to write files without running queries):

```bash
benchbox run --platform duckdb --benchmark tpch --scale 1 --table-format parquet --presort parquet-sorted
benchbox run --platform duckdb --benchmark tpch --scale 1 --table-format parquet --file-layout parts=8
```

## Sources

- [`benchbox-datagen` repository](https://github.com/BenchBox-dev/benchbox-datagen)
- [Organized data generation guide](../usage/organized-data-generation.md)
- [BenchBox v0.6.1 CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.1/CHANGELOG.md)
- [Post 25: Moving BenchBox data and query generation to Rust](2026-12-21-moving-generation-to-benchbox-datagen.md)
- [Post 26: Rebuilding TPC-DI in BenchBox](2026-12-22-rebuilding-tpc-di-in-benchbox.md)
