---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: building-benchbox
post_number: 25
type: architecture-design
requires_release: 0.6.0
tags: benchbox, benchmarking, data-generation, rust, tpc-h, tpc-ds, tpc-di, architecture
meta_description: "BenchBox 0.6.0 moves data and query generation to benchbox-datagen, a Rust library with Python wheels: why the move happened, what shipped, and what remains."
---

# Moving BenchBox Data and Query Generation to Rust

> BenchBox 0.6.0 replaces its bundled C tools, DIGen and Python generators with one Rust library, benchbox-datagen. Here is why BenchBox moved, what the library covers, and what remains to retire.

**TL;DR**: Every old generator had failed us in its own way: a macOS `dbgen` build that changed TPC-H answers, a Windows `dsdgen` that always wrote scale factor 1, a Java dependency for TPC-DI, and Python generators that needed up to 2 minutes or 3 GiB at scale factor 1. benchbox-datagen is one library with Python wheels for 8 platforms that generates the data and the queries, and it is checked byte for byte against the tools it replaces. BenchBox 0.6.0 uses it by default, removes DIGen and the legacy Vector Search generator, and keys compatibility on per-benchmark output contracts. Retiring the remaining C tools and Python generators is still ahead.

---

## Introduction

BenchBox generates the data and the queries for each benchmark it runs. Until BenchBox 0.6.0, that meant three kinds of generator: the TPC's C programs (`dbgen` and `qgen` for TPC-H, `dsdgen` and `dsqgen` for TPC-DS), DIGen, a Java program, for TPC-DI, and Python code we wrote for everything else.

Over three weeks in November and December 2026 we built a Rust library, benchbox-datagen, to replace all of them[^repo]. The first pull request merged on 2026-11-26, and version 0.1.0 reached PyPI on 2026-11-30. Version 0.4.4 shipped on 2026-12-16 and 0.4.5 followed on 2026-12-18 with per-benchmark output contracts. This post covers why BenchBox moved, what the library does, what users get in 0.6.0, and the dependency mistake that cost a red build along the way.

Two terms first. The scale factor (SF) is how a benchmark sizes its data; for TPC-H, SF 1 is about 1 GB. A golden digest is a SHA-256 hash of a generated file that we committed ahead of time, so that any later change in the bytes shows up as a failing test.

## Why BenchBox replaced the old generators

### Compiled tools that changed the answers

BenchBox shipped precompiled `dbgen` and `dsdgen` for each operating system. Building and checking C binaries on every platform proved fragile. A compiler's `-O2` optimization exposed undefined behavior in the macOS `dbgen`, and that invalidated published TPC-H results[^adr]. The CHANGELOG entry for 0.4.2 describes the effect: the macOS build wrote non-canonical supplier and customer addresses, so TPC-H Q2, Q10, Q15 and Q20 returned different values. On Windows, `dsdgen` ran at scale factor 1 whatever the requested scale until its options were passed correctly[^changelog]. BenchBox regenerates every cache that either binary wrote.

The platforms also disagreed in smaller ways. Until 0.3.1 the Linux and Windows `dbgen` wrote a stray trailing delimiter that the macOS one did not, so `.tbl` files had a different column count by platform. TPC-DS below scale factor 1 needed patched `dsdgen` binaries that BenchBox had to build and bundle itself.

### Java for TPC-DI

DIGen, the TPC-DI data generator, needs a Java runtime and a TPC download. Running it in BenchBox meant a user-installed Java 8.

### Python generators that hit a wall

Our own generators were slow and large. Our baseline run on a 10-CPU Mac with 16 GiB (one run each, one process) measured generation at SF 1:

| Benchmark | Legacy generation, SF 1 | Legacy peak memory |
|---|---:|---:|
| `h2odb` | 120.6 s | 166 MiB |
| `tpch_skew` | 43.6 s | 451 MiB |
| `joinorder_synthetic` | 17.5 s | 3,133 MiB |
| `amplab` | 15.8 s | 1,423 MiB |

The delimited-to-Parquet converter, run on the output, failed outright for four of the eleven benchmarks (`tsbs_devops`, `vector_search`, `coffeeshop` and `joinorder_synthetic`)[^adr].

### Query generation had the same problem

