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
meta_description: "BenchBox v0.6.1 generates plain, sorted, clustered, partitioned, or split Parquet, Delta Lake, and Iceberg tables directly in Rust, without text staging."
---

# Generating sorted and split Parquet, Delta, and Iceberg

BenchBox v0.6.1 writes plain, sorted, clustered, partitioned, or split Parquet, Delta Lake, and Iceberg tables directly in Rust, in one pass. That closes a gap in [post 25](2026-12-21-moving-generation-to-benchbox-datagen.md): while v0.6.0 wrote Parquet "without reparsing delimited text", it still wrote and kept the delimited text files first, generating the data twice.

Four hard corrections got us here, from a 19-minute sort to deleting three redundant Parquet writers. AI agents wrote much of the code, and independent reviews caught several of these mistakes before release.

## Ask for the files you want, and get only those

For most benchmarks, one `benchbox run` command writes finished Parquet, Delta Lake, or Iceberg tables directly with no delimited text left behind ([PR #5271](https://github.com/BenchBox-dev/BenchBox/pull/5271), [PR #5339](https://github.com/BenchBox-dev/BenchBox/pull/5339)):

```bash
benchbox run --platform duckdb --benchmark tpch --scale 1 --table-format parquet
```

Native benchmark coverage matches v0.6.0; v0.6.1 adds direct table formats, physical layouts, split files, and Parquet loading on more platforms. See the [organized data generation guide](../usage/organized-data-generation.md) and the [v0.6.1 changelog](https://github.com/BenchBox-dev/BenchBox/blob/v0.6.1/CHANGELOG.md) for the full option matrix and platform limits.

Direct table generation has two exceptions:

- **TPC-DI:** It cannot generate or load Delta Lake or Iceberg. `benchbox run --table-format parquet` converts its input files to Parquet.
- **Organized Delta Lake and Iceberg tables:** If you sort, cluster, or partition some tables, BenchBox still writes the benchmark's other tables as delimited text first and converts them.

## Fix the generator, not the step after it

`benchbox-datagen` now writes final column types, Parquet files, and local Delta Lake and Iceberg metadata in one pass ([datagen PR #106](https://github.com/BenchBox-dev/benchbox-datagen/pull/106), [datagen PR #107](https://github.com/BenchBox-dev/benchbox-datagen/pull/107)).

Every attempt to reshape files in Python after generation broke down. [PR #5037](https://github.com/BenchBox-dev/BenchBox/pull/5037) tried to bound memory in a Python reorganization step and closed unmerged after review raised 116 issues. Even early Rust integration still had Python rewrite a Parquet file to fix one column type and read whole tables into memory to commit Delta and Iceberg. Both paths now run inside Rust, removing the extra read-and-rewrite passes.

## Time the largest case before you ship

Larger sorted pieces and one parallel merge ([datagen PR #115](https://github.com/BenchBox-dev/benchbox-datagen/pull/115)) let `benchbox-datagen` 0.4.10 sort H2ODB at scale factor (SF) 10 in 61.1 seconds, matching plain output (60.9 s) with identical bytes (GitHub-hosted 4-core AMD EPYC 9V74 Linux runner, Zstandard compression, medians of 3; SF sets dataset size, roughly 1 GB at SF 1 for TPC-H). A sort key that differs from generation order still adds real work: in the same runs, sorted TPC-H SF 10 took 51.3 seconds against 27.6 seconds plain.

| H2ODB SF 10 (`benchbox-datagen`, hosted 4-core Linux, medians of 3) | Plain | Sorted |
| --- | ---: | ---: |
| 0.4.9 (first Rust sort) | 62 s | 1,114 s |
| 0.4.10 (parallel merge) | 60.9 s | 61.1 s |

Our first Rust sort ([datagen PR #67](https://github.com/BenchBox-dev/benchbox-datagen/pull/67)) had missed that badly: in 0.4.9 it wrote tiny pieces, merged them on one thread, took 1,114 seconds (nearly 19 minutes), and peaked at 36 GB of temporary files. Its PR tests skipped timing even as a small test approached a full benchmark's time limit. BenchBox v0.6.0 never ran that sort because v0.6.0 passed no layout options to Rust; only standalone `benchbox-datagen` 0.4.7-0.4.9 users could hit it.

## Follow up the result that looks wrong

After `benchbox-datagen` 0.4.10 shipped, a hosted 4-core Linux check looked backwards: sorted ClickBench SF 10 finished in 31.7 seconds (median of 3), while plain ClickBench took 62.8 seconds. Extra sort work cannot make a run twice as fast, so the plain path had to be at fault.

We had fixed each earlier memory bug by adding another Parquet writer, leaving four in the library. Only sorted output used the newest writer, which encoded row groups (Parquet's horizontal row blocks) in parallel inside a memory cap; the slower plain writer had passed earlier reviews because it still beat Python.

We routed every Parquet path through that single parallel writer and deleted the other three ([datagen PR #119](https://github.com/BenchBox-dev/benchbox-datagen/pull/119), +500/-939 lines across code, tests, and docs). In a separate alternating run on hosted 4-core Linux, six SF 10 datasets ran 1.5 to 3.2 times as fast in 0.4.11 with identical bytes:

![Paired horizontal bar chart comparing benchbox-datagen 0.4.10 and 0.4.11 median plain Parquet generation times at SF 10 on hosted 4-core Linux across six datasets: ClickBench 64.66 to 20.02 s, H2ODB 65.26 to 27.22 s, AMPLab 25.50 to 10.63 s, Vector Search 34.29 to 18.81 s, synthetic NYC Taxi 28.29 to 16.66 s, and synthetic FlightData 94.65 to 63.34 s.](../images/v061_datagen_writer_speedup.png)

Parallel row-group encoding trades RAM for speed, so 0.4.11 used more memory. Other native benchmarks, including TPC-H and TPC-DS, changed by at most 8%, while TSBS DevOps ran about 3.5% slower (14.13 s to 14.62 s across eight extra alternating pairs at SF 10). BenchBox normally downloads real NYC Taxi data, and real FlightData from SF 0.1 up, so those two bars cover synthetic generation only.

[Post 25](2026-12-21-moving-generation-to-benchbox-datagen.md)'s fixed SHA-256 output digests made both rewrites low-risk: every digest check passed across 0.4.10 and 0.4.11, proving nobody's bytes changed.

## Split files first; add workers only when you need them

Pass `--file-layout parts=N` to split a table into multiple files in one ordinary run ([PR #5510](https://github.com/BenchBox-dev/BenchBox/pull/5510)). Reserve `benchbox datagen --datagen-part K/N` ([PR #5167](https://github.com/BenchBox-dev/BenchBox/pull/5167)) for spreading work across separate machines or retrying a single failed share; we have not timed it across real clusters.

We originally built multi-file output through `--datagen-part` because we overloaded the word "parts" for output files, worker shares, and sorted layouts alike, letting rules from one leak into the others. On one 10-core Mac generating TPC-H SF 10 delimited text with `benchbox-datagen` 0.4.6, four workers took 24.1 seconds plus 3.6 seconds to verify, against 20.6 seconds for one ordinary run.

## Check that both sides of a comparison did the work

Our comparison checks now fail unless both sides produce identical rows and values ([PR #5319](https://github.com/BenchBox-dev/BenchBox/pull/5319)), and speed tests alternate library versions on the same host ([datagen PR #119](https://github.com/BenchBox-dev/benchbox-datagen/pull/119)). We added both rules after withdrawing an early speed claim ([PR #5028](https://github.com/BenchBox-dev/BenchBox/pull/5028)) where all nine legacy SF 1 runs had written zero bytes of Parquet on a different processor.

Every timing above compares `benchbox-datagen` versions (0.4.6 through 0.4.11), not BenchBox v0.6.0 against v0.6.1: a fresh v0.6.0 install already accepts 0.4.11's faster writer, while v0.6.1 adds direct single-pass generation without duplicate text files.

## Try it on your own benchmark

To close the note from [post 26](2026-12-22-rebuilding-tpc-di-in-benchbox.md), BenchBox now sorts, clusters, or splits TPC-DI source files for non-standard evaluation runs (partitioning remains unsupported; see [TPC-DI input files](../usage/organized-data-generation.md#tpc-di-input-files)).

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
