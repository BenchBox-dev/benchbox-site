---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: trusting-benchmark-results
post_number: 4
type: technical-challenge
tags: [benchbox, benchmarking, methodology, memory, macos, polars, tpc-ds]
meta_description: "Three memory checks in a benchmark runner each measured something other than the benchmark: host-wide swap, resident memory, and the wrong spill directory."
---

# Three memory checks that measured the wrong thing

Our Polars benchmark runner checked peak memory, swap, and disk spill on every run. Every rule printed clean numbers, and all three measured something other than the benchmark process.

**TL;DR**: On a 16 GiB Mac running a six-release Polars matrix (1.31.0 through 2.1.0), RSS excluded swapped pages, `vm_stat` counted whole-host swap, and the spill monitor watched an empty directory. Test every harness check against a forced failure before trusting its numbers.

---

## Audit every threshold your runner enforces

To compare our six-release Polars matrix (run 1 covered five releases before 2.1.0; runs 2 and 3 covered all six, and the examples below focus on 1.44.2, 2.0.0, and 2.1.0) across TPC-H, TPC-DS, Star Schema Benchmark (SSB), and ClickBench at SF 10 on a 16 GiB Apple M4 Mac, our runner sampled the benchmark process tree once per second and applied three rules plus a disk-spill monitor:

| Rule | Threshold | Intended meaning |
| --- | --- | --- |
| Memory limit | 14 GiB peak resident memory | The run used more memory than the host can give it |
| Swap limit | 1 GiB of swap growth | Swapping slowed the run, so its timing is not comparable |
| Safety monitor | 6 GiB of swap growth, or sustained critical memory pressure | Stop the run before it locks up the machine |

The Polars performance results live in a separate study; this post focuses on what broke in the runner itself.

## Measure physical footprint instead of RSS on macOS

The memory limit compared 14 GiB against peak resident set size (RSS), summed across the process tree. Across three full matrix runs (432 benchmark executions: 120 in run 1, and 156 each in runs 2 and 3), the 14 GiB RSS gate did not trigger in these runs, even while the machine swapped out 10.4 GiB.

RSS counts only pages currently resident in physical RAM. On macOS, compressed or swapped-out pages drop out of RSS at the exact moment a process hits memory pressure. The harder a run pushed against RAM, the smaller its RSS looked.

## Check which process caused the swap

The swap limit read the `Swapouts` counter from macOS's `vm_stat` tool before and after each run and discarded any run where the counter grew by more than 1 GiB. Because `vm_stat` tracks the entire machine, any background process can trip the limit:

- In matrix run 1, TPC-H repetitions on two Polars releases were discarded by small margins (1.36 GiB in one repetition; 1.77 and 1.42 GiB in two repetitions), while their other repetitions stayed under 1 GiB.
- In matrix run 2, Polars 2.1.0 finished every TPC-DS query across all six default and streaming repetitions while the shared host swapped 1.0 to 5.9 GiB. All six were discarded.

A run overlapping heavy swap is not a clean timing, whoever caused it. Labeling that discard as "this release failed the memory rule," however, blames the benchmark process for a host-wide counter.

Clearing the machine and rerunning all 156 benchmarks took 74 minutes. On the quiet host, Polars 2.0.0 ran default and streaming TPC-DS with at most 0.014 GiB of swap growth, while Polars 2.1.0 still swapped 0.25 to 4.25 GiB across those six repetitions (discarding four of six). Proving the signal took a dedicated quiet-host rerun rather than a direct process measurement.

## Force a spill to verify your spill directory

Polars 2.0.0 enabled out-of-core execution by default[^1]. Our runner set `POLARS_TEMP_DIR` to a fresh directory per run, read 0.0 GiB across all 120 executions in matrix run 1, and our first draft claimed 2.0.0 finished TPC-DS without spilling.