Data was half of it. The TPC's `qgen` and `dsqgen` are C programs too. If any C tool stays, the compile pipeline, the platform matrix and the bundled binaries stay with it. We decided that the pipeline retires only if every TPC binary goes, so query generation moved into the library as well.

### The probe that made it credible

Before building anything we tested the open-source Rust crates from `tpcgen-rs`. At SF 0.01, 0.1 and 1, all 8 TPC-H tables matched `dbgen` byte for byte, and at SF 1 all 24 TPC-DS tables matched `dsdgen`. On the same Mac, SF 1 took 12.9 s with `dbgen` and 55.7 s with `dsdgen`, one process each. The Rust crates took 3.4 s and 5.1 s on one thread, and 1.3 s and 0.9 s on all 10[^adr]. That is a measurement of the upstream command-line tool, not of our library, but our library builds on the same crates.

## What benchbox-datagen covers

benchbox-datagen is a Rust workspace of three crates: the generators, the Parquet and delimited writers, and a PyO3 module that exposes them to Python. Wheels for macOS (x86_64, arm64), Linux (glibc and musl, x86_64 and aarch64) and Windows (AMD64, ARM64) are on PyPI, 8 in all.

It generates:

| Benchmark | Notes |
|---|---|
| TPC-H | Any scale factor. Refresh sets match `dbgen -U` byte for byte. |
| TPC-DS | Scale factors from 0.009 up. Below that the library raises an error. Refresh sets match `dsdgen -update`. |
| TPC-DS OBT | The one-big-table benchmark, computed directly from the TPC-DS generator algorithms. No join, no intermediate files, no database. |
| TPC-DI | A port of DIGen 1.1.0 that writes the same file tree, byte for byte. |
| SSB | Follows the Star Schema Benchmark specification. |
| Vector Search | Sized by output bytes, not a fixed row count. |
| Others | `amplab`, `clickbench`, `coffeeshop`, `flightdata`, `h2odb`, `joinorder_synthetic`, `nyctaxi`, `tpch_skew`, `tsbs_devops`. |

The library also ports TPC-H `qgen` and TPC-DS `dsqgen`, so the same package produces the queries. The TPC query templates and distributions stay in BenchBox and are passed in at call time.

Output options address what we hit with the old tools:

- **Multi-part files.** `lineitem.tbl.3` is part 3 of a split table, with the same names BenchBox always used.
- **Row groups bounded by bytes.** A Parquet row group holds up to 122,880 rows, and for very wide float vectors a 128 MiB cap applies, so a 131,072-dimension vector table no longer produces oversized groups[^dg63].
- **Compression while writing.** gzip or zstd is applied as each part is written, with no uncompressed copy on disk.
- **Thread-independent bytes.** The synthetic generators work in blocks of 65,536 rows, and each block draws from its own random stream. One thread or ten produces the same file.

## Verifying output parity

For TPC-H and TPC-DS the oracle is the old tool. A required check on library pull requests compares the SHA-256 of every delimited table with the bundled `dbgen` and `dsdgen` at one thread and at the default thread count, and compares Parquet output with the old tools' data in both directions with `EXCEPT ALL` in DuckDB. At SF 10 the delimited bytes of all 8 TPC-H and all 24 TPC-DS tables are identical to the old tools'.

Fractional TPC-DS scales were the one place the open-source crates disagreed with our patched `dsdgen`: 17 of 24 tables differed at SF 0.01. We carry a 73-line patch that lets the caller supply each table's row count, submitted upstream as `tpcgen-rs` pull request 677. A second carried patch keeps four distinct suppliers per part at fractional TPC-H scales, and there native TPC-H differs from `dbgen` for SF from 0.0102 up to, but not including, 0.0241, because `dbgen` itself repeats a supplier in that range[^adr].

For TPC-DS OBT the oracle was our previous join-based build. Native output and the old build return 0 rows in both directions of `EXCEPT ALL`, with the same 715 column types[^dg47]. TPC-DI is checked file by file against a DIGen reference run, and CI repeats that check on all 8 wheel platforms with Java removed from the path[^dg64]. Query generation is checked against a frozen corpus of outputs from the C `qgen` and `dsqgen`, which CI replays without any C binary.

For the synthetic benchmarks there is no older tool whose bytes we must match, so the golden digests are the contract: they are committed, and any change in output is a deliberate version bump that refreezes them.

