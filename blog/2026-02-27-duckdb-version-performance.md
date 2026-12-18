---
blogpost: true
date: February 27, 2026
author: Joe Harris
tags: duckdb, benchmarking, performance, tpch, tpcds
meta_description: "I benchmarked every DuckDB minor release from 1.0.0 through the 1.5.0 dev build on TPC-H, TPC-DS, ClickBench, and SSB. The results tell a clear story of DuckDB quickly improving."
---

# How Much Faster is DuckDB 1.5 vs 1.0? A lot

I benchmarked every DuckDB minor release from 1.0.0 through the 1.5.0 dev build on TPC-H, TPC-DS, ClickBench, and SSB. The results tell a clear story of DuckDB quickly improving.

> [!NOTE]
> **Originally published on Oxbow Research**
>
> I first published this article on Oxbow Research on February 27, 2026. I’ve [retired Oxbow Research](https://joeharris76.com/2026/12/retiring-oxbow-research.html) and moved my writing about benchmarking and analytics to the BenchBox blog. This article reflects what was known at the time. The original text identifies the pre-release build as `1.5.0.dev311`, while the charts label it `1.5.0-dev7422`. I’ve kept both labels. These are not results for the final 1.5 release.

**TL;DR**: Is upgrading from DuckDB v1.0.0 worth it? Yes. v1.5.0-dev is 1.67× faster on TPC-H, 1.84× faster on ClickBench, and 1.45× faster on SSB, with a 1.73× higher TPC-DS Power@Size score.

<span id="§introduction"></span>

## Introduction

| Benchmark | Metric | v1.0.0 | v1.5.0-dev | Improvement | Highlight |
| --- | --- | --- | --- | --- | --- |
| TPC-H | Total runtime | 15,228ms | 9,142ms | 1.67× faster | Q7: 4.3× single-query improvement |
| TPC-DS | Power@Size | 385,807 | 669,328 | 1.73× higher | v1.2.2 regression hump, full recovery |
| ClickBench | Total runtime | 729ms | 396ms | 1.84× faster | LIKE queries +73% |
| SSB | Total runtime | 1,356ms | 938ms | 1.45× faster | v1.3/v1.4 regressed, v1.5 full recovery |

---

**This post evaluates the last six DuckDB versions (1.0.0 through 1.5.0-dev) on the TPC-H, TPC-DS, ClickBench, and Star Schema (SSB) benchmarks.**

DuckDB is now common infrastructure for SQL analytics work. It runs in-process with no server, handles billion-row workloads on a laptop, and embeds into Python, R, and dozens of other runtimes. Since v1.0.0 shipped in June 2024, it has become a standard tool for data engineering, data science, and ad hoc analytics.

DuckDB is typically embedded in applications, notebooks, and scripts with the version locked to ensure consistent behavior. So it's worth highlighting version-level performance improvements that locked version embeds may be missing out on.

MotherDuck estimated a cumulative 2× improvement since v1.0.0<span id="footnote-anchor-1"></span><sup>[1](#footnote-1)</sup>. Because DuckDB is open source, I can easily compare the six major versions since 1.0, at the query level, and trace performance shifts to specific PRs and issues: not just "it's faster," but *which execution changes produced which gains*.

![DuckDB TPC-H query time distributions at scale factor 10, from 1.0.0 to 1.5.0-dev7422.](./images/oxbow-tpch-distribution.png)

![DuckDB TPC-DS query time distributions at scale factor 10, from 1.0.0 to 1.5.0-dev7422.](./images/oxbow-tpcds-distribution.png)

![DuckDB ClickBench query time distributions at scale factor 10, from 1.0.0 to 1.5.0-dev7422.](./images/oxbow-clickbench-distribution.png)

![DuckDB Star Schema Benchmark query time distributions at scale factor 10, from 1.0.0 to 1.5.0-dev7422.](./images/oxbow-ssb-distribution.png)

*Query time distributions across all four benchmarks and six versions*

<span id="§versions-tested"></span>

### Versions Tested

| Version | Codename | Release Date | Key Performance Features |
| --- | --- | --- | --- |
| 1.0.0 | - | June 2024 | First stable release (baseline) |
| 1.1.3 | Eatoni | October 2024 | Filter pushdown, join optimizations |
| 1.2.2 | Histrionicus | February 2025 | CSV parser rewrite (+15%) |
| 1.3.2 | Ossivalis | June 2025 | Parquet reader/writer rewrite |
| 1.4.4 | Andium (1.4.x LTS line) | January 2026 | Sorting rewrite (2x+), 1.4.x patch line |
| 1.5.0-dev | Variegata | Pre-GA build tested | Pre-release build (1.5.0.dev311) |

I tested the last patch release of each minor version to capture cumulative improvements. For v1.5, I used a pre-release dev build (1.5.0.dev311). DuckDB's release calendar lists 1.5.0 as upcoming on March 2, 2026, and GitHub Releases still shows v1.4.4 as latest GA<span id="footnote-anchor-2"></span><sup>[2](#footnote-2)</sup>.

---

<span id="§duckdbs-performance-evolution"></span>

## DuckDB's Performance Evolution

<span id="§versions-11-through-13-execution-engine-io-and-parquet"></span>

### Versions 1.1 through 1.3: Execution Engine, I/O, and Parquet

The first three post-1.0 releases moved from core execution to storage. v1.1<span id="footnote-anchor-3"></span><sup>[3](#footnote-3)</sup> shipped optimizer work (filter and join improvements) and produced the biggest single-version TPC-H jump in this matrix (+39.4% Power@Size). v1.2<span id="footnote-anchor-4"></span><sup>[4](#footnote-4)</sup> focused on I/O (CSV parser rewrite, Parquet bloom filters) and delivered the largest single-version ClickBench drop (17.7% over v1.1). v1.3<span id="footnote-anchor-5"></span><sup>[5](#footnote-5)</sup> rewrote Parquet reader/writer paths (deferred column fetching and stronger pushdown), changes that matter most in Parquet-heavy workloads rather than these in-memory runs.

<span id="§version-14-sorting-rewrite"></span>

### Version 1.4: Sorting Rewrite

The v1.4[^5\] sorting rewrite (PR-17584) replaced DuckDB's sort implementation with a K-way merge sort, delivering 1.7-2.7× improvement on random data and up to 10× on pre-sorted data in isolated ORDER BY benchmarks\[^8\]. TPC-H shows modest gains (+1.4% on my sorting proxy queries) because its ORDER BY operations are one component of multi-join queries, not isolated sorts. DuckDB 1.4 also changed CTE behavior to materialize by default (\[PR-17459](https://github.com/duckdb/duckdb/pull/17459)), with the release notes reporting performance and correctness improvements for repeated CTE references<span id="footnote-anchor-6"></span><sup>[6](#footnote-6)</sup>. In this matrix, TPC-DS Power@Size increased from 614,882 (v1.3.2) to 630,854 (v1.4.4).

<span id="§version-150-dev-continued-acceleration"></span>

### Version 1.5.0-dev: Continued Acceleration

After major rewrites in v1.3 and v1.4, v1.5.0-dev shows another round of gains: +4.7% TPC-H Power@Size, +6.1% TPC-DS Power@Size, 0.5% faster ClickBench, and SSB recovering fully from the v1.3/v1.4 regression to become the fastest version (938ms). Because GA release notes aren't final, I focus on observed deltas rather than attributed features. Concurrent upstream work mapped from `v1.5-variegata`[^7\] includes join memory improvements (\[PR-21022](https://github.com/duckdb/duckdb/pull/21022)), window optimizer extensions ([PR-21021](https://github.com/duckdb/duckdb/pull/21021)), and plan correctness tightening ([PR-21014](https://github.com/duckdb/duckdb/pull/21014)). These are the most active performance-relevant threads on the branch at test time. The per-query delta table in the TPC-H results section shows where the gains landed.

---

<span id="§results-tpc-h-sf10"></span>

## Results: TPC-H (SF=10)

<span id="§overall-version-progression"></span>

### Overall Version Progression

**TPC-H Power@Size**, the TPC standard metric for single-stream query performance: `3600 × Scale_Factor / geometric_mean(per-query times)`. Higher is better. The geometric mean weights all queries equally, so a 2× improvement on any single query contributes the same regardless of absolute runtime.

| Version | Power@Size | vs. v1.0.0 | vs. Previous |
| --- | --- | --- | --- |
| v1.0.0 | 194,231 | - | - |
| v1.1.3 | 270,754 | +39.4% higher | +39.4% higher |
| v1.2.2 | 274,287 | +41.2% higher | +1.3% higher |
| v1.3.2 | 277,920 | +43.1% higher | +1.3% higher |
| v1.4.4 | 282,440 | +45.4% higher | +1.6% higher |
| v1.5.0-dev | 295,792 | +52.3% higher | +4.7% higher |

![TPC-H Power@Size rises from 187.5K to 298.6K across the six DuckDB builds.](./images/oxbow-tpch-power.png)

**Total Runtime (all 22 queries)**:

| Version | Total (ms) | vs. v1.0.0 |
| --- | --- | --- |
| v1.0.0 | 15,228 | - |
| v1.1.3 | 10,273 | 32.5% faster |
| v1.2.2 | 10,085 | 33.8% faster |
| v1.3.2 | 9,906 | 34.9% faster |
| v1.4.4 | 9,683 | 36.4% faster |
| v1.5.0-dev | 9,142 | 40.0% faster |

<span id="§per-query-analysis"></span>

### Per-Query Analysis

**Biggest winners** (largest improvement v1.0.0 to v1.5.0-dev):

| Query | v1.0.0 (ms) | v1.5.0-dev (ms) | Speedup | Notes |
| --- | --- | --- | --- | --- |
| Q7 | 429 | 99 | 4.3× | Join + aggregation heavy |
| Q18 | 828 | 247 | 3.4× | GROUP BY with large aggregation |
| Q17 | 192 | 96 | 2.0× | Subquery-heavy |
| Q15 | 159 | 87 | 1.8× | View + aggregation |
| Q5 | 184 | 102 | 1.8× | Multi-table join + aggregation |

Q7's 4.3× improvement is the headline number from this analysis, and it surprised me. A 4.3× speedup from iterative algorithmic improvements alone (no schema changes, no index tricks, same hardware) is unusually large for a query that was already completing successfully.

<span id="§regressions"></span>

### Regressions

I found no query slower in v1.5.0-dev than in v1.0.0 across the full 22-query TPC-H suite. Adjacent-version regressions do appear (see Analysis section), but the cumulative direction is consistently positive.

<span id="§query-category-breakdown"></span>

### Query Category Breakdown

| Category | Queries | v1.0.0 Mean (ms) | v1.5.0-dev Mean (ms) | Improvement |
| --- | --- | --- | --- | --- |
| Full scan | Q1, Q6 | 169.5 | 149.0 | +12.1% |
| Join-heavy | Q9, Q21 | 384.5 | 284.0 | +26.1% |
| Aggregation | Q5, Q18 | 506.0 | 174.5 | +65.5% |
| Sorting | Q3, Q4, Q10, Q16 | 175.5 | 116.5 | +33.6% |
| Subquery | Q17, Q20 | 158.5 | 103.5 | +34.7% |

**Key finding**: Aggregation queries improved the most (65.5%), driven primarily by Q18's dramatic improvement (3.4×). Full-scan queries improved the least (+12.1%): if your workload is dominated by Q1-style full table scans, the cumulative v1.0→v1.5 improvement is real but not a compelling reason to rush an upgrade.

The v1.4 sorting rewrite (PR-17584) measured 1.7-2.7× on random data in isolated benchmarks<span id="footnote-anchor-7"></span><sup>[7](#footnote-7)</sup>, but its TPC-H impact is modest. Using Q3, Q4, Q10, and Q16 as a sorting proxy (the four queries most dominated by ORDER BY):

| Version | Proxy Mean (ms) | vs. v1.3.2 |
| --- | --- | --- |
| v1.3.2 | 126.50 | - (baseline) |
| v1.4.4 | 124.75 | 1.4% faster |
| v1.5.0-dev | 116.50 | 7.9% faster |

That's expected: TPC-H sorting queries are multi-join queries where ORDER BY is one component, not isolated sorts where the rewrite's full gains apply.

<span id="§v144-to-v150-dev-per-query-deltas"></span>

### v1.4.4 to v1.5.0-dev: Per-Query Deltas

Query-level movement from v1.4.4 to v1.5.0-dev is mixed but net-positive. The most-moved queries (both directions):

| Query | v1.4.4 (ms) | v1.5.0-dev (ms) | Change |
| --- | --- | --- | --- |
| Q8 | 141 | 95 | 32.6% faster |
| Q7 | 119 | 99 | 16.8% faster |
| Q17 | 112 | 96 | 14.3% faster |
| Q5 | 117 | 102 | 12.8% faster |
| Q9 | 343 | 300 | 12.5% faster |
| Q14 | 94 | 100 | 6.4% slower |
| Q18 | 234 | 247 | 5.6% slower |
| Q6 | 59 | 62 | 5.1% slower |

The full six-version heatmap shows the cumulative per-query trajectory. Darker cells are faster; look for the v1.1 row (the biggest single jump) and the Q7/Q18 columns (the steepest per-query improvement over the full range):

![Elapsed time by TPC-H query and DuckDB build. Query 18 on 1.0.0 takes 824 ms.](./images/oxbow-tpch-heatmap.png)

---

<span id="§results-tpc-ds-sf10"></span>

## Results: TPC-DS (SF=10)

TPC-DS has 99 queries (run as 103 individual variants), testing window functions, CTEs, correlated subqueries, and other advanced SQL features that TPC-H doesn't cover.

### Overall Version Progression

**TPC-DS Power Score (Power@Size)**:

| Version | Power@Size | Query Records Passed | vs. v1.0.0 |
| --- | --- | --- | --- |
| v1.0.0 | 385,807 | 308/309 | - |
| v1.1.3 | 594,666 | 309/309 | +54.1% higher |
| v1.2.2 | 500,512 | 309/309 | +29.7% higher |
| v1.3.2 | 614,882 | 309/309 | +59.4% higher |
| v1.4.4 | 630,854 | 309/309 | +63.5% higher |
| v1.5.0-dev | 669,328 | 309/309 | +73.5% higher |

![TPC-DS Power@Size ranges from 364.6K for 1.0.0 to 669.3K for the development build.](./images/oxbow-tpcds-power.png)

**v1.2.2 Dip:** `Power@Size` dropped 16% from v1.1.3 before recovering in v1.3.2. The largest regression was Query 22, a `GROUP BY ROLLUP` over inventory data, which went from 881ms to 10,032ms, an 11× slowdown. Queries 67, 23A, 14A, 49, and 27 also regressed (43-136%). By v1.3.2, overall TPC-DS `Power@Size` exceeded v1.1.3 levels. But Q22 itself never came back. My plan/profiling evidence supports two compounding causes: details in the Q22 deep-dive below.

In my matrix summary artifacts, v1.0.0 shows 308/309 query records passed while v1.1.3+ shows 309/309; all versions report zero timeouts. Across versions, the dominant change is execution speed, not broad query-correctness drift.

<span id="§the-v12-regression-what-happened-to-query-22"></span>

### The v1.2 Regression: What Happened to Query 22?

TPC-DS Query 22 runs a four-column `GROUP BY ROLLUP` over `inventory`, one of the largest tables in the schema. `ROLLUP` expands to five grouping sets: the full combination plus four progressively coarser subtotals. It's one of the most aggregation-intensive queries in TPC-DS, and it's where the v1.2 regression hit hardest.

| Version | Q22 median (ms) | vs. v1.1.3 | Root cause state |
| --- | --- | --- | --- |
| v1.1.3 | 881 | baseline | Good hash table sizing, column pruning working |
| v1.2.2 | 10,032 | 11.4× slower | Hash aggregation reworked for high-cardinality single-group workloads |
| v1.3.2 | 1,319 | 50% slower | HLL-based hash table sizing fixes aggregation; column pruning now disabled under ROLLUP |
| v1.4.4 | 1,414 | 60% slower | Same two-factor state |
| v1.5.0-dev | 1,593 | 81% slower | Column pruning fix merged ([PR-20781](https://github.com/duckdb/duckdb/pull/20781)) but may not be in this build |

The strongest hypothesis from plan/profiling evidence is two independent changes that compound against each other.

- **v1.2: hash aggregation rework**

  Between v1.1.3 and v1.2.0, DuckDB made hash aggregation performance improvements ([PR-15251](https://github.com/duckdb/duckdb/pull/15251), [PR-15321](https://github.com/duckdb/duckdb/pull/15321)) targeting high-cardinality single-group-set workloads. These changes added row-width-aware partitioning thresholds and a "skip lookups if mostly unique" heuristic, both good for single-GROUP-BY queries, both bad for `ROLLUP`. `ROLLUP` produces NULL-padded rows across multiple grouping sets, which inflates the apparent uniqueness rate and triggers wider partitioning for the wider tuples. On Q22, this created a perfect storm: high base cardinality × five grouping sets × heuristics tuned for a different data pattern.
- **v1.3: one step forward, one step back**

  DuckDB v1.3.0 added HyperLogLog-based adaptive hash table sizing ([PR-17236](https://github.com/duckdb/duckdb/pull/17236)), which improves hash table cardinality estimates. DuckDB's own benchmarks showed TPC-DS Q67, another `ROLLUP` query, running ~2× faster with this optimization. But the same release also added a correctness fix ([PR-17259](https://github.com/duckdb/duckdb/pull/17259)) that disabled *all* column pruning below `ROLLUP` and `CUBE` operators. Instead of scanning the two `inventory` columns Q22 actually needs it scanned all of them<span id="footnote-anchor-8"></span><sup>[8](#footnote-8)</sup>.

These two forces (fixed hash tables, broken column pruning) net out to ~50% slower than the v1.1.3 baseline. An improved column pruning fix landed in [PR-20781](https://github.com/duckdb/duckdb/pull/20781), which re-enabled column pruning while keeping a targeted guard only in `RemoveDuplicateGroups`. That fix ships with v1.5.0 GA. When it does, Q22 should return toward its v1.1.3 speed, or better. To my knowledge, this is the only public, per-query, multi-version TPC-DS benchmark of DuckDB; if you've seen another, I'd like to know about it.

---

<span id="§results-clickbench"></span>

## Results: ClickBench

ClickBench tests scan-heavy web analytics patterns on a single 100M-row table.

### Overall Version Progression

**ClickBench Total Runtime (ms)**:

| Version | Total (ms) | vs. v1.0.0 |
| --- | --- | --- |
| v1.0.0 | 729 | - |
| v1.1.3 | 651 | 10.7% faster |
| v1.2.2 | 536 | 26.5% faster |
| v1.3.2 | 555 | 23.9% faster |
| v1.4.4 | 398 | 45.4% faster |
| v1.5.0-dev | 396 | 45.7% faster |

Note that v1.3.2 shows a slight regression vs. v1.2.2 in total ClickBench runtime (555ms vs 536ms). Given observed ClickBench variance in this matrix, I treat this as directional rather than a strong signal.

![ClickBench total time falls from 727 ms to 399 ms across six builds.](./images/oxbow-clickbench-runtime.png)

<span id="§query-pattern-analysis"></span>

### Query Pattern Analysis

ClickBench queries are categorized by pattern:

| Pattern | v1.0.0 Mean (ms) | v1.5.0-dev Mean (ms) | Improvement |
| --- | --- | --- | --- |
| COUNT(*) | 0.67 | ∼0 | +100% |
| GROUP BY (low cardinality) | 4.63 | 3.25 | +29.7% |
| GROUP BY (high cardinality) | 7.68 | 4.42 | +42.5% |
| String matching (LIKE) | 5.86 | 1.57 | +73.2% |
| ORDER BY with LIMIT | 6.90 | 3.77 | +45.4% |

**Key finding**: String matching (`LIKE`) is the biggest winner at 73.2%, and high-cardinality `GROUP BY` improved more than low-cardinality (42.5% vs 29.7%). String hash caching ([PR-18580](https://github.com/duckdb/duckdb/pull/18580)) is the most direct match for the LIKE gains: string processing changes have an obvious path to `LIKE` query performance. Dictionary-aware insertion ([PR-15152](https://github.com/duckdb/duckdb/pull/15152)) and fewer aggregation allocations ([PR-16849](https://github.com/duckdb/duckdb/pull/16849)) align with the high-cardinality `GROUP BY` gains concentrated in v1.2-v1.3. Higher-load-factor probing ([PR-17718](https://github.com/duckdb/duckdb/pull/17718)) fits the continued ORDER BY improvement through v1.4. I haven't run micro-benchmarks to isolate each contribution, but the per-pattern distribution matches the change history well.

---

<span id="§results-ssb-sf10"></span>

## Results: SSB (SF=10)

The Star Schema Benchmark tests classic dimensional model queries.

### Overall Version Progression

**SSB Total Runtime (ms)**:

| Version | Total (ms) | vs. v1.0.0 |
| --- | --- | --- |
| v1.0.0 | 1,356 | - |
| v1.1.3 | 1,005 | 25.9% faster |
| v1.2.2 | 1,006 | 25.8% faster |
| v1.3.2 | 1,054 | 22.3% faster |
| v1.4.4 | 1,071 | 21.0% faster |
| v1.5.0-dev | 938 | 30.8% faster |

![SSB total time by build. The two shortest times are 944 ms and 946 ms.](./images/oxbow-ssb-runtime.png)

The per-query heatmap makes the uneven progression visible. v1.1/v1.2 show broad improvement (bluer cells), v1.3/v1.4 regress on Flight 3-4 joins (warmer cells), and v1.5 recovers to the best result across most queries:

![SSB execution times by query and build, with query 4.1 on DuckDB 1.0.0 taking 114 ms.](./images/oxbow-ssb-heatmap.png)

SSB is the one benchmark where improvement isn't consistent across every version. v1.3.2 and v1.4.4 are both *slower* than v1.1.3/v1.2.2, but v1.5.0-dev fully recovers and is the fastest version overall (938ms vs 1,005ms for v1.1.3). Per-subquery plan and profiling diffs show that the v1.3/v1.4 slowdown is concentrated in specific Flight 3-4 join queries rather than spread evenly.

One outlier worth noting: `Q2.2` jumps from 4ms to 53ms in v1.4.4 (and 44ms in v1.5.0-dev), a large percentage regression but small in absolute terms. Because `Q2.2` contributes &lt;50ms to total runtime in every version, the Flight 3-4 joins are where the macro story plays out:

The persistent regression is mostly **Flights 3 and 4**, especially `Q4.1` and `Q4.2`:

| Query | v1.2.2 (ms) | v1.3.2 (ms) | v1.4.4 (ms) | v1.5.0-dev (ms) | Key movement |
| --- | --- | --- | --- | --- | --- |
| Q3.1 | 60 | 64 | 58 | 39 | Temporary +6.7% in v1.3.2, then -32.8% in v1.5 |
| Q3.2 | 60 | 64 | 56 | 37 | Temporary +6.7% in v1.3.2, then -38.3% in v1.5 |
| Q4.1 | 77 | 89 | 78 | 64 | Persistent regression in v1.3.2 (+15.6%), partial recovery in v1.4/v1.5 |
| Q4.2 | 56 | 58 | 54 | 54 | Modest regression in v1.3.2 (+3.6%), stabilizes from v1.4 onward |

I traced the SSB slowdown to a two-stage execution story, similar to the Q22 analysis approach.

- **Stage 1, v1.2.2 -> v1.3.2/v1.4.4: regression without plan-shape change**

  For representative regressors (`Q3.2`, `Q4.1`), the `EXPLAIN` plans keep the same join skeleton, join predicates, and lineorder full-scan shape across v1.2.2, v1.3.2, and v1.4.4. That makes a structural join-plan rewrite an unlikely primary cause for this regression pattern, including [PR #16443](https://github.com/duckdb/duckdb/pull/16443) as the dominant driver here.
- **Stage 2, v1.4.4 -> v1.5.0-dev: targeted recovery from scan-time filtering**

  In v1.5.0-dev, `EXPLAIN ANALYZE` for `Q3.2` and `Q4.1` shows `Dynamic Filters` on lineorder scan keys, consistent with the Bloom/SIP work in [PR #19502](https://github.com/duckdb/duckdb/pull/19502). This aligns with the strong recovery in `Q3.1` and `Q3.2`, and partial recovery in `Q4.1`.

The scan-time filtering recovery is strong enough that total SSB runtime in v1.5.0-dev (938ms) beats the previous best (v1.1.3 at 1,005ms). `Q4.2` remains slightly slower than v1.2.2, but the gains in Flight 1 and Flight 3 queries more than compensate.

---

<span id="§analysis-and-insights"></span>

## Analysis and Insights

<span id="§regression-analysis"></span>

### Regression Analysis

Suite-level improvements don't tell the whole story. Optimizations for one pattern can regress another, and the per-query data shows where.

**Adjacent-version TPC-H regressions (>10% slower)**:

| Version Jump | Query | Older (ms) | Newer (ms) | Slower by |
| --- | --- | --- | --- | --- |
| v1.3.2 → v1.4.4 | Q12 | 98 | 115 | +17.3% |
| v1.3.2 → v1.4.4 | Q20 | 95 | 110 | +15.8% |
| v1.2.2 → v1.3.2 | Q19 | 140 | 156 | +11.4% |

All three are adjacent-version regressions; none accumulate to v1.5.0-dev, where every TPC-H query is faster or equal to v1.0.0.

<span id="§how-i-ran-these-benchmarks"></span>

### How I Ran These Benchmarks

All benchmarks used BenchBox for reproducibility.

**Environment details**:

- Hardware: Mac Mini (M4, 10 cores, 16 GB unified memory)
- OS captured in benchmark artifacts: Darwin 25.3.0
- Python runtime: 3.10.17
- BenchBox CLI version in this environment: 0.1.3
- DuckDB config: `threads=10`, `memory_limit='12GB'`, `enable_progress_bar=false`, `result_cache_enabled=false`

**Run protocol**:

- Data generation ran once per benchmark.
- Load phase ran once per version and benchmark.
- Power phase ran 3 times per version and benchmark; median reported in all tables.
- No explicit OS page-cache flush between power runs, so measurements reflect warm filesystem cache behavior with DuckDB result cache disabled.

**Aggregation method**: BenchBox computes per-run per-query medians and per-run Power@Size. I report the median of three runs for each published metric (per-query time, total runtime, Power@Size). I do not recompute Power@Size from cross-run per-query medians.

Representative commands:

```text
# TPC-H SF=10
uv run benchbox run --platform duckdb \
  --benchmark tpch --scale 10 \
  --phases generate,load,power \
  --output results/duckdb-v150dev-tpch-sf10
```

Each version was tested using isolated Python environments:

```text
uv pip install duckdb==1.0.0  # Baseline
uv pip install duckdb==1.1.3  # Last v1.1
uv pip install duckdb==1.2.2  # Last v1.2
uv pip install duckdb==1.3.2  # Last v1.3
uv pip install duckdb==1.4.4  # Current LTS
uv pip install duckdb==1.5.0.dev311  # Pre-GA v1.5 dev build
```

Three runs per benchmark per version, median reported.

Run-to-run spread (max within-version spread across the matrix, non-zero power runtimes): TPC-H 2.7%, TPC-DS 72.7%, ClickBench 54.1%, SSB 13.0%. TPC-DS v1.0.0 is the primary outlier (one run at 734s vs median 441s), and ClickBench v1.1.3 had one anomalous run at 999ms vs median 651ms.

Interpretation threshold used in this post:

- `<2%` runtime deltas are directional unless variance is low for that suite/version.
- `>5%` shifts are treated as stronger signals when also visible in per-query tables.

Reproducibility artifacts:

- [BenchBox Test Matrix Runner](https://gist.github.com/joeharris76/179602f9bebf96228717e7e39937615e)
- [Test Matrix Result Analysis](https://gist.github.com/joeharris76/6752d2d9c41a5df8f47da4d6cabd74c4)
- [Version Matrix Summary CSV](https://gist.github.com/joeharris76/4ad526c9da361aba9baab3a6c40f943c)
- [Version Matrix Metrics JSON](https://gist.github.com/joeharris76/78415595e8aa0702de75642197bf28a7)

---

<span id="§conclusions-v100-to-v150-dev"></span>

## Conclusions: v1.0.0 to v1.5.0-dev

1. **Cumulative improvement is real**: 1.67× TPC-H, 1.73× TPC-DS, 1.84× ClickBench, 1.45× SSB
2. **Major rewrites delivered**: v1.1 lifted TPC-H Power@Size by 39%; overall I/O and runtime improvements reduced ClickBench runtime 46%
3. **Regressions are contained**: Regressions exist but are modest (11-17%) and don't accumulate. No TPC-H query is slower in v1.5.0-dev than v1.0.0.
4. **Workload differences matter**: SSB regressed in v1.3/v1.4, but v1.5.0-dev fully recovers to the best result overall (1.45×)
5. **Open source enables attribution**: specific PRs can be mapped to specific benchmark shifts, which is rare in database benchmarking

The bottom line: upgrade. DuckDB has earned your trust and, if you're on older versions, you're likely leaving meaningful performance on the table. In this matrix, v1.5.0-dev improves runtime by 40.0% on TPC-H, 45.7% on ClickBench, and 30.8% on SSB versus v1.0.0, with a 73.5% higher TPC-DS Power@Size score. v1.4.4 is the safe GA choice today. v1.5.0 ships March 2, 2026; run your critical queries against the pre-release build now so you know what to expect before upgrading.

---

<span id="§limitations-and-caveats"></span>

### Limitations and Caveats

- Direct evidence is cited inline. Plausible hypotheses are explicitly noted as such.
- This uses a pre-GA DuckDB 1.5 build (`1.5.0.dev311`), so final GA behavior may differ.
- Results are from one hardware profile and may not extrapolate to x86 server environments.
- Power-phase timings were collected without forced OS cache eviction, so this is a warm-cache profile.
- TPC-DS v1.0.0 shows high run-to-run variance (one run at 734s vs median 441s), driven by Q23A/Q23B instability.

  - Later versions are stable (&lt;5% spread). Median aggregation absorbs these outliers.

---

<span id="§references-and-resources"></span>

### References & Resources

- [DuckDB Official Benchmarks Guide](https://duckdb.org/docs/stable/guides/performance/benchmarks)
- [DuckDB GitHub Releases](https://github.com/duckdb/duckdb/releases)
- [New Sorting Implementation PR-17584](https://github.com/duckdb/duckdb/pull/17584)
- [DuckDB Release Calendar](https://duckdb.org/release_calendar)
- [BenchBox GitHub Repository](https://github.com/BenchBox-dev/benchbox)

---

<span id="§footnotes"></span>

## Footnotes

---

<span id="footnote-1"></span>**[1](#footnote-anchor-1).** [Faster Ducks](https://motherduck.com/blog/faster-ducks/) - MotherDuck Blog, 2025. Performance analysis of DuckDB evolution.

<span id="footnote-2"></span>**[2](#footnote-anchor-2).** [Announcing DuckDB 1.1.0 "Eatoni"](https://duckdb.org/2024/09/09/announcing-duckdb-110) - DuckDB Blog, September 2024.

<span id="footnote-3"></span>**[3](#footnote-anchor-3).** [Announcing DuckDB 1.2.0 "Histrionicus"](https://duckdb.org/2025/02/05/announcing-duckdb-120) - DuckDB Blog, February 2025.

<span id="footnote-4"></span>**[4](#footnote-anchor-4).** [Announcing DuckDB 1.3.0 "Ossivalis"](https://duckdb.org/2025/05/21/announcing-duckdb-130) - DuckDB Blog, May 2025.

<span id="footnote-5"></span>**[5](#footnote-anchor-5).** [Announcing DuckDB 1.4.0 "Andium"](https://duckdb.org/2025/09/16/announcing-duckdb-140) - DuckDB Blog, September 2025.

<span id="footnote-6"></span>**[6](#footnote-anchor-6).** [DuckDB Release Calendar](https://duckdb.org/release_calendar) and [DuckDB GitHub Releases](https://github.com/duckdb/duckdb/releases) - accessed February 25, 2026. Release calendar lists 1.5.0 as upcoming on March 2, 2026; latest GA listed in releases is v1.4.4 (January 26, 2026).

<span id="footnote-7"></span>**[7](#footnote-anchor-7).** [Redesigning DuckDB's Sort, Again](https://duckdb.org/2025/09/24/sorting-again) - DuckDB Blog, September 2025. Benchmarks on M1 Max MacBook Pro (10 cores, 64 GB RAM): 1.7-2.7× on random data, up to 10× on pre-sorted data, with wide-table sorting 2-3.4× faster at SF10-SF100.

<span id="footnote-8"></span>**[8](#footnote-anchor-8).** The column pruning issue under ROLLUP/CUBE was independently documented by GitHub user heldeo, who measured 9.3× more columns scanned on TPC-DS Q36 (another ROLLUP query) when running on S3-backed Parquet. See [Column pruning disabled for GROUP BY ROLLUP/CUBE/GROUPING SETS](https://gist.github.com/heldeo/d11057c83d76e6d4eee7bf9a05136a72). The underlying correctness fix was [PR-17259](https://github.com/duckdb/duckdb/pull/17259); the targeted performance fix is [PR-20781](https://github.com/duckdb/duckdb/pull/20781), shipping in v1.5.0.
