---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: benchbox-in-action
post_number: 11
requires_release: 0.6.1
type: technical-challenge
tags: [benchmarking, benchbox, sampling, read-primitives, sql, duckdb, bigquery, methodology]
meta_description: "LIMIT 100 returns fewer rows, yet may not read less data, cut your bill, or return a typical slice. We measured row, block, and random sampling on DuckDB."
---

# LIMIT is not sampling: what you save and what you lose

> `LIMIT 100` returns fewer rows. It may not read less data, cost less, or show a typical slice of the table.

**TL;DR**: `LIMIT 100` missed a 50.5% category completely on a date-sorted table and billed a full column scan on unclustered BigQuery. Row sampling fixes bias by reading the table; block sampling can read less, yet fails badly when few blocks are drawn from sorted data.

---

![Dot chart of samples from one table sorted by date. In the whole table, 50.5% of rows are in the largest category. LIMIT 100 returned 0%. Nineteen block samples ranged from 0% to 100%. Twenty row samples stayed between 45% and 54%.](../images/sampling_share_by_method.png)

Adding `LIMIT 100` to an exploratory query returns a small result quickly, inviting four assumptions:

1. The query returns fewer rows.
2. The database reads less data.
3. You pay less.
4. The rows are typical (their averages and proportions match the whole table).

`LIMIT` guarantees only the first. We added sampling queries to BenchBox to measure the other three on DuckDB and PostgreSQL, and verified billing on BigQuery.

## Separate row count from bytes read and billing

`LIMIT 100` tells the database to stop after 100 rows. Without `ORDER BY`, SQL allows the engine to return any 100 rows[^pg-select], usually the first ones stored on disk. On a date-ordered table, you see only the oldest dates. How much the engine scans before stopping varies by engine; see [How databases optimize LIMIT, top-K and sampling queries](../advanced/limit-topk-sampling.md) for ten platforms.

`LIMIT` may not lower cloud bills either. BigQuery's on-demand pricing bills bytes scanned, and Google notes that `LIMIT` skips bytes only on clustered tables (tables physically grouped by column values)[^bq-cost]. On an unclustered 6-million-row BigQuery table, `LIMIT 100` on two columns billed 109 MiB (`114,294,784` bytes), identical to a full scan of those columns.

## Compare row sampling, block sampling, and random ordering

- **Row sampling** (`TABLESAMPLE BERNOULLI (1)`) gives every row an equal chance of selection, eliminating storage-order bias while usually reading the full table.
- **Block sampling** (`TABLESAMPLE SYSTEM (10)`) picks whole storage blocks so the engine can skip the rest, risking bias when neighboring rows share values.
- **Random ordering** (`ORDER BY RANDOM() LIMIT 100`) picks 100 unbiased rows after scanning the whole table. (Our companion post, "Two top 100 queries, one operator, 24 times the reading", explains why sorting by a stored column can read far less.)

| Method | Fewer rows returned | Less data read | Lower BigQuery bill | Typical rows |
| --- | --- | --- | --- | --- |
| `LIMIT 100` | Yes | Sometimes | Only on clustered tables | No guarantee |
| Row sampling | Yes | Usually not | No | Yes, with enough rows |
| Random ordering | Yes | No | No | Yes, though 100 rows is small |
| Block sampling | Yes | Yes, with many blocks | Yes, usually above ~1 GB[^bq-sample] | Not when similar rows cluster |

Exact syntax varies by engine; the [sampling guide](../benchmarks/sampling.md) lists each dialect.

## Check sample error and block-size variance

We tested TPC-H `lineitem` (60,175 rows at scale factor 0.01) three times per method on DuckDB and compared average price against the true table average:

| Method | Rows returned per run | Median error in average price |
| --- | --- | ---: |
| `LIMIT 100` | 100, 100, 100 | 2.34% |
| Random ordering, 100 rows | 100, 100, 100 | 2.41% |
| Row sampling, 1% | 569, 610, 641 | 0.91% |
| Block sampling, 10% | 8,192, 6,144, 2,048 | 1.05% |

Values are medians of three runs: too few to rank accuracy, yet enough to expose two traps.

- **`LIMIT` looked unbiased by luck.** This table is stored by order number, which barely correlates with price, so the first 100 rows happened to be a fair mix.
- **Block sample sizes swung 4x.** DuckDB samples 2,048-row blocks, and this table holds only 30 blocks: one draw picked four blocks, another picked one, and a draw can even come back empty. PostgreSQL samples smaller blocks, so its three runs returned 5,653, 5,758, and 6,868 rows.

