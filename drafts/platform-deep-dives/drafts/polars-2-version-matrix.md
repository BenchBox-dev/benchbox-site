---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: platform-deep-dives
type: benchbox-in-action
tags: polars, dataframe, upgrade, tpc-h, tpc-ds, ssb, clickbench, benchmarking
meta_description: "Is Polars 2.x worth the upgrade? We ported 181 benchmark queries and measured speed and memory against 1.44: up to 2x faster, with two things to check first."
---

# Polars 2.x is up to 2x faster. Should you upgrade?

> You will get the most lift from Polars 2.x if you currently rely on defaults. 2.x now uses `streaming` by default instead of `in-memory`, and that change significantly improves performance in our tests.

**TL;DR**: With default settings, Polars 2.x took 48% to 52% less time than 1.44 on SSB and ClickBench, and porting the 181 queries we tested took three small fixes. Much of the gain comes from the new default engine, so it is smaller if you already use the streaming engine, and we measured none on the in-memory engine. Before you upgrade, check any code that relies on row order, and test large group-bys on 2.1 if you run close to your memory limit.

---

## Introduction

Polars 2.0 came out on 2026-10-06 and 2.1 on 2026-10-25[^1]. The Polars team says the release changes defaults more than it adds features: "We don't aim to make a big feature release of Polars 2.0. In fact we hope it to be a boring experience for you."[^2]

We wanted to know how fast 2.x is and how much work the upgrade takes. So we ran four benchmarks on Polars 1.44, 2.0 and 2.1: TPC-H, TPC-DS, SSB and ClickBench. All tests read Parquet files on a laptop with 16 GiB of memory.

The biggest change is the engine. The engine is the part of Polars that runs a query, and Polars has two. The in-memory engine loads all the data a query needs at once. The streaming engine works through the data in batches.

The engine you get depends on how you write your code:

- **Eager code** runs each step straight away, for example `pl.read_parquet(...)` followed by `df.filter(...)`. It uses the in-memory engine.
- **`collect()` queries** build a plan first, for example with `pl.scan_parquet(...)` or `df.lazy()`, and run when you call `collect()`. In 1.x they used the in-memory engine. In 2.x they use the streaming engine.

All our tests are `collect()` queries.

## Upgrade or wait

- **You call `collect()` and do not set an engine:** the largest gain. Our tests took 48% to 52% less time on SSB and ClickBench. Check any code that relies on row order first.
- **You already pass `engine="streaming"`:** a smaller gain, 12% to 26%, with about the same or more peak memory.
- **You keep the in-memory engine:** we measured no gain in speed. Eager code uses this engine too, but we did not test eager code.
- **You run large `group_by` queries close to your memory limit:** test on 2.1 before you move. TPC-DS finished on 2.0 but went past our memory limit on 2.1, and one of its queries needed far more memory on 2.1 than on 2.0.
- **Your pipelines sometimes run out of memory:** 2.x can use disk as overflow, and this is on by default. In 2.1 it covers sorting, `group_by` and window functions.

## Breaking changes in 2.0

The migration guide lists every change[^3]. These are the four main ones.

**`collect()` uses the streaming engine.** So does SQL that you run with `pl.sql(..., eager=True)`[^3].

**Row order can change.** The streaming engine does not keep rows in their original order through `join`, `group_by` and `unpivot`. The guide warns: "This change may silently impact the results of your pipelines."[^3] If your code needs a particular order, sort the result or pass `maintain_order`:

```python
left.join(right, on="k", how="left", maintain_order="left").collect()
```

**Some conversions now fail with an error.** Polars used to convert types quietly in a few places. For example, `is_in` no longer converts both sides to a shared type. To turn a string into a date, you now call `.str.to_date()`[^2].

**Old APIs are removed.** Examples are `melt`, `with_row_count`, `LazyFrame.fetch` and the `rechunk=` argument of the file readers[^3]. The error message tells you what to use instead[^2].

