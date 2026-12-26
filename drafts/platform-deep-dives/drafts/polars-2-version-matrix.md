---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: platform-deep-dives
type: benchbox-in-action
tags: polars, dataframe, versions, tpc-h, tpc-ds, ssb, clickbench, benchmarking
meta_description: "We ran 181 queries on Polars 1.44, 2.0 and 2.1. With default settings, 2.x took 48% to 52% less time than 1.44 on SSB and ClickBench."
---

# How fast are Polars 2.0 and 2.1? Four benchmarks against 1.44

> With default settings, Polars 2.0 and 2.1 took about half the time of 1.44 on SSB and ClickBench in our tests. Most of that comes from the new default engine.

**TL;DR**: With default settings, Polars 2.0 and 2.1 took 48% to 52% less time than 1.44 on SSB and ClickBench. Much of the gain comes from the new default engine: 1.44 with the streaming engine already took 42% to 43% less time. We measured no speed gain on the in-memory engine. On TPC-DS, 2.0 with default settings finished every run and 2.1 did not. Porting the 181 queries we tested took three small fixes. This post covers Polars 1.44.2, 2.0.0 and 2.1.0. Polars 2.2.0 came out on 2026-11-24 and we have not measured it.

---

## Introduction

Polars 2.0 came out on 2026-10-06, 2.1 on 2026-10-25 and 2.2 on 2026-11-24[^1]. The Polars team says the release changes defaults more than it adds features: "We don't aim to make a big feature release of Polars 2.0. In fact we hope it to be a boring experience for you."[^2]

We wanted to know how fast 2.x is and how much work the move from 1.x takes. So we ran four benchmarks on Polars 1.44, 2.0 and 2.1: TPC-H, TPC-DS, SSB and ClickBench. All tests read Parquet files on a laptop with 16 GiB of memory.

The biggest change is the engine. The engine is the part of Polars that runs a query, and Polars has two. The in-memory engine loads all the data a query needs at once. The streaming engine works through the data in batches.

The engine you get depends on how you write your code:

- **Eager code** runs each step straight away, for example `pl.read_parquet(...)` followed by `df.filter(...)`. It uses the in-memory engine.
- **`collect()` queries** build a plan first, for example with `pl.scan_parquet(...)` or `df.lazy()`, and run when you call `collect()`. In 1.x they used the in-memory engine. In 2.x they use the streaming engine.

All our tests are `collect()` queries.

## Findings by starting point

These results cover 1.44.2, 2.0.0 and 2.1.0. They say nothing about 2.2.0.

- **You call `collect()` and do not set an engine:** 2.0 and 2.1 took 48% to 52% less time than 1.44 on SSB and ClickBench. TPC-H has no 1.44 default result to compare with. Row order can change on 2.x, and our benchmarks do not show it.
- **You already pass `engine="streaming"`:** 2.x took 12% to 26% less time than 1.44 with the same engine, with about the same or more peak memory.
- **You keep the in-memory engine:** where both versions had results, 2.x was not faster than 1.44 with its defaults. Eager code uses this engine too, but we did not test eager code.
- **You run large `group_by` queries close to your memory limit:** on TPC-DS, 2.0 finished with its defaults and 2.1 went past our memory limit. One query needed far more memory on 2.1 than on 2.0.
- **Your pipelines sometimes run out of memory:** 2.x can use disk as overflow, and this is on by default. In 2.1 it covers sorting, `group_by` and window functions. Joins were added in 2.2.0, which we did not measure.

## Breaking changes in 2.0

The migration guide lists every change[^3]. These are the four main ones.

**`collect()` uses the streaming engine.** So does SQL that you run with `pl.sql(..., eager=True)`[^3].

**Row order can change.** The streaming engine does not keep rows in their original order through `join`, `group_by` and `unpivot`. The guide warns: "This change may silently impact the results of your pipelines."[^3] If your code needs a particular order, sort the result or pass `maintain_order`:

```python
left.join(right, on="k", how="left", maintain_order="left").collect()
```

**Some conversions now fail with an error.** Polars used to convert types quietly in a few places. For example, `is_in` no longer converts both sides to a shared type. To turn a string into a date, you now call `.str.to_date()`[^2].

**Old APIs are removed.** Examples are `melt`, `with_row_count`, `LazyFrame.fetch` and the `rechunk=` argument of the file readers[^3]. The error message tells you what to use instead[^2].