## What users get

**Install.** `pip install benchbox-datagen` is enough, and BenchBox 0.6.0 depends on it by default, so no `native-datagen` extra is needed. There is no compiler step and no Java for TPC-DI. `--datagen-backend legacy` still selects the old generators where they exist[^changelog].

**Speed.** We measure on hosted GitHub Linux runners against budgets set per benchmark. SF 1 for TPC-H and TPC-DS must finish within 5 s, SF 10 within 60 s as delimited text and 40 s as Parquet. The hosted pool mixes CPU types, so the measured times depend on which runner a job lands on[^pr5081]:

| SF 1, hosted Linux | TPC-H delimited | TPC-H Parquet | TPC-DS delimited | TPC-DS Parquet |
|---|---:|---:|---:|---:|
| Intel Xeon runner | 2.44 s | 2.51 s | 2.8-3.1 s | not recorded |
| AMD EPYC 7763 runner | 3.47-3.57 s | 3.64-3.66 s | 4.51-4.65 s | 4.28-4.30 s |

These are not comparable with the Mac baselines above, since the hosts differ. Vector Search has its own budgets, 10 s for delimited and 8 s for Parquet at SF 1, because with the 0.4.4 wheel its slowest widths took 7.5 s delimited and 6.1 s as Parquet on hosted Linux[^pr5104].

**TPC-DI without Java.** We ran the published 0.3.0 wheel and DIGen 1.1.0 on the same 4-CPU Linux runner at each scale, three runs each:

| TPC-DI scale | Native median | DIGen median | Native peak memory |
|---|---:|---:|---:|
| 3 | 3.02 s | 11.01 s | 176 MiB |
| 10 | 7.97 s | 18.49 s | 451 MiB |
| 100 | 122.95 s | 146.82 s | 4,501 MiB |

The runners differ between scales, so compare within a row[^dg64]. The first native version was slower than DIGen at SF 100 on a Mac (71.7 s against 57.1-57.6 s). Profiling found idle cores and 128-bit arithmetic in the update permutations, and fixing both brought it to 43.4-50.4 s with identical output[^dg43].

**Sizes that match what you ask for.** Vector Search used to write a fixed number of vectors, so narrow vectors produced far more data than wide ones. At SF 1 with library 0.4.3, 1-dimension vectors wrote 4.96 GB against 1.34 GB at 128. The 0.4.4 library sizes the table by modeled row size. The delimited output at SF 1 is now 1.31 GB at 1 dimension, 1.34 GB at 128 and 1.34 GB at 1,536, with 34,599,983, 1,000,000 and 81,270 vectors respectively[^dg72].

**Errors instead of silent switches.** A request the library cannot honor used to fall back to a legacy generator without notice. Now it fails with an error that names the option: TPC-DI with data organization, or Vector Search above 65,536 dimensions. An explicit `--datagen-backend legacy` still works where a legacy generator exists. TPC-DI, Vector Search and TPC-DS OBT have none[^pr5094][^pr5123].

**Rankings follow evidence.** BenchBox holds a result as unranked when its queries came from a library version without parity evidence. Native SSB data differs from what the legacy generator wrote, so SSB baselines are rerun, and published TPC-DS OBT results are rerun once after the switch[^changelog].

## From exact pins to output contracts

The first dependency decision was the wrong shape. We pinned the library to an exact version, because exact pins are the cautious way to adopt a new generator. Moving to 0.4.4 for the Vector Search change broke the main development branch CI. In one run, 28 tests failed, all for TPC-DS OBT, with the message that the reference no longer matched the query generation. The row counts and the data checksums were identical. Only the version stamps, a query-generation hash and one data identity hash had changed[^pr5109].

Regenerating the SF 1 reference was the slow part: it takes longer than the 6-hour limit of a hosted job, so the fix, regenerated references, was produced locally. A review of the exact pin found the general problem. Every bump touched about 11 files that name the version, plus the stamped references, even when the output was identical. The version says that something changed, not what.

The replacement is output contracts: the library exports, for each benchmark, a table from golden case to digest, and promises that a patch release never changes or removes a case. BenchBox 0.6.0 pins a range, `>=0.4.5,<0.5`, keeps an append-only contract registry of the cases it relies on, and freezes the 0.1.0-0.4.4 verdict tables so older bundles validate unchanged[^pr5111][^pr5133].

