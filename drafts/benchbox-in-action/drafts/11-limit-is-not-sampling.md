---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: benchbox-in-action
post_number: 11
requires_release: 0.6.1
type: technical-challenge
tags: [benchmarking, benchbox, sampling, read-primitives, sql, duckdb, bigquery, methodology]
meta_description: "Returning fewer rows, scanning fewer bytes, cutting cloud spend, and getting a representative sample are four different outcomes. Measure each in BenchBox."
---

# LIMIT Is Not Sampling: What You Save and What You Lose

> Returning fewer rows, reading fewer bytes, spending less money, and getting a representative sample are four different outcomes. `LIMIT 100` delivers the first and can miss the other three.

**TL;DR**: We investigated BigQuery's `TABLESAMPLE SYSTEM` to cut query-development spend, then built a nine-query `sampling` category into BenchBox's Read Primitives benchmark to measure sample quality, timing, and scan metrics across engines. Local 3-draw runs on 60,175 TPC-H (a standard analytical SQL benchmark) `lineitem` rows across six engines show `LIMIT 100` returning matching biased aggregates without promising random or even identical rows, DuckDB's 2,048-row execution vectors swinging from 2,048 to 8,192 rows while PostgreSQL's 8 KB pages stay five times tighter, and a layout reorder shifting a `LIMIT 100` mean from `1.5` to `1.0` on an unchanged population. BigQuery and Snowflake were validated offline for SQL translation; their billing behavior below comes from vendor docs.

---

![Matrix comparing six SQL sampling patterns across four separate outcomes: fewer rows returned, fewer blocks scanned, lower documented cloud on-demand bill, and layout-safe representativeness.](../images/sampling_four_outcomes.png)

When developing an analytical query against a multi-terabyte table, tacking `LIMIT 100` onto the end feels like a quick, cheap sanity check. Results arrive fast, the payload is tiny, and you move on to the next join or aggregation.