To keep the in-memory engine on 2.x[^3]:

```python
pl.Config.set_engine_affinity("in-memory")   # whole process
lf.collect(engine="in-memory")               # one query
```

## Memory is no longer a hard limit

Polars now spills to disk when memory runs out. A query that exceeds available memory can still finish, more slowly, instead of failing. This change matters most if you run Polars pipelines on a schedule, where an overnight run that outgrows memory fails with nobody watching.

From 2.0, the streaming engine tracks how much memory it is using. When that passes 80% of the memory available, it moves part of its working data to disk and reads it back when needed[^4]. Inside a container, "available" means the container's limit. This is on by default, and Polars will use up to 64 GB of disk for it[^4].

So far disk spill covers these operations:

- **In 2.0:** sorting[^4]
- **In 2.1:** `group_by` and window functions[^5]
- **In 2.2.0, which we did not measure:** joins[^6]

We forced it with a small test. We sorted 12 million rows while allowing Polars 200 MB of memory. Polars 2.0 finished the sort and wrote 1.12 GB to disk on the way.

Two things to know before you rely on it:

- **Polars can still go past the threshold.** One of our queries used 7.6 GiB with the limit set to 4 GB. The memory section below has the details.
- **The disk files need room.** On our machine they went to `polars-<user>/spill` under the system temporary directory. You can change the two limits with `POLARS_OOC_MEMORY_BUDGET_MB` and `POLARS_OOC_DISK_BUDGET_MB`.

## Benchmark updates required