To keep the in-memory engine after you upgrade[^3]:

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
- **Not yet released:** joins[^6]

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
| TPC-H | Not reported: one run swapped past our limit | 7.99 | 6.61 | 5.81 |
| SSB | 7.40 | 4.30 | 3.81 | 3.60 |
| ClickBench | 4.53 | 2.59 | 2.37 | 2.19 |

**If you use the defaults.** 2.x roughly halved the time for SSB and ClickBench. That is 1.9x to 2.1x faster. On TPC-H, one 1.44 run with its defaults swapped past our limit, so the table leaves 1.44 out. The TPC-H chart below uses its other two runs.

**If you already use streaming.** Much of that gain was already available in 1.44. Switching 1.44 to the streaming engine took 42% to 43% off the time on SSB and ClickBench. Keeping `engine="streaming"` and moving to 2.x took off another 12% to 26%. The table does not show those runs, but the charts below do.

**If you keep the in-memory engine.** 2.0 and 2.1 were no faster than 1.44 with its defaults. Some were up to 20% slower, but their runs overlapped too much to call that a slowdown.

On TPC-H, 2.1 took 12% less time than 2.0 with the defaults. On SSB and ClickBench the two were within 8% of each other.

The Results Explorer charts these runs and the older 1.x releases by version, one line per engine. The line labelled "Polars" is the default engine. The Explorer scores each version by the geometric mean of its query times. For TPC-H it uses the power score, which is also built from query times, and higher is better. So its numbers differ from the totals in the table.

![Results Explorer chart of Polars on SSB at scale factor 10: geometric mean query time by version, one line per engine. The default line falls from 387 ms on 1.44.2 to 244 ms on 2.0.0 and 245 ms on 2.1.0. The streaming line falls from 285 ms on 1.44.2 to 244 ms on 2.1.0. The in-memory line is 425 ms on 2.0.0 and 433 ms on 2.1.0. Earlier points show 1.31.0, 1.35.2 and 1.40.1.](../images/polars_2_ssb_sf10_version_chart.png)