In practice, returning fewer rows, scanning fewer storage blocks, lowering a cloud bill, and drawing a representative sample are independent properties. A query can deliver one while missing the others. We started with BigQuery's `TABLESAMPLE SYSTEM`[^bq-sample], which Google labels a Preview feature with limited support, and expanded the question into BenchBox's Read Primitives `sampling` category (BenchBox PR #5152[^pr5152], added after 0.6.0) plus an offline Python analyzer so teams can measure all four outcomes on their own tables.

## Why `LIMIT` fails as both sampling and cost control

`LIMIT 100` tells an engine to stop emitting rows after 100. Without an `ORDER BY`, SQL engines return whichever 100 rows they encounter first in scan order[^pg-select][^sf-sample]. That creates opposite failures on local engines and cloud warehouses.

On local engines, `LIMIT` can return quickly while revealing almost nothing about the rest of the table. On TPC-H `lineitem` at scale factor (SF, BenchBox's dataset-size multiplier; SF 0.01 is ~10 MB and 60,175 `lineitem` rows) on an Apple M4, every `sampling_limit` draw across all six local engines reported `100` rows with the same aggregates (`avg_price = 36,601.55`, flags `25 A / 59 N / 16 R`, `2.34%` price error, `0.088` flag distance, zero size variation). Those matching aggregates prove neither randomness nor identical row identities across runs, because SQL without `ORDER BY` makes no ordering promise, and sub-millisecond local timings at SF 0.01 reflect client and startup overhead rather than production scan savings.

On cloud warehouses, `LIMIT` often leaves the bill unchanged. BigQuery's cost-control guide states that `LIMIT` on a non-clustered table leaves bytes read and on-demand charges unchanged, billing for every referenced column across the table[^bq-cost]. On a clustered BigQuery table, `LIMIT` can stop early and bill less, sharpening scan-order bias by reading only the opening cluster. Snowflake likewise documents `LIMIT` as returning rows as fast as possible rather than sampling[^sf-sample].

## Six sampling patterns and why hybrids cannot rescue bias

BenchBox's `sampling` category compares a full-table baseline (`sampling_full_scan`) against eight sampling queries spanning six mechanics. Every query wraps an inner selection over `lineitem` inside the same five-column summary so the population and every sample use identical aggregates:

```sql
SELECT
  COUNT(*) AS sampled_rows,
  AVG(l_extendedprice) AS avg_price,
  COUNT(CASE WHEN l_returnflag = 'A' THEN 1 END) AS flag_a,
  COUNT(CASE WHEN l_returnflag = 'N' THEN 1 END) AS flag_n,
  COUNT(CASE WHEN l_returnflag = 'R' THEN 1 END) AS flag_r
FROM (
  SELECT l_extendedprice, l_returnflag
  FROM lineitem
  -- method clause goes here
) AS sampled;
```

| Pattern | BenchBox query ID(s) | Inner SQL (canonical) | What the engine reads |
| --- | --- | --- | --- |
| Unordered limit | `sampling_limit` | `LIMIT 100` | First 100 rows locally; full scan billed on unclustered BigQuery |
| Independent row sampling | `sampling_random_filter`, `sampling_bernoulli` | `WHERE RANDOM() < 0.01` or `TABLESAMPLE BERNOULLI (1)` | Every row, kept independently with 1% probability |
| Block / unit sampling | `sampling_system` | `TABLESAMPLE SYSTEM (10)` | ~10% of sampling units (DuckDB execution vectors, PostgreSQL pages, or BigQuery storage blocks), all rows inside each |
| Random top-N | `sampling_random_topn` | `ORDER BY RANDOM() LIMIT 100` | Every row, plus top-100 random key selection |
| Hybrid unit + row (+ cap) | `sampling_system_random`, `sampling_system_random_topn` | `TABLESAMPLE SYSTEM (10) WHERE RANDOM() < 0.1 [ORDER BY RANDOM() LIMIT 100]` | ~10% of units at stage 1, thinned to ~1% pre-cap rate, optional `LIMIT 100` output cap |
| Keyed sampling | `sampling_key` | `SAMPLE 1/10` (ClickHouse) | Deterministic 10% slice of the `SAMPLE BY` hash-key range |

BenchBox keeps both `sampling_random_filter` and `sampling_bernoulli` even though both flip an independent 1% coin per row. Dialect support splits between them (BigQuery, SQLite, and ClickHouse lack `BERNOULLI`, while Snowflake rejects `WHERE RANDOM() < 0.01`), and `TABLESAMPLE BERNOULLI` runs inside the base-table scan before `WHERE` filters and joins[^pg-select].

### Combining `TABLESAMPLE`, `RAND()`, and `LIMIT`: what it fixes and what it cannot

On a multi-terabyte BigQuery table, `TABLESAMPLE SYSTEM (10 PERCENT)` can still emit tens of millions of rows. A common BigQuery pattern chains a row filter and random cap behind it:

```sql
SELECT l_extendedprice, l_returnflag
FROM lineitem TABLESAMPLE SYSTEM (10 PERCENT)
WHERE RAND() < 0.1
ORDER BY RAND()
LIMIT 100;
```

Chaining the three clauses separates two controls that behave differently as tables grow: the **pre-cap rate** (`TABLESAMPLE SYSTEM (10 PERCENT)` followed by `WHERE RAND() < 0.1` targets ~1% of table rows, about 602 rows at SF 0.01) and the **output cap** (`LIMIT 100`, which truncates whatever survives to at most 100 rows, so `sampling_system_random_topn` has no nominal fraction). `TABLESAMPLE SYSTEM` prunes blocks before `WHERE RAND() < 0.1` and `ORDER BY RAND()` run (avoiding a full-table scan and a full-table top-N sort), while `LIMIT 100` bounds client payload size.

Even so, randomizing within selected blocks cannot guarantee representativeness. If stage 1 (`TABLESAMPLE SYSTEM`) reads only Q1 blocks from a date-partitioned or clustered table, downstream `RAND()` filtering and shuffling only reorder rows from Q1; no later clause can put unread blocks back into the sample. Engines also differ when a table has few sampling units. DuckDB includes each unit by chance, so stage 1 can select none and leave `LIMIT 100` with zero rows. BigQuery documents that a positive percentage of a non-empty table always returns some rows[^bq-sample], although the later `RAND()` filter can still leave fewer than 100.

## How BenchBox measures sample quality, timing, and scan metrics

BenchBox saves every measured draw under `execution.sampling` (excluding warmups) so `benchbox.core.analysis.sampling.analyze_sampling` and `examples/use_cases/sampling.py`[^example-script] can compare every method offline against `sampling_full_scan` from the same run:

- **Actual sample fraction:** median of `sampled_rows / baseline_rows`, reported alongside the planned nominal fraction (`0.10` or `0.01`, omitted for `LIMIT 100` methods).
- **Fraction variation (`fraction_cv`):** sample standard deviation divided by the mean of the sample fraction across draws. High `fraction_cv` exposes coarse sampling units.
- **Median absolute relative price error:** median of `|avg_price - baseline_price| / baseline_price` across non-empty draws when `baseline_price > 0` (omitted if the baseline price is zero). Taking absolute values before the median prevents opposite-sign errors (`-5%`, `0%`, `+5%`) from canceling to `0%`.
- **Return-flag distance:** median total variation distance between the sample's and population's shares of `l_returnflag` (`A`, `N`, `R`), computed as `0.5 * sum(|p_sample - p_pop|)` over non-empty draws. `0.000` means identical shares, `1.000` means zero overlap, and a 0.10 share transfer between two categories gives `0.100`.

Four checks keep broken or incomplete runs out of the summary ratios:

1. **Empty draws are counted and withhold ratios.** `actual_fraction` and `fraction_cv` include zero-row draws, while price error and flag distance use non-empty draws only. Any empty draw withholds speedups and resource ratios (`empty_samples`, `timing_and_scan_comparison_unavailable`).
2. **Client timing is separate from comparison eligibility.** `median_ms` reports client elapsed time for accepted uncached draws and can appear even when comparisons are unavailable. A speedup (`full_scan_median / method_median`) or resource ratio (`method_median / full_scan_median`, the opposite direction, so a `0.4` bytes-billed ratio means 40% as many bytes billed rather than 40% of runtime) requires a stable full scan, at least three matching measured iterations (excluding warmups), and every compared draw succeeding, returning rows, and running uncached. Before quoting a speedup or resource ratio, verify the `iteration` values in `execution.sampling` against your planned measured runs: matching incomplete lists (such as iterations 1, 3, and 4 out of 4 planned) do not prove completeness.
3. **Cloud warehouses require cache-off proof.** On BigQuery (per-job cache status) and Snowflake (validated `USE_CACHED_RESULT=FALSE` receipt), missing proof emits `cache_state_unknown` and withholds speedups and resource ratios (`bytes_billed`, `bytes_scanned`, `bytes_processed`, `rows_scanned`, `slot_ms`).
4. **Dialect translation fails closed.** BenchBox translates each query and compares the parsed abstract syntax tree (AST) signature (sampling method, percent or size, `< threshold` on random, `ORDER BY RANDOM()`, and `LIMIT`) against the canonical query. If a dialect would drop or alter sampling semantics, BenchBox skips that query.

## What the DuckDB and PostgreSQL runs showed

We ran the sampling queries across six local engines on 2026-12-20 on TPC-H `lineitem` SF 0.01 (`--seed 42`, **60,175 rows**, true `avg_price = 35,765.51`, flags `24.72% A / 50.51% N / 24.76% R`) with one warmup and three measured draws per query. Because `--seed 42` fixes only the generated data and leaves `RANDOM()` and `TABLESAMPLE` unseeded, random draws can differ across runs or repeat by chance; another run will produce different numbers.

On **DuckDB 2.0.1**, comparing the seven sampling queries against `sampling_full_scan` produced these measurements (matching [Comparing sampling methods](../benchmarks/sampling.md)):

| Query ID | Rows in 3 draws | Median fraction | Fraction CV | Median abs price error | Flag distance | Notes |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| `sampling_limit` | 100, 100, 100 | 0.0017 | 0.000 | 2.34% | 0.088 | Matching aggregates; row identity unchecked |
| `sampling_random_filter` | 632, 645, 616 | 0.0105 | 0.023 | 0.70% | 0.031 | Reads full table |
| `sampling_system` | 8,192, 6,144, 2,048 | 0.1021 | 0.573 | 1.05% | 0.010 | 4, 3, and 1 DuckDB vectors |
| `sampling_bernoulli` | 569, 610, 641 | 0.0101 | 0.060 | 0.91% | 0.013 | Independent 1% row draw |
| `sampling_system_random` | 735, 199, 206 | 0.0034 | 0.809 | 1.38% | 0.047 | Inherits vector-count swings |
| `sampling_random_topn` | 100, 100, 100 | 0.0017 | 0.000 | 2.41% | 0.085 | Full scan + top-100 sort |
| `sampling_system_random_topn` | 0, 100, 100 | 0.0017 | 0.866 | 1.86% | 0.086 | `empty=1 nonempty=2`; speedup withheld |

> [!IMPORTANT]
> Three draws on 60,175 rows show how each sampling mechanism behaves and how to read the offline report. Do not read these single-run price errors as a general accuracy ranking, and do not extrapolate sub-millisecond local timings (DuckDB's full scan took `0.700 ms`) to multi-gigabyte workloads.

All three DuckDB `SYSTEM` draws landed on exact multiples of 2,048 (`8,192`, `6,144`, `2,048`), giving a `0.573` fraction CV. DuckDB's `system` sampler chooses whole execution vectors (usually 2,048 rows), not storage blocks[^duckdb-sample]. A 60,175-row table holds 29 full 2,048-row vectors plus one 783-row trailing vector (30 vectors total). At a 10% inclusion rate per vector, the chance of selecting zero vectors on a draw is `0.9^30` (about `4.2%`). That exact edge case happened on draw 1 of `sampling_system_random_topn`, which returned `0, 100, 100` rows; BenchBox recorded `empty=1 nonempty=2`, scored price error and flag distance from the two non-empty draws, and withheld speedup.

Running the same queries on **PostgreSQL 16.2** against the identical 60,175 rows isolated sampling-unit granularity. PostgreSQL's `SYSTEM` samples 8 KB heap pages rather than 2,048-row execution vectors[^pg-select], giving far more sampling units per table. `sampling_system` returned **5,653, 5,758, and 6,868 rows** (`fraction_cv = 0.110`, five times tighter than DuckDB's `0.573`), `sampling_system_random` returned **507, 495, and 565 rows** (`fraction_cv = 0.072`), and `sampling_system_random_topn` returned **100, 100, and 100 rows** with zero empty draws.

![Two-panel data chart: left panel compares 3-draw TABLESAMPLE SYSTEM 10% row counts on DuckDB 2.0.1 (8192, 6144, 2048; CV 0.573) versus PostgreSQL 16.2 (5653, 5758, 6868; CV 0.110) plus the empty DuckDB hybrid draw; right panel shows controlled LIMIT 100 mean shift from 1.5 to 1.0 and lineitem return-flag distance jumping under ORDER BY l_shipdate for LIMIT (0.088 to 0.505) and SYSTEM (0.009 to 0.199) while BERNOULLI stays at 0.023 and 0.020.](../images/sampling_duckdb_draws_and_layout.png)

## Physical layout, clustering, and table size change the answer

`sampling_limit` looked tolerable on `lineitem` as loaded (`2.34%` price error, `0.088` flag distance) only because the table loads in `l_orderkey` order, spreading prices and flags across its opening 26 orders. Reordering the same rows breaks both `LIMIT` and `SYSTEM`.

In BenchBox's controlled layout test (`tests/integration/validation/test_sampling_live.py`), we create tables of 500 and 5,000 rows where half the rows hold `l_extendedprice = 1` (`'A'`) and half hold `2` (`'R'`), giving a true mean of `1.5` and a 50/50 flag split. On DuckDB 2.0.1 (`SET threads = 1`), `LIMIT 100` returned 100 rows in both layouts, yet the sample mean shifted from **`1.5`** (50 `'A'`, 50 `'R'`) when interleaved (`ORDER BY i`) to **`1.0`** (100 `'A'`, 0 `'R'`, `33.3%` error, `0.500` flag distance) when clumped (`ORDER BY i % 2, i`).

The same failure hits production-style date sorting. We made two copies of the 60,175-row SF 0.01 `lineitem` table in DuckDB 2.0.1 (`SET threads = 1`): one in `l_orderkey` order, as loaded, and one sorted by `l_shipdate` (where older shipments carry `'A'` or `'R'` and recent ones carry `'N'`). `LIMIT` and `SYSTEM` degraded sharply on the sorted copy, while `BERNOULLI` stayed about the same. The sampled rows use seeds 1 to 20. One `SYSTEM` draw in each layout was empty, so its medians cover 19 draws:

| Method (DuckDB 2.0.1, `threads=1`) | As loaded (`l_orderkey`) flag distance | Sorted by `l_shipdate` flag distance | Effect under `l_shipdate` sort |
| --- | ---: | ---: | --- |
| `LIMIT 100` (1 draw) | 0.088 | **0.505** | Returned `64 A, 0 N, 36 R` (missed all 30,397 `'N'` rows, 50.5% of the table) |
| `TABLESAMPLE SYSTEM (10 PERCENT)` (median of 19 non-empty draws) | 0.009 | **0.199** (max **0.505**) | Whole 2,048-row vectors fell inside single date regimes |
| `TABLESAMPLE BERNOULLI (1 PERCENT)` (median of 20 draws) | 0.023 | **0.020** (max 0.054) | Row-level coin flips ignored physical sort order |
| `TABLESAMPLE BERNOULLI (10 PERCENT)` (median of 20 draws) | 0.005 | **0.007** (max 0.016) | Tight estimate in both layouts |

To reproduce one cell, run this in a DuckDB database that holds the SF 0.01 `lineitem` table. Change the seed, sampling clause or table name for the others, and skip a draw when `flags_drawn` is `0`:

```sql
SET threads = 1;
CREATE TABLE by_orderkey AS
  SELECT * FROM lineitem ORDER BY l_orderkey, l_linenumber;
CREATE TABLE by_shipdate AS
  SELECT * FROM lineitem ORDER BY l_shipdate, l_orderkey, l_linenumber;

WITH population AS (
  SELECT l_returnflag, COUNT(*) / SUM(COUNT(*)) OVER () AS share
  FROM by_shipdate
  GROUP BY l_returnflag
), drawn AS (
  SELECT l_returnflag, COUNT(*) / SUM(COUNT(*)) OVER () AS share
  FROM by_shipdate TABLESAMPLE SYSTEM (10 PERCENT) REPEATABLE (1)
  GROUP BY l_returnflag
)
SELECT
  0.5 * SUM(ABS(COALESCE(drawn.share, 0) - population.share)) AS flag_distance,
  COUNT(drawn.share) AS flags_drawn
FROM population
LEFT JOIN drawn USING (l_returnflag);
```

Notice the middle two rows under `l_shipdate` order: `TABLESAMPLE SYSTEM (10 PERCENT)` read roughly 10 times as many rows (~6,000) as `TABLESAMPLE BERNOULLI (1 PERCENT)` (~600), yet its median flag distance was about 10 times worse (`0.199` versus `0.020`, max `0.505`). Block sampling is cluster sampling: when rows inside each block share similar values, positive intrablock correlation collapses effective sample size regardless of how many rows you pulled.

Google's BigQuery documentation warns directly that `TABLESAMPLE SYSTEM` on partitioned or clustered tables is more biased than on unclustered tables[^bq-sample]. Table size adds a second cliff: BigQuery typically splits tables or partitions into multiple data blocks only above roughly **1 GB**, and bills a **10 MB minimum** per referenced table under on-demand pricing[^bq-sample][^bq-pricing]. On a table smaller than one block, `TABLESAMPLE SYSTEM (10 PERCENT)` reads the whole table anyway, and because BigQuery never caches `TABLESAMPLE` results[^bq-sample], repeated runs pay for storage reads every time.

## Practical differences across eight platforms

Six local engines ran the queries they support by default on 2026-12-20. ClickHouse `sampling_key`, BigQuery and Snowflake were checked offline for SQL translation only:

| Platform | Coverage | BenchBox queries | Practical behaviors and gotchas |
| --- | --- | --- | --- |
| **DuckDB** (2.0.1) | Local (SF 0.01) | 8 (all except `sampling_key`) | `SYSTEM` samples 2,048-row execution vectors, not storage blocks (high CV on small tables); requires `PERCENT` (`SYSTEM (10)` means 10 rows)[^duckdb-sample]. Also supports `RESERVOIR`. |
| **PostgreSQL** (16.2) | Local (SF 0.01) | 8 (all except `sampling_key`) | `SYSTEM` samples 8 KB heap pages (CV `0.110` vs DuckDB's `0.573` on 60,175 rows); `TABLESAMPLE` runs before `WHERE`[^pg-select]. |
| **SQLite** (3.53.1) | Local (SF 0.01) | 4 (`full_scan`, `limit`, `random_filter`, `random_topn`) | No `TABLESAMPLE`. `RANDOM()` returns a signed 64-bit integer, scaled to `[0, 1)` by BenchBox. `LIMIT 100` returns the first 100 rows without sampling. |
| **ClickHouse** (Local 26.11.1.1) | Local (SF 0.01) | 4 run; `sampling_key` also needs `SAMPLE BY` and was not run | No `TABLESAMPLE`; `RANDOM()` maps to `randCanonical()`. Docs: `SAMPLE 1/10` is deterministic and cuts disk reads on `MergeTree` tables with an unsigned-integer `SAMPLE BY` key in the primary key[^ch-sample]. |
| **Polars** (2.1.0) | Local (SF 0.01) | 5 (`full_scan`, `limit`, `random_filter`, `bernoulli`, `random_topn`) | `random_filter` and `bernoulli` share one per-row NumPy filter; treat as one method. Top-N uses `bottom_k(100, by="_draw")`. |
| **pandas** (3.0.5) | Local (SF 0.01) | 5 (same as Polars) | Shares the same per-row NumPy filter for `random_filter` and `bernoulli`; top-N uses `nsmallest(100, "_draw")`. |
| **BigQuery** | Offline SQL translation | 7 (all except `bernoulli`, `key`) | Docs: `TABLESAMPLE SYSTEM` only, in Preview; block splits typically above ~1 GB; 10 MB per-table minimum; results never cached; `LIMIT` on unclustered tables bills full scan; views unsupported[^bq-sample][^bq-cost][^bq-pricing]. |
| **Snowflake** | Offline SQL translation | 5 (`full_scan`, `limit`, `system`, `bernoulli`, `random_topn`) | Docs: `BERNOULLI`/`ROW` (percent or `<n> ROWS`) and `SYSTEM`/`BLOCK` (micro-partitions, percent only, `REPEATABLE`/`SEED`)[^sf-sample]. Bills warehouse compute time, so micro-partition pruning cuts compute work. BenchBox skips `WHERE RANDOM() < ...` because `RANDOM()` returns a signed 64-bit integer (uniform for `ORDER BY RANDOM()`, ~50% match for `< 0.01`). |

In the DataFrame paths (Polars and pandas), `sampling_random_filter` and `sampling_bernoulli` both materialize a per-row uniform draw through NumPy over the loaded frame, adding work rather than skipping I/O when the dataset already fits in memory.

## Reproduce it locally in two commands

With BenchBox 0.6.1 (or later) and its `duckdb` extra installed, run the eight DuckDB queries three times on SF 0.01:

```bash
$ benchbox run --platform duckdb --benchmark read_primitives \
  --scale 0.01 --seed 42 --iterations 3 --non-interactive \
  --queries sampling_full_scan,sampling_limit,sampling_random_filter,sampling_system,sampling_bernoulli,sampling_system_random,sampling_random_topn,sampling_system_random_topn
```

From a clone of the BenchBox repository, pass the saved result JSON printed by that run to [examples/use_cases/sampling.py](https://github.com/BenchBox-dev/BenchBox/blob/c4f185a9fd32237029ffdb6386dd9349d588acf9/examples/use_cases/sampling.py) to compare methods offline without executing another query. This excerpt shows four of the eight methods:

```bash
$ uv run python examples/use_cases/sampling.py result.json

Full-scan rows: 60175
sampling_bernoulli: n=3 empty=0 nonempty=3 failed=0 rejected=0 median_rows=610.0 fraction=0.0101 (nominal 0.01) fraction_cv=0.060 median_abs_price_err=0.91% flag_dist=0.013 median_ms=0.7 timing_cv=0.036 speedup=1.03
sampling_limit: n=3 empty=0 nonempty=3 failed=0 rejected=0 median_rows=100.0 fraction=0.0017 (nominal n/a) fraction_cv=0.000 median_abs_price_err=2.34% flag_dist=0.088 median_ms=0.6 timing_cv=0.032 speedup=1.21
sampling_system: n=3 empty=0 nonempty=3 failed=0 rejected=0 median_rows=6144.0 fraction=0.1021 (nominal 0.10) fraction_cv=0.573 median_abs_price_err=1.05% flag_dist=0.010 median_ms=0.4 timing_cv=0.044 speedup=1.63
sampling_system_random_topn: n=3 empty=1 nonempty=2 failed=0 rejected=0 median_rows=100.0 fraction=0.0017 (nominal n/a) fraction_cv=0.866 median_abs_price_err=1.86% flag_dist=0.086 median_ms=0.5 timing_cv=0.030 speedup=n/a
  notes: empty_samples, timing_and_scan_comparison_unavailable
```

At the linked commit, the `sampling_full_scan` entry also prints `timing_and_scan_comparison_unavailable`. That only means the baseline isn't compared with itself.

From any installed BenchBox package (without a repository clone), unpack the second value from `load_result_file` and pass it to `analyze_sampling`:

```python
from benchbox.core.analysis.sampling import analyze_sampling
from benchbox.core.results.loader import load_result_file

_, bundle = load_result_file("result.json")
report = analyze_sampling(bundle)
```

To run the same comparison on a BigQuery table large enough to split across blocks (above ~1 GB), follow the cost-capped Python setup in [Comparing sampling methods](../benchmarks/sampling.md#a-cost-capped-bigquery-run). It uses SF 10, because `lineitem` at SF 1 is only about 1 GB and may be a single block. Set `query_cache=False` and `maximum_bytes_billed` on `BigQueryAdapter`. Remember that `maximum_bytes_billed` caps each individual query job, not the whole run: 7 queries with 1 warmup and 3 measured draws give 28 planned jobs (up to 56 GB at 2 GB per job), with retries, setup, loading, and validation billed separately, and if the full scan exceeds its cap, the report has no baseline. BenchBox `--dry-run` previews the workload and SQL; run a [BigQuery dry run](https://cloud.google.com/bigquery/docs/running-queries#dry-run-query)[^bq-dry-run] on the generated SQL for a byte estimate before submitting paid jobs, and verify actual `bytes_billed` in the saved bundle before raising scale.

## Matching the clause to the job

| What you need | Start with | Watch out for | Verify |
| --- | --- | --- | --- |
| Schema, type, or SQL syntax check | `LIMIT 100` (or console preview / `bq head`) | Averages and category shares reflect scan order; unclustered BigQuery `LIMIT` bills full scan | BigQuery dry-run byte estimate before repeating |
| Lower scan bytes on a large (>1 GB), unclustered table | `TABLESAMPLE SYSTEM (p)` (add `WHERE RAND() < ... LIMIT N` only to cap output) | Preview feature in BigQuery; small tables (<1 GB in BigQuery) scan every row; clustered tables bias blocks; `TABLESAMPLE` skips BigQuery cache | `actual_fraction`, `fraction_cv`, `empty_draws`, `bytes_billed` ratio |
| Layout-safe aggregate or distribution estimate | `TABLESAMPLE BERNOULLI (p)` or `WHERE RANDOM() < p` | Reads every row, cutting output without cutting scan bytes | `median_abs_price_err` and `flag_distance` across draws |
| Fixed count of unbiased rows (e.g., 100 for review) | `ORDER BY RANDOM() LIMIT N` (Snowflake `BERNOULLI (N ROWS)`, DuckDB `RESERVOIR`) | Full scan plus top-N sort; small `N` has wide variance (`lineitem` `21,844` stddev around `35,766` mean gives ~6.1% relative standard error at `N = 100`) | Whether `N` gives tight enough error |
| Repeatable, joinable 10% slice with lower disk I/O | ClickHouse `SAMPLE 1/10` (`SAMPLE BY`), or a **materialized hash-bucket column** in a BigQuery cluster/partition key (`WHERE sample_bucket = 0`) | Needs upfront schema design; inline `MOD(ABS(FARM_FINGERPRINT(id)), 10) = 0` skips block pruning (and `ABS(INT64_MIN)` can overflow) | Cross-table join match and bytes scanned vs full table |

## Test environment and limitations

- **Local runs (6 platforms):** Apple M4 (10 cores, 16 GB RAM, Darwin 27.0.0), Python 3.12.15, TPC-H `lineitem` SF 0.01 (`--seed 42`, 60,175 rows), 1 warmup plus 3 unseeded measured draws per query on 2026-12-20. Engine versions: DuckDB 2.0.1, PostgreSQL 16.2, SQLite 3.53.1, ClickHouse Local 26.11.1.1, Polars 2.1.0, pandas 3.0.5.
- **Layout experiments:** DuckDB 2.0.1 (`SET threads = 1`) on 2026-12-22, covering the controlled 500- and 5,000-row tables from `tests/integration/validation/test_sampling_live.py` and the 60,175-row SF 0.01 `lineitem` table re-sorted by `l_shipdate` (seeds 1 to 20 for `SYSTEM` and `BERNOULLI`).
- **Limitations:** SF 0.01 (60,175 rows) exercises sampling mechanics locally; sub-millisecond timings do not predict multi-gigabyte speedups. BigQuery, Snowflake and ClickHouse `sampling_key` coverage is limited to offline SQL translation and AST-signature verification, with cloud cost savings unmeasured.

Run the sampling queries against your own table layout before treating a quick query as either a valid estimate or a cost cut. If you measure the sampling category on a multi-gigabyte cloud table or find a dialect translation gap, [open an issue](https://github.com/BenchBox-dev/BenchBox/issues) with your saved bundle metrics.

## Sources

- [Comparing sampling methods](../benchmarks/sampling.md) - BenchBox worked guide
- [Read Primitives benchmark](../benchmarks/read-primitives.md) - Full query catalog and DataFrame coverage
- [examples/use_cases/sampling.py](https://github.com/BenchBox-dev/BenchBox/blob/c4f185a9fd32237029ffdb6386dd9349d588acf9/examples/use_cases/sampling.py) - Offline report script (pinned to PR #5152 merge commit)
- [BenchBox PR #5152](https://github.com/BenchBox-dev/BenchBox/pull/5152) - Read Primitives sampling queries, saved draws, and offline analysis

[^bq-sample]: [BigQuery Table Sampling](https://cloud.google.com/bigquery/docs/table-sampling) - Google Cloud documentation, accessed December 2026
[^bq-cost]: [BigQuery Estimate and Control Costs](https://cloud.google.com/bigquery/docs/best-practices-costs) - Google Cloud documentation ("Avoid using LIMIT in non-clustered tables"), accessed December 2026
[^bq-pricing]: [BigQuery Pricing](https://cloud.google.com/bigquery/pricing#on_demand_pricing) - Google Cloud documentation (10 MB minimum per referenced table), accessed December 2026
[^bq-dry-run]: [BigQuery Dry Run Queries](https://cloud.google.com/bigquery/docs/running-queries#dry-run-query) - Google Cloud documentation, accessed December 2026
[^sf-sample]: [Snowflake SAMPLE / TABLESAMPLE](https://docs.snowflake.com/en/sql-reference/constructs/sample) - Snowflake documentation, accessed December 2026
[^duckdb-sample]: [DuckDB Sampling](https://duckdb.org/docs/stable/sql/query_syntax/sample) - DuckDB documentation, accessed December 2026
[^pg-select]: [PostgreSQL SELECT / TABLESAMPLE](https://www.postgresql.org/docs/current/sql-select.html) - PostgreSQL documentation, accessed December 2026
[^ch-sample]: [ClickHouse SAMPLE Clause](https://clickhouse.com/docs/reference/statements/select/sample) - ClickHouse documentation, accessed December 2026
[^pr5152]: [BenchBox PR #5152: benchmark sampling and compare saved draws](https://github.com/BenchBox-dev/BenchBox/pull/5152) - Merged December 20, 2026 (`c4f185a9`)
[^example-script]: [examples/use_cases/sampling.py](https://github.com/BenchBox-dev/BenchBox/blob/c4f185a9fd32237029ffdb6386dd9349d588acf9/examples/use_cases/sampling.py) - BenchBox core repository