The four benchmarks have 181 queries between them. To run them on 2.0 we made [three fixes](https://github.com/BenchBox-dev/BenchBox/pull/2771):

1. We stopped passing `rechunk=` to `scan_csv` and `scan_parquet`, because 2.0 removed it.
2. We switched a CSV option from `missing_utf8_is_empty_string=` to `empty_string_is_null=`. The new option means the opposite, so we flipped its value.
3. We replaced a conversion from string to date with `str.to_date()`.

All three fixes were in code that the queries share. We did not change any query. After the fixes, every benchmark passed our check against DuckDB, which we use as a reference, on 2.0 and 2.1.

## Speed by starting point

The table shows the total time, in seconds, to run all the queries in each benchmark. Each number is the median of three runs. The data is at scale factor 10, which for TPC-H is about 10 GB.

| Benchmark | 1.44, default (in-memory) | 1.44, streaming | 2.0, default (streaming) | 2.1, default (streaming) |
|---|---|---|---|---|
| TPC-H | Not reported: one of three runs swapped past our limit | 7.99 | 6.61 | 5.81 |
| SSB | 7.40 | 4.30 | 3.81 | 3.60 |
| ClickBench | 4.53 | 2.59 | 2.37 | 2.19 |

**If you use the defaults.** 2.x roughly halved the time for SSB and ClickBench. That is 1.9x to 2.1x faster. On TPC-H, one 1.44 run with its defaults swapped past our limit, so the table leaves 1.44 out. The TPC-H chart below uses the other two runs. The earlier 1.x releases 1.31, 1.35 and 1.40 have no TPC-H default result at all, because every run passed our 11 GiB memory limit and was stopped.

**If you already use streaming.** Much of that gain was already available in 1.44. Switching 1.44 to the streaming engine took 42% to 43% off the time on SSB and ClickBench. Keeping `engine="streaming"` and moving to 2.x took off another 12% to 26%. The table does not show those runs, but the charts below do.

**If you keep the in-memory engine.** 2.0 and 2.1 were no faster than 1.44 with its defaults. Some were up to 20% slower, but their runs overlapped too much to call that a slowdown. On TPC-H, 2.1 in memory took 11.47 s, and 2.0 in memory has no result because every run passed our 11 GiB limit.

On TPC-H, 2.1 took 12% less time than 2.0 with the defaults. On SSB and ClickBench the two were within 8% of each other.

The Results Explorer charts these runs and the older 1.x releases by version, one line per engine. The line labelled "Polars" is the default engine. The table shows total time. The SSB and ClickBench charts show the geometric mean of the query times, where lower is better. The TPC-H chart shows the power score, which is also built from query times, where higher is better. So the chart numbers differ from the totals in the table.

Two points on the SSB chart are medians of two runs, not three: 1.35 with its defaults and 2.0 on the in-memory engine. In each case one run passed our swap limit. TPC-DS has no chart, because only one version has any result.

![Results Explorer chart of Polars on SSB at scale factor 10: geometric mean query time by version, one line per engine, lower is better. The default line is 427 ms on 1.31.0, 377 ms on 1.35.2, 404 ms on 1.40.1, 387 ms on 1.44.2, 244 ms on 2.0.0 and 245 ms on 2.1.0. The streaming line is 293 ms on 1.31.0 and 1.40.1, 285 ms on 1.44.2, 248 ms on 2.0.0 and 244 ms on 2.1.0. The in-memory line is 425 ms on 2.0.0 and 433 ms on 2.1.0. The 1.35.2 default point and the 2.0.0 in-memory point are medians of two runs.](../images/polars_2_ssb_sf10_version_chart.png)

*SSB at scale factor 10, from the [Results Explorer](https://benchbox.dev/results/p/polars/?version_cohort=ssb%2Fsf10%2Fpower).*

![Results Explorer chart of Polars on ClickBench at scale factor 10: geometric mean query time by version, one line per engine, lower is better. The default line is 45.2 ms on 1.31.0, 41.1 ms on 1.35.2, 41.6 ms on 1.40.1 and 1.44.2, 26.7 ms on 2.0.0 and 24.3 ms on 2.1.0. The streaming line is 32.5 ms on 1.31.0, 27.2 ms on 1.40.1, 26.3 ms on 1.44.2, 25.8 ms on 2.0.0 and 24.2 ms on 2.1.0. The in-memory line is 45.7 ms on 2.0.0 and 40.0 ms on 2.1.0.](../images/polars_2_clickbench_sf10_version_chart.png)

*ClickBench at scale factor 10, from the [Results Explorer](https://benchbox.dev/results/p/polars/?version_cohort=clickbench%2Fsf10%2Fpower%2Fq43-limit-10-offset-1000). The Explorer marks these runs "Row counts not checked" because it has no ClickBench reference. We checked their row counts against DuckDB.*

![Results Explorer chart of Polars on TPC-H at scale factor 10: power score by version, one line per engine, higher is better. The default line is 102,053 on 1.44.2, 146,499 on 2.0.0 and 163,231 on 2.1.0. The streaming line is 85,438 on 1.31.0, 126,054 on 1.40.1, 126,612 on 1.44.2, 139,151 on 2.0.0 and 163,071 on 2.1.0. The in-memory point for 2.1.0 is 108,820. The 1.44.2 default point is the median of two runs.](../images/polars_2_tpch_sf10_version_chart.png)

*TPC-H at scale factor 10, from the [Results Explorer](https://benchbox.dev/results/p/polars/?version_cohort=tpch%2Fsf10%2Fpower). The 1.44 default point is the median of the two runs that stayed within our limits.*

## Memory on a 16 GiB machine

With the defaults, 2.x used far less memory than 1.44 with its defaults. On SSB, peak memory fell from 6.4 GiB to 2.3 GiB. On TPC-H, the largest peak was 10.8 GiB on 1.44, 5.5 GiB on 2.0 and 4.6 GiB on 2.1. These readings varied by up to 1.1 GiB between repeat runs, so treat them as rough.

TPC-DS is the largest of the four benchmarks, and the only one where a 2.x run with the defaults did not finish. Below, swap means the operating system moves memory to disk because RAM is full, which slows everything down. We set a run aside when it swapped more than 1 GiB.

| TPC-DS at scale factor 10 | Result |
|---|---|
| 1.44, default (in-memory) | Did not finish. Every run went past our 11 GiB memory limit and was stopped. |
| 1.44, streaming | Peak memory matched 2.0, but the machine swapped 2.6 to 6.9 GiB in every run, so these runs are not reported. |
| 2.0, default (streaming) | 39.35 s |
| 2.0, streaming (set explicitly) | One of three runs finished, so this is a single run, not a median. It is published and ranked 2 of 7 in the Results Explorer's TPC-DS scale factor 10 power-only lane when we published. The machine swapped past our 1 GiB limit in the other two runs (peak memory 7.0-7.4 GiB). No time reported. |
| 2.1, default (streaming) | Did not finish. Two runs passed our 11 GiB limit within 17 seconds, and the machine stopped the third. |

2.0 with its defaults finished every run, with a peak of 7.7 GiB and without spilling to disk.

Across the 39 TPC-DS runs, 4 finished: three on 2.0 with its defaults and one on 2.0 with streaming. 27 went past our resource limits (11 GiB of memory or heavy swapping). 4 failed while running: 1.31 with streaming crashed in all three runs, and one 2.1 run on the in-memory engine ended on a termination signal we could not trace. 4 were stopped twice by the machine's heavy-work watchdog, which sits outside our runner. So TPC-DS has no version chart and no version comparison.

### Query 4 needs far more memory on 2.1

On TPC-DS, 2.1 passed 11 GiB within about 17 seconds. 2.0 never went above 7.7 GiB. Query 4 on its own shows how much more memory 2.1 can need.

Query 4 adds up what each customer spent per year in three sales tables. It stacks the three results into one table, then uses that table six times.

We ran query 4 by itself to check. On 2.0 it finished in 7 seconds and did not use disk. On 2.1 its memory grew to 7.6 GiB, and a safety limit on our machine stopped it. We had told Polars to use no more than 4 GB.

Polars 2.1 has a new implementation of `group_by` for the streaming engine[^7]. Two open Polars bug reports describe memory problems with two things this query does. One is stacking tables with `pl.concat`, where the report measures four times the memory of 2.0[^8]. The other is using one result in several places[^9]. We did not confirm which of these affects query 4. Polars 2.2.0 has later changes to how `group_by` uses memory[^10]. We have not rerun query 4 on 2.2.0, so we do not know whether they change the result.

## Row order: our benchmarks do not show it

Polars does not raise an error when row order changes. Each of our queries either sorts its output or does not promise any order, so the benchmarks cannot detect a change. To look for it in your own code, read it for places that depend on the order of rows after a `join` or `group_by`. Then run it on 2.x twice, once with the defaults and once with `engine="in-memory"`, and compare the two outputs without sorting them.

## Test setup

- **Hardware**: Apple M4, 10 cores, 16 GiB of memory, macOS 27.0.1
- **Software**: Python 3.12.15; Polars 1.44.2, 2.0.0 and 2.1.0; BenchBox at commit `864f95afb3` for TPC-H, SSB and ClickBench, and `25b23fd120` for TPC-DS
- **Benchmarks**: TPC-H, TPC-DS, SSB and ClickBench at scale factor 10, read from Parquet files
- **Method**: 10 threads. Each query ran once to warm up and three more times, and we timed the third. We ran each configuration three times, in random order, with other heavy work on the machine paused.
- **Memory limits**: we stopped a run when Polars passed 11 GiB, and set aside a run when the machine swapped more than 1 GiB. The table reports a configuration only when all three runs stayed within these limits. The charts also show the three two-run medians named under Limits.
- **Checks**: at a small data size we compared query results with DuckDB. At scale factor 10 we compared row counts.
- **TPC**: the TPC-H and TPC-DS figures are derived from those benchmarks. They do not comply with the TPC specifications, are not official TPC results, and must not be compared with official TPC results.

We also ran three older 1.x releases: 1.31.0, 1.35.2 and 1.40.1. The [findings](https://github.com/BenchBox-dev/BenchBox/blob/021d737b4af816f15e6da086a50948e105d3df07/_project/analysis/polars-version-matrix/findings.md) list every result. The [methodology](https://github.com/BenchBox-dev/BenchBox/blob/021d737b4af816f15e6da086a50948e105d3df07/_project/analysis/polars-version-matrix/methodology.md) explains the rules. The analysis JSON holds the numbers, in one file each for [SSB and ClickBench](https://github.com/BenchBox-dev/BenchBox/blob/021d737b4af816f15e6da086a50948e105d3df07/_project/analysis/polars-version-matrix/ssb-clickbench/polars-version-matrix-analysis.json), [TPC-H](https://github.com/BenchBox-dev/BenchBox/blob/021d737b4af816f15e6da086a50948e105d3df07/_project/analysis/polars-version-matrix/tpch/polars-version-matrix-analysis.json) and [TPC-DS](https://github.com/BenchBox-dev/BenchBox/blob/021d737b4af816f15e6da086a50948e105d3df07/_project/analysis/polars-version-matrix/tpcds/polars-version-matrix-analysis.json).

## Limits

- **One machine, one data size and a memory limit.** We stopped runs at 11 GiB. That is below the point where Polars starts to spill to disk on this machine, so these runs do not show what spilling would have done. With more memory, 1.44 may stay within our limits on TPC-H and finish TPC-DS with its defaults, and 2.1 may finish TPC-DS.
- **Only `collect()` queries on Parquet files.** We did not test eager code, CSV files, cloud storage or writing data.
- **Three runs each, with exceptions.** We count a difference only when it is at least 10% and the three runs of one version do not overlap those of the other. SSB 1.35.2 with its defaults and 2.0.0 on the in-memory engine are medians of two runs. TPC-H 1.44.2 with its defaults is a median of two runs. One run of each passed our swap limit.
- **Polars 2.2.0 is not measured.** It has changes to `group_by` memory use and out-of-core joins that we have not tested.
- **We ran query 4 by itself only once per release**, while the machine was busy with other work.
- **Polars expects more.** The Polars team expects the streaming engine to be "easily 5x faster" overall[^2]. We measured 1.9x to 2.1x on SSB and ClickBench.

## Repeat a measurement

To repeat one of our measurements, install the Polars version you want and run:

```bash
$ POLARS_MAX_THREADS=10 benchbox run --non-interactive --quiet --iterations 3 \
    --platform polars-df --benchmark tpch --scale 10 --tuning notuning \
    --ignore-memory-warnings --platform-option rechunk=false \
    --execution-engine streaming
```

Change `--execution-engine` to `default` or `in-memory`, and `--benchmark` to `tpcds`, `ssb` or `clickbench`.

## Conclusions

If you call `collect()` with the defaults, 2.0 and 2.1 took 48% to 52% less time than 1.44 on SSB and ClickBench and used less memory. On TPC-DS, 2.0 with its defaults finished where 1.44 with its defaults did not. Porting took three small fixes.

If you already use the streaming engine, 2.x took 12% to 26% less time than 1.44. If you keep the in-memory engine, 2.x was no faster than 1.44 with its defaults where both had results. Row order can change on 2.x without a warning, and our benchmarks cannot show it.

2.1 was faster than 2.0 on TPC-H and alike on SSB and ClickBench. But 2.1 went past our memory limit on TPC-DS, and query 4 alone needed far more memory on 2.1 than on 2.0. We measured 1.44.2, 2.0.0 and 2.1.0 only. Polars 2.2.0 is out, we have not measured it, and a follow-up post will cover it.

---

## References

[^1]: [polars release history](https://pypi.org/project/polars/#history) - PyPI, accessed December 2026
[^2]: [Pre-release of Polars 2.0](https://pola.rs/posts/announcing-polars-2/) - Polars, published September 2, 2026, accessed November 2026
[^3]: [Version 2.0 upgrade guide](https://docs.pola.rs/releases/upgrade/2/) - Polars documentation, accessed November 2026
[^4]: [Polars 2.0.0 release notes](https://github.com/pola-rs/polars/releases/tag/py-2.0.0) - "Enable OOC by default with 80% of available RAM as threshold" (#29741), "Set default OOC disk budget to 64 GB" (#29734) and "Add streaming (out-of-core) sort" (#29657), accessed November 2026
[^5]: [Polars 2.1.0 release notes](https://github.com/pola-rs/polars/releases/tag/py-2.1.0) - "Streaming OOC group-by with shuffles" (#29911) and "Evaluate the streaming window node out of core" (#30282), accessed November 2026
[^6]: [Polars 2.2.0 release notes](https://github.com/pola-rs/polars/releases/tag/py-2.2.0) - "Out-of-core joins" (#30679), released November 24, 2026, accessed December 2026
[^7]: [Streaming OOC group-by with shuffles](https://github.com/pola-rs/polars/pull/29911) - Polars pull request #29911, merged October 21, 2026, accessed November 2026
[^8]: [Semi-join before a union of per-partition scan_iceberg reads uses ~4x the memory of 2.0.0](https://github.com/pola-rs/polars/issues/30608) - Polars issue #30608, open, accessed December 2026
[^9]: [Streaming multiplexer spills a separate copy of each buffered morsel per output port](https://github.com/pola-rs/polars/issues/30981) - Polars issue #30981, open, accessed December 2026
[^10]: [Polars 2.2.0 release notes](https://github.com/pola-rs/polars/releases/tag/py-2.2.0) - "Count pre-aggregates in memory when choosing the number of streaming group-by partitions" (#30405) and "Add memory grant system and use in group_by" (#30524), accessed December 2026

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