A month later we checked Polars' source (`crates/polars-config/src/spill_path.rs`, which handles macOS and Linux paths separately)[^2]: on macOS, Polars' default spill path is `polars-{USER}/spill` under the process temporary directory (`TMPDIR`), **not** `POLARS_TEMP_DIR`.

We verified this directly on Polars 2.0.0: we pointed `POLARS_TEMP_DIR` and `TMPDIR` at two empty directories, capped out-of-core memory at 200 MB (`POLARS_OOC_MEMORY_BUDGET_MB=200`), limited Polars to four threads (`POLARS_MAX_THREADS=4`), sorted 12 million rows (two integer columns and one string column) on two keys with `collect(engine="streaming")`, and sampled both directories every 20 ms while the query ran (spill files disappear as soon as the query exits):

| Directory | Peak size |
| --- | --- |
| `POLARS_TEMP_DIR` | 0 bytes |
| `TMPDIR` | 1.04 GiB (1.12 GB), all under `polars-{USER}/spill` |

We withdrew the zero-spill claim and updated the runner ([PR #4204](https://github.com/BenchBox-dev/BenchBox/pull/4204)) to isolate `TMPDIR` per run and poll `polars-*/spill` every second while queries execute. In the November 2026 reruns, Polars 2.0.0 did not spill on TPC-DS SF 10, while Polars 2.1.0 spilled about 0.5 GiB in every default and streaming repetition.

## Match stop-rule sampling cadence to your threshold

The safety monitor checked swap growth every five seconds, so a run could cross the 6 GiB limit between checks; we recorded as much as 10.4 GiB before halting. The separate memory-pressure rule waited for three consecutive critical readings at that five-second cadence, taking roughly 15 seconds.

## Test every check against a known failure

Every check returned plausible numbers because we never tested any of them against a forced failure. Name every rule after what it actually reads ("Host-wide swap-out growth above 1 GiB" rather than "Swap limit, 1 GiB"), and verify it moves under a synthetic fault before running a matrix.

What changed and what remains open:

- **Fixed ([PR #4204](https://github.com/BenchBox-dev/BenchBox/pull/4204))**: isolates `TMPDIR`, polls `polars-*/spill` every second, and verifies spill detection in tests.
- **Fixed ([PR #4668](https://github.com/BenchBox-dev/BenchBox/pull/4668))**: replaces the 14 GiB RSS gate with `tree_footprint_bytes` (including compressed and swapped pages on macOS), sampled every second with an 11 GiB abort cap on 16 GiB hosts.
- **Still open**: per-process swap attribution on macOS, per-second cadence for the separate host swap-growth and pressure checks, and continuous host-quiet checks while a matrix is running.

## Reproduce the macOS test environment

- **Hardware**: Apple M4, 10 cores, 16 GiB RAM, macOS 27.0.1 (`arm64`), Python 3.12.
- **Software**: Full six-release matrix covering Polars 1.31.0, 1.35.2, 1.40.1, 1.44.2, 2.0.0, and 2.1.0 (1.31.0 through 2.0.0 in run 1; all six in runs 2 and 3; examples focus on 1.44.2, 2.0.0, and 2.1.0); BenchBox matrix runner with [PR #4204](https://github.com/BenchBox-dev/BenchBox/pull/4204) and [PR #4668](https://github.com/BenchBox-dev/BenchBox/pull/4668).

If you maintain a benchmark harness on macOS and have a reliable way to attribute swap-outs to a single process tree, [open an issue](https://github.com/BenchBox-dev/BenchBox/issues) and share it.

---

## References

[^1]: [Polars 2.0.0 release notes](https://github.com/pola-rs/polars/releases/tag/py-2.0.0) - "Enable OOC by default with 80% of available RAM as threshold" (#29741), accessed November 2026
[^2]: [`spill_path.rs` at tag `py-2.0.0`](https://github.com/pola-rs/polars/blob/py-2.0.0/crates/polars-config/src/spill_path.rs) - Polars source (macOS vs Linux default spill paths), accessed November 2026
