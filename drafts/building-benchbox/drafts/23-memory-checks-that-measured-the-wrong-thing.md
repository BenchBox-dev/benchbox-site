---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: building-benchbox
post_number: 23
type: technical-challenge
tags: [benchbox, benchmarking, methodology, memory, macos, polars, tpc-ds]
meta_description: "Three memory checks in a benchmark runner each measured something other than the benchmark: host-wide swap, resident memory, and the wrong spill directory."
---

# Three memory checks that measured the wrong thing

> Our Polars version runner had rules for memory, swap, and disk spill. Each rule produced a number on every run, and each number described something other than the benchmark process.

**TL;DR**: Our 16 GiB Mac benchmark runner checked peak memory, swap, and disk spill on every run, and all three measured the wrong thing: RSS excluded swapped pages, `vm_stat` measured the whole host, and the spill check watched an empty directory. Each check returned plausible numbers until we tested it against a forced failure.

---

## Treat resource rules as measurements

To compare Polars releases, we wrote a runner that executes four analytical SQL benchmarks, TPC-H, TPC-DS, Star Schema Benchmark (SSB), and ClickBench, on each release and engine setting, three rounds each. The host is an Apple M4 with 16 GiB of RAM, where TPC-DS at scale factor 10 (about 10 GB of raw data) does not always fit in memory. The runner therefore enforced rules to keep memory-starved runs out of the results.

Every rule produced clean numbers, and it took a second pass over our own analysis to notice three of them measured the wrong thing. This post explains what broke, how we caught it, and what we changed; the Polars performance results live in a separate study.

## Audit every threshold your runner enforces

The runner sampled the benchmark process tree once per second and applied three rules:

| Rule | Threshold | Intended meaning |
| --- | --- | --- |
| Memory limit | 14 GiB peak resident memory | The run used more memory than the host can give it |
| Swap limit | 1 GiB of swap growth | Swapping slowed the run, so its timing is not comparable |
| Safety monitor | 6 GiB of swap growth, or sustained critical memory pressure | Stop the run before it locks up the machine |

It also sampled disk spill so a run that finished by spilling could be distinguished from one that fit in RAM.

## Measure physical footprint instead of RSS on macOS

The memory limit compared 14 GiB against peak resident set size (RSS), summed across the process tree.

Across three full runs of the matrix (432 benchmark runs total: 120 in round 1 and 156 each in rounds 2 and 3), peak RSS never exceeded 8.9 GiB. The 14 GiB limit never fired, even during runs where the machine swapped out 10.4 GiB.

RSS counts only pages currently resident in physical RAM. On macOS, compressed or swapped-out pages drop out of RSS at the exact moment a process hits memory pressure. The harder a run pushed against RAM, the smaller its RSS looked. A 14 GiB RSS gate on a 16 GiB Mac could never trigger.

## Separate host-wide swap counters from process blame

The swap limit read the `Swapouts` counter from macOS's `vm_stat` tool before and after each run and discarded any run where the counter grew by more than 1 GiB.

`vm_stat` tracks the entire machine. Its counter grows whenever any process swaps, whether the benchmark caused it or not. This rule decided more outcomes than any other:

- In round 1, TPC-H runs on two Polars releases were discarded by small margins (1.36 GiB in one round; 1.77 and 1.42 GiB in two rounds), while their other rounds finished under the limit.
- In round 2, Polars 2.1.0 finished every TPC-DS query in all six rounds while the machine swapped 1.0 to 5.9 GiB with other work running on the host. All six runs were discarded.

A run overlapping heavy swap is not a clean timing, whoever caused it. Recording that discard as "this release failed the memory rule," however, blames the benchmark process for a host-wide counter.

To separate the two, we cleared the machine and reran all 156 benchmarks. On the quiet host, Polars 2.0.0 ran TPC-DS with at most 0.014 GiB of swap growth. Polars 2.1.0 still swapped 0.25 to 4.25 GiB in every round, discarding four of its six runs. The signal about 2.1.0 was real, but proving it took a two-hour rerun and a comparison rather than a direct measurement.

## Force a spill to verify your spill directory

Polars 2.0.0 enabled out-of-core execution by default[^1], allowing the streaming engine to write intermediate data to disk when memory runs short. We wanted to know whether 2.0.0 finished TPC-DS on 16 GiB because it used less memory or because it spilled.

The runner set `POLARS_TEMP_DIR` to a fresh directory per run and measured its size. Across all 120 runs in round 1, it read 0.0 GiB. Our analysis took that zero at face value and claimed 2.0.0 finished TPC-DS without spilling.

A zero across 120 runs on engines with different memory profiles should have raised doubts. A month later we checked Polars' source code: Polars' default spill path is `polars-{USER}/spill` under the process temporary directory (`TMPDIR`), not `POLARS_TEMP_DIR`[^2].