## What is still to come

TPC-DI, Vector Search and TPC-DS OBT are already native-only in BenchBox 0.6.0: DIGen and Java discovery were removed in `#5123`, the NumPy Vector Search generator was removed in `#5094`, and TPC-DS OBT never had a legacy path.

The remaining legacy generators retire in stages, each under its own conditions:

- **The C tools and the compile pipeline** go after the native replacements preserve every supported operation and the published query parameters replay through the library without the C tools. A runtime without a supported wheel, or a scale that works today, blocks retirement.
- **The legacy Python generators** go after their native replacements pass validation and the affected published results are rerun.

## Try it

Install the library and ask it for row counts and a table:

```bash
$ pip install benchbox-datagen
$ python -c "import benchbox_datagen as d; print(d.row_counts('tpch', 1.0)['lineitem'])"
6001215
```

Write TPC-H at SF 1 as Parquet:

```python
import benchbox_datagen

files = benchbox_datagen.write_tables("tpch", 1.0, "out/tpch_sf1", format="parquet")
for f in files:
    print(f.table, f.rows, f.bytes)
```

If you maintain a benchmark and have already moved off a bundled generator, we would like to hear what broke on the way. [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues).

---

## References

[^repo]: [benchbox-datagen](https://github.com/BenchBox-dev/benchbox-datagen) - BenchBox-dev, repository and README, accessed December 2026
[^adr]: BenchBox `benchbox-datagen` architecture decision record, baselines of 2026-11-23 and validation probes of 2026-11-24
[^changelog]: [BenchBox CHANGELOG](https://github.com/BenchBox-dev/BenchBox/blob/main/CHANGELOG.md) - entries for 0.3.1, 0.4.2 and 0.6.0, accessed December 2026
[^dg63]: [benchbox-datagen pull request 63](https://github.com/BenchBox-dev/benchbox-datagen/pull/63) - Bound incremental Parquet row groups by bytes
[^dg47]: [benchbox-datagen pull request 47](https://github.com/BenchBox-dev/benchbox-datagen/pull/47) - Generate the TPC-DS one big table natively
[^dg64]: [benchbox-datagen pull request 64](https://github.com/BenchBox-dev/benchbox-datagen/pull/64) - Verify TPC-DI without Java on all eight wheel platforms
[^dg43]: [benchbox-datagen pull request 43](https://github.com/BenchBox-dev/benchbox-datagen/pull/43) - Speed up TPC-DI generation
[^dg72]: [benchbox-datagen pull request 72](https://github.com/BenchBox-dev/benchbox-datagen/pull/72) and [BenchBox pull request 5021](https://github.com/BenchBox-dev/BenchBox/pull/5021) - Vector Search sized by output size. The 1.31 to 1.34 GB figures are the `output_bytes` of the hosted-Linux CI run 49896986180
[^pr5081]: [BenchBox pull request 5081](https://github.com/BenchBox-dev/BenchBox/pull/5081) - Raise the hosted Linux SF 1 wall budget to 5 s
[^pr5104]: [BenchBox pull request 5104](https://github.com/BenchBox-dev/BenchBox/pull/5104) - Judge Vector Search option runs on Linux against hosted budgets
[^pr5094]: [BenchBox pull request 5094](https://github.com/BenchBox-dev/BenchBox/pull/5094) - Fail by name instead of switching to legacy
[^pr5109]: [BenchBox pull request 5109](https://github.com/BenchBox-dev/BenchBox/pull/5109) - Regenerate the TPC-DS OBT row-count references for benchbox-datagen 0.4.4
[^pr5111]: [BenchBox pull request 5111](https://github.com/BenchBox-dev/BenchBox/pull/5111) - Key benchbox-datagen compatibility on output contracts
[^pr5123]: [BenchBox pull request 5123](https://github.com/BenchBox-dev/BenchBox/pull/5123) - Remove the legacy DIGen generator from TPC-DI
[^pr5133]: [BenchBox pull request 5133](https://github.com/BenchBox-dev/BenchBox/pull/5133) - Key benchbox-datagen compatibility on output contracts (`benchbox-datagen>=0.4.5,<0.5`)

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