*SSB at scale factor 10, from the [Results Explorer](https://benchbox.dev/results/p/polars/?version_cohort=ssb%2Fsf10%2Fpower).*

![Results Explorer chart of Polars on ClickBench at scale factor 10: geometric mean query time by version, one line per engine. The default line falls from 41.6 ms on 1.44.2 to 26.7 ms on 2.0.0 and 24.3 ms on 2.1.0. The streaming line falls from 26.3 ms on 1.44.2 to 24.2 ms on 2.1.0. The in-memory line is 45.7 ms on 2.0.0 and 40.0 ms on 2.1.0. Earlier points show 1.31.0, 1.35.2 and 1.40.1.](../images/polars_2_clickbench_sf10_version_chart.png)

*ClickBench at scale factor 10, from the [Results Explorer](https://benchbox.dev/results/p/polars/?version_cohort=clickbench%2Fsf10%2Fpower%2Fq43-limit-10-offset-1000). The Explorer marks these runs "Row counts not checked" because it has no ClickBench reference. We checked their row counts against DuckDB.*

![Results Explorer chart of Polars on TPC-H at scale factor 10: power score by version, one line per engine, higher is better. The default line rises from 102,053 on 1.44.2 to 146,499 on 2.0.0 and 163,231 on 2.1.0. The streaming line rises from 126,612 on 1.44.2 to 163,071 on 2.1.0, with earlier points for 1.31.0 and 1.40.1. The in-memory point for 2.1.0 is 108,820.](../images/polars_2_tpch_sf10_version_chart.png)

*TPC-H at scale factor 10, from the [Results Explorer](https://benchbox.dev/results/p/polars/?version_cohort=tpch%2Fsf10%2Fpower). The 1.44 default point is the median of the two runs that stayed within our memory limits.*

## Memory on a 16 GiB machine

With the defaults, 2.x used far less memory than 1.44 with its defaults. On SSB, peak memory fell from 6.4 GiB to 2.3 GiB. On TPC-H, 1.44 peaked at 10.8 GiB, and 2.x at 4.6 to 5.5 GiB. These readings varied by up to 1.1 GiB between repeat runs, so treat them as rough.

TPC-DS is the largest of the four benchmarks, and the only one where a 2.x run with the defaults did not finish. Below, swap means the operating system moves memory to disk because RAM is full, which slows everything down.

| TPC-DS at scale factor 10 | Result |
|---|---|
| 1.44, default (in-memory) | Did not finish. Every run went past our 11 GiB memory limit and was stopped. |
| 1.44, streaming | Peak memory matched 2.0, but the machine swapped 2.6 to 6.9 GiB in every run, so these runs are not reported. |
| 2.0, default (streaming) | 39.35 s |
| 2.1, default (streaming) | Did not finish. Two runs passed our 11 GiB limit within 17 seconds, and the machine stopped the third. |

2.0 finished every run, with a peak of 7.7 GiB and without spilling to disk.

### Query 4 needs far more memory on 2.1

On TPC-DS, 2.1 passed 11 GiB within about 17 seconds. 2.0 never went above 7.7 GiB. Query 4 on its own shows how much more memory 2.1 can need.

Query 4 adds up what each customer spent per year in three sales tables. It stacks the three results into one table, then uses that table six times.

We ran query 4 by itself to check. On 2.0 it finished in 7 seconds and did not use disk. On 2.1 its memory grew to 7.6 GiB, and a safety limit on our machine stopped it. We had told Polars to use no more than 4 GB.

Polars 2.1 has a new implementation of `group_by` for the streaming engine[^7]. Two open Polars bug reports describe memory problems with two things this query does. One is stacking tables with `pl.concat`, where the report measures four times the memory of 2.0[^8]. The other is using one result in several places[^9]. We did not confirm which of these affects query 4. Polars has changed how `group_by` uses memory since 2.1, but those changes are not in a release yet[^10].

## Row order: test your own code

Polars does not raise an error when row order changes, so you have to look for it yourself. Read your code for places that depend on the order of rows after a `join` or `group_by`. Then run it on 2.x twice, once with the defaults and once with `engine="in-memory"`. Compare the two outputs without sorting them.

Our benchmarks cannot make this check for you. Each query either sorts its output or does not promise any order.

## Test setup

- **Hardware**: Apple M4, 10 cores, 16 GiB of memory, macOS 27.0.1
- **Software**: Python 3.12.15; Polars 1.44.2, 2.0.0 and 2.1.0; BenchBox at commit `864f95afb3` for TPC-H, SSB and ClickBench, and `25b23fd120` for TPC-DS
- **Benchmarks**: TPC-H, TPC-DS, SSB and ClickBench at scale factor 10, read from Parquet files
- **Method**: 10 threads. Each query ran once to warm up and three more times, and we timed the third. We ran each benchmark three times, in random order, with no other benchmarks running on the machine.
- **Memory limits**: we stopped a run when Polars passed 11 GiB, and set aside a run when the machine swapped more than 1 GiB.
- **Checks**: at a small data size we compared query results with DuckDB. At scale factor 10 we compared row counts.
- **TPC**: the TPC-H and TPC-DS figures are derived from those benchmarks. They do not comply with the TPC specifications, are not official TPC results, and must not be compared with official TPC results.

We also ran three older 1.x releases. The [findings](https://github.com/BenchBox-dev/BenchBox/blob/3e09d4f43bbfb823acd82dc1402dd4db9663c634/_project/analysis/polars-version-matrix/findings.md) list every result. The [methodology](https://github.com/BenchBox-dev/BenchBox/blob/3e09d4f43bbfb823acd82dc1402dd4db9663c634/_project/analysis/polars-version-matrix/methodology.md) explains the rules. The [analysis JSON](https://github.com/BenchBox-dev/BenchBox/blob/3e09d4f43bbfb823acd82dc1402dd4db9663c634/_project/analysis/polars-version-matrix/polars-version-matrix-analysis.json) holds the numbers.

## Limits

- **One machine, one data size and a memory limit.** We stopped runs at 11 GiB. That is below the point where Polars starts to spill to disk on this machine, so these runs do not show what spilling would have done. With more memory, 1.44 may stay within our limits on TPC-H and finish TPC-DS with its defaults, and 2.1 may finish TPC-DS.
- **Only `collect()` queries on Parquet files.** We did not test eager code, CSV files, cloud storage or writing data.
- **Three runs each.** We count a difference only when it is at least 10% and the three runs of one version do not overlap those of the other.
- **We ran query 4 by itself only once per release**, while the machine was busy with other work.
- **Polars expects more.** The Polars team expects the streaming engine to be "easily 5x faster" overall[^2]. We measured 1.9x to 2.1x on SSB and ClickBench.

## Try it on your own workload

You can try the streaming engine before you upgrade. On the version you run today, change one query to:

```python
lf.collect(engine="streaming")
```

Then install 2.x and compare its default with `engine="in-memory"`.

To repeat one of our measurements, install the Polars version you want and run:

```bash
$ POLARS_MAX_THREADS=10 benchbox run --non-interactive --quiet --iterations 3 \
    --platform polars-df --benchmark tpch --scale 10 --tuning notuning \
    --ignore-memory-warnings --platform-option rechunk=false \
    --execution-engine streaming
```

Change `--execution-engine` to `default` or `in-memory`, and `--benchmark` to `tpcds`, `ssb` or `clickbench`.

## Conclusions

If you call `collect()` with the defaults, the upgrade paid off in our tests. Queries took 48% to 52% less time on SSB and ClickBench and used less memory. 2.0 finished TPC-DS with its defaults where 1.44 with its defaults did not. Porting took three small fixes.

You gain less if you already use the streaming engine. We measured no gain on the in-memory engine. Check your code for places that depend on row order, because Polars will not warn you.

2.1 was faster than 2.0 on TPC-H and alike on SSB and ClickBench. But 2.1 went past our memory limit on TPC-DS, and query 4 alone needed far more memory on 2.1 than on 2.0. If you run queries like that close to your memory limit, test them on 2.1 first.

---

## References

[^1]: [polars release history](https://pypi.org/project/polars/#history) - PyPI, accessed November 2026
[^2]: [Pre-release of Polars 2.0](https://pola.rs/posts/announcing-polars-2/) - Polars, published September 2, 2026, accessed November 2026
[^3]: [Version 2.0 upgrade guide](https://docs.pola.rs/releases/upgrade/2/) - Polars documentation, accessed November 2026
[^4]: [Polars 2.0.0 release notes](https://github.com/pola-rs/polars/releases/tag/py-2.0.0) - "Enable OOC by default with 80% of available RAM as threshold" (#29741), "Set default OOC disk budget to 64 GB" (#29734) and "Add streaming (out-of-core) sort" (#29657), accessed November 2026
[^5]: [Polars 2.1.0 release notes](https://github.com/pola-rs/polars/releases/tag/py-2.1.0) - "Streaming OOC group-by with shuffles" (#29911) and "Evaluate the streaming window node out of core" (#30282), accessed November 2026
[^6]: [Out-of-core joins](https://github.com/pola-rs/polars/pull/30679) - Polars pull request #30679, merged November 10, 2026, not in a release on November 22, 2026
[^7]: [Streaming OOC group-by with shuffles](https://github.com/pola-rs/polars/pull/29911) - Polars pull request #29911, merged October 21, 2026, accessed November 2026
[^8]: [Semi-join before a union of per-partition scan_iceberg reads uses ~4x the memory of 2.0.0](https://github.com/pola-rs/polars/issues/30608) - Polars issue #30608, open, accessed November 21, 2026
[^9]: [Streaming multiplexer spills a separate copy of each buffered morsel per output port](https://github.com/pola-rs/polars/issues/30981) - Polars issue #30981, open, accessed November 21, 2026
[^10]: [Count pre-aggregates in memory when choosing the number of streaming group-by partitions](https://github.com/pola-rs/polars/pull/30405) - Polars pull request #30405, merged October 29, 2026, accessed November 2026

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