We verified it in five lines by pointing `POLARS_TEMP_DIR` and `TMPDIR` at two empty directories, setting a 200 MB out-of-core memory budget, and running a 12-million-row streaming sort on Polars 2.0.0:

```bash
POLARS_TEMP_DIR=/tmp/p_temp TMPDIR=/tmp/p_tmp POLARS_OOC_MEMORY_BUDGET_MB=200 \
  python -c "import polars as pl; n=12_000_000; \
  pl.LazyFrame({'k': pl.int_range(0, n, eager=True).shuffle(), 'v': pl.int_range(0, n, eager=True)}) \
  .sort('k').collect(engine='streaming')"
du -sh /tmp/p_temp /tmp/p_tmp/polars-*/spill
```

| Directory | Peak size |
| --- | --- |
| `POLARS_TEMP_DIR` | 0 bytes |
| `TMPDIR` | 1.04 GiB (1.12 GB), all under `polars-{USER}/spill` |

Our runner had been watching an empty directory. We withdrew the zero-spill claim and updated the runner ([PR #4204](https://github.com/BenchBox-dev/BenchBox/pull/4204)) to isolate `TMPDIR` per run and sample `polars-*/spill` every second while queries execute. In the November 2026 reruns, Polars 2.0.0 did not spill on TPC-DS SF 10, while Polars 2.1.0 spilled about 0.5 GiB in every default and streaming round.

## Match stop-rule sampling cadence to your threshold

The safety monitor was designed to halt runs at 6 GiB of swap growth, but it evaluated its rule only every fifth one-second sample. Waiting for three consecutive critical readings took about 15 seconds, letting runs swap to 10.4 GiB before stopping. Those runs were discarded either way, yet our methodology described a 6 GiB threshold the code never enforced tightly.

## Test every check against a known failure

Every check returned a plausible value (below-limit RSS, rising swap on heavy workloads, and zero spill) because we never tested any of them against a known answer. Forcing a spill once would have broken the spill check before the first matrix ever ran.

The second lesson is to name every rule after what it actually reads. "Swap limit, 1 GiB" implies a process measurement; "Host-wide swap-out growth above 1 GiB during the run" states the exact boundary.

## Review what is fixed and what stays open

Fixed:

- **Spill path and tests** ([PR #4204](https://github.com/BenchBox-dev/BenchBox/pull/4204)): the runner isolates `TMPDIR` per run, samples `polars-*/spill` once per second, and validates the path with unit tests and live Polars runs.
- **Physical memory footprint** ([PR #4668](https://github.com/BenchBox-dev/BenchBox/pull/4668)): replaces the unreachable 14 GiB RSS gate by sampling `tree_footprint_bytes` every second (including compressed and swapped pages on macOS) and aborting any run above 11 GiB on a 16 GiB host (leaving 5 GiB for macOS and headroom), logging the abort while the rest of the matrix continues.
- **Honest reporting**: our published methodology and findings name the results decided by the host-wide swap counter, label unreported runs with their reason instead of calling them failures, and drop every zero-spill claim based on the old directory.

Still open:

- **Per-process swap attribution on macOS**: host-wide swap discards still require a quiet-host rerun to prove the benchmark caused the swap.
- **Per-second swap and pressure checks**: `tree_footprint_bytes` now samples every second, while the separate host swap-growth and pressure checks still evaluate on a slower cadence.
- **Continuous host-quiet monitoring**: checking that the machine is idle before a matrix starts does not detect background work that wakes up mid-run.

## Reproduce the macOS test environment

- **Hardware**: Apple M4, 16 GiB RAM, macOS.
- **Software**: Polars 2.0.0 and 2.1.0; BenchBox matrix runner with fixes in [PR #4204](https://github.com/BenchBox-dev/BenchBox/pull/4204) and [PR #4668](https://github.com/BenchBox-dev/BenchBox/pull/4668).
- **Workloads**: TPC-H, TPC-DS, SSB, and ClickBench at SF 10 across 432 total runs (120 in round 1, 156 each in rounds 2 and 3).

## Verify resource checks before trusting their numbers

A resource rule in a benchmark is a measurement too, and it needs the same verification as a timing. Read where the engine writes, force the failure condition you want to detect, and confirm the counter moves. If you maintain a benchmark harness on macOS and have a reliable way to attribute swap to one process tree, we would like to hear about it.

---

## References

[^1]: [Polars 2.0.0 release notes](https://github.com/pola-rs/polars/releases/tag/py-2.0.0) - "Enable OOC by default with 80% of available RAM as threshold" (#29741), accessed November 2026
[^2]: [`spill_path.rs` at tag `py-2.0.0`](https://github.com/pola-rs/polars/blob/py-2.0.0/crates/polars-config/src/spill_path.rs) - Polars source, accessed November 2026

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