## Test how physical sort order breaks LIMIT and block samples

Next, we sorted a copy of the exact same rows by ship date. Recent shipments carry return flag `N`, which makes up 50.5% of the table. We drew 20 block samples and 20 row samples from both copies:

| Method | Share of `N` rows, original order | Share of `N` rows, sorted by date |
| --- | ---: | ---: |
| `LIMIT 100` | 59% | **0%** |
| Block sampling, 10% (19 non-empty) | 48% to 56% | **0% to 100%** |
| Row sampling, 1% | 46% to 55% | 45% to 54% |

On the date-sorted table, `LIMIT 100` missed the 50.5% `N` category completely with no warning.

Block sampling became a gamble because this 60,175-row table has only 30 DuckDB blocks, so each 10% draw picked roughly three date-grouped blocks: five non-empty draws had no `N` rows and three had only `N`. Large tables with thousands of blocks smooth out much of that variance, yet low-percentage draws or cloud warehouses with very large storage blocks hit the same trap.

Row sampling barely shifted (45% to 54%) because it ignores physical storage order.

## Match the sampling method to your goal

- **Check that a query compiles and runs**: use `LIMIT 100`, run a BigQuery dry run first to check scanned bytes[^bq-dry-run], and never trust its aggregates.
- **Estimate an average or category share**: use row sampling (expect a full scan).
- **Inspect 100 random rows**: use `ORDER BY RANDOM() LIMIT 100`, knowing 100 rows can still drift ~5% from the true mean.
- **Scan less of a large table**: use block sampling only after checking whether similar rows are stored together. On BigQuery, check current Preview status and note repeated queries re-bill each draw[^bq-sample].

Before relying on any sample, draw it several times against one full scan. If draws disagree, raise the sample size or switch methods.

## Run the sampling comparison on your own data

With BenchBox 0.6.1 or later, run BenchBox's `read_primitives` micro-benchmark on DuckDB:

```bash
benchbox run --platform duckdb --benchmark read_primitives \
  --scale 0.01 --seed 42 --iterations 3 --non-interactive \
  --queries sampling_full_scan,sampling_limit,sampling_random_topn,sampling_bernoulli,sampling_system
```

Your numbers will vary because sampling is random. See the [sampling guide](../benchmarks/sampling.md) for reporting, BigQuery cost caps, and [the sorted-table SQL](../benchmarks/sampling.md#layout-changes-limit-not-its-size). If you run this on a large cloud table, [open an issue](https://github.com/BenchBox-dev/BenchBox/issues) and share what you saw.

## Review the test setup and limits

- **Environment**: Apple M4 (16 GB RAM), DuckDB 2.0.1, PostgreSQL 16.2; runs recorded December 20-23, 2026.
- **Local data**: TPC-H `lineitem` at scale factor 0.01 (~10 MB full dataset, 60,175 rows, fixed data-generation seed 42). Unsorted runs used 1 warm-up and 3 measured iterations; sorted-table runs used single-threaded DuckDB with 20 repeatable draws per method (1 of 20 block draws was empty, so the range covers 19).
- **BigQuery**: TPC-H `lineitem` at scale factor 1 (~1 GB, 6 million rows), US region, on-demand pricing, result cache off (1 warm-up, 3 measured runs; billed bytes were constant across runs). Clustered-table and block-sampling billing details come from Google Cloud documentation.
- **Scope**: Run times are omitted because a 60,175-row table does not represent large-table scan latency.

## Sources

- [Comparing sampling methods](../benchmarks/sampling.md)
- [How databases optimize LIMIT, top-K and sampling queries](../advanced/limit-topk-sampling.md)
- [Read Primitives benchmark guide](../benchmarks/read-primitives.md)
- [BenchBox PR #5152: benchmark sampling and compare saved draws](https://github.com/BenchBox-dev/BenchBox/pull/5152)

[^bq-sample]: [BigQuery table sampling](https://cloud.google.com/bigquery/docs/table-sampling), Google Cloud documentation, accessed December 2026
[^bq-cost]: [Estimate and control BigQuery costs](https://cloud.google.com/bigquery/docs/best-practices-costs), Google Cloud documentation, accessed December 2026
[^bq-dry-run]: [BigQuery dry run queries](https://cloud.google.com/bigquery/docs/running-queries#dry-run-query), Google Cloud documentation, accessed December 2026
[^pg-select]: [PostgreSQL SELECT](https://www.postgresql.org/docs/current/sql-select.html), PostgreSQL documentation, accessed December 2026
