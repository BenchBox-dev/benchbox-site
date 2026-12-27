---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: benchbox-in-action
post_number: 11
requires_release: 0.6.1
type: technical-challenge
tags: [benchmarking, benchbox, sampling, read-primitives, sql, duckdb, bigquery, methodology]
meta_description: "LIMIT 100 returns fewer rows, but it may not read less data, cost less or show a typical slice of your table. We measured the alternatives."
---

# LIMIT is not sampling: what you save and what you lose

> `LIMIT 100` returns fewer rows. It may not read less data, cost less or show you a typical slice of the table.

**TL;DR**: `LIMIT 100` gives you whichever rows the database reaches first. When we sorted a 60,175-row table by date, those 100 rows missed a category that makes up half the table. Picking rows at random fixed that but usually reads the whole table; picking blocks of rows can read less, but it can also mislead you when similar rows are stored together.

---

![Dot chart of samples from one table sorted by date. In the whole table, 50.5% of rows are in the largest category. LIMIT 100 returned 0%. Nineteen block samples ranged from 0% to 100%. Twenty row samples stayed between 45% and 54%.](../images/sampling_share_by_method.png)

You want to try a query on a very large table, so you add `LIMIT 100`. A small result comes back quickly. It is tempting to assume the query was cheap and those rows are typical.

Those are four separate outcomes:

1. The query returns fewer rows.
2. The database reads less data.
3. You pay less.
4. The rows are typical: their averages and proportions are close to the whole table's.

`LIMIT` promises only the first. We added a set of sampling queries to BenchBox to measure the others, then ran them on local databases and checked billing on BigQuery.

## What `LIMIT` does

`LIMIT 100` tells the database to stop after 100 rows. Unless you also sort the rows, the database can return any 100 it likes[^pg-select]. In practice, you usually get the first ones it reads. If the table is stored by date, you may see only the oldest dates.

How much it reads before it stops depends on the database and the rest of the query. We compare ten platforms in [How databases optimize LIMIT, top-K and sampling queries](../advanced/limit-topk-sampling.md).

It may not save money either. BigQuery's on-demand pricing charges for the data a query reads. Google says that `LIMIT` doesn't reduce that amount unless the table is clustered, meaning that rows with similar values are stored together[^bq-cost]. On December 23, 2026, we checked this on an unclustered table of 6 million rows: `LIMIT 100` on two columns was billed 114,294,784 bytes, exactly the same as reading those columns in full. On a clustered table, `LIMIT` can stop early and cost less, but you still get whichever rows came first.

## Three ways to sample

**Row sampling** gives every row the same small chance of being picked. `TABLESAMPLE BERNOULLI (1)` keeps about 1% of rows. The order of the table can't skew the result, but the database usually still reads every row.

**Block sampling** picks whole blocks, the groups of rows that a database stores or processes together. `TABLESAMPLE SYSTEM (10)` keeps about 10% of blocks. The database can skip the rest, so it can read less. The risk is that neighboring rows are often alike, so a few blocks may not look like the whole table.

**Random ordering** shuffles the table and keeps the top rows: `ORDER BY RANDOM() LIMIT 100`. You get 100 random rows, but the database reads the whole table to find them. Our companion post ("Two top 100 queries, one operator, 24 times the reading") explains why sorting by a stored column can read far less.

| Method | Fewer rows returned | Less data read | Lower BigQuery bill | Typical rows |
| --- | --- | --- | --- | --- |
| `LIMIT 100` | Yes | Sometimes | Only on clustered tables | No guarantee |
| Row sampling | Yes | Usually not | No | Yes, with enough rows |
| Random ordering | Yes | No | No | Yes, but 100 rows is a small sample |
| Block sampling | Yes | Yes, if there are many blocks | Yes, usually above about 1 GB[^bq-sample] | Not if similar rows are stored together |

The syntax varies by database. The [sampling guide](../benchmarks/sampling.md) lists what BenchBox runs on each one.

## What we measured

We used `lineitem`, the largest table in TPC-H, a standard benchmark for analytical databases. Our small copy has 60,175 rows. We ran each query three times on DuckDB and compared its average price with the true average:

| Method | Rows returned in each run | Typical error in average price |
| --- | --- | ---: |
| `LIMIT 100` | 100, 100, 100 | 2.34% |
| Random ordering, 100 rows | 100, 100, 100 | 2.41% |
| Row sampling, 1% | 569, 610, 641 | 0.91% |
| Block sampling, 10% | 8,192, 6,144, 2,048 | 1.05% |

The typical error is the median, or middle value, of the three runs. Three runs are too few to rank the methods, but two things stand out.

**`LIMIT` looked as good as random.** That was luck. This table is stored by order number, which has little to do with price, so its first 100 rows were a fair mix.

**Block samples varied widely in size.** DuckDB samples groups of 2,048 rows, and this table has only 30 of them. One run picked four groups and another picked one. A sample can even be empty. PostgreSQL samples much smaller groups, so its three runs were closer: 5,653, 5,758 and 6,868 rows.

## The same rows in a different order

Next, we sorted a copy of the table by ship date. The rows were identical; only their order changed.

Each row has a return flag: `A`, `N` or `R`. Recent shipments are mostly `N`, which makes up 50.5% of the table. A typical sample should therefore be about half `N`. We drew 20 block samples and 20 row samples from each copy:

| Method | Share of `N` rows, original order | Share of `N` rows, sorted by date |
| --- | ---: | ---: |
| `LIMIT 100` | 59% | **0%** |
| Block sampling, 10% | 48% to 56% | **0% to 100%** |
| Row sampling, 1% | 46% to 55% | 45% to 54% |

On the sorted table, `LIMIT 100` returned no `N` rows at all. It missed half the table and gave no sign of it.

Block sampling became a gamble. Five samples had no `N` rows, and three had nothing else. A typical block sample had about 10 times as many rows as a row sample, but the extra rows didn't help, because each block held rows from nearly the same dates.

Row sampling barely changed. It ignores where rows are stored.

## Which one to use

- **To check that a query runs,** use `LIMIT 100`, but don't trust its averages. On BigQuery, do a dry run first to see how much data the query will read[^bq-dry-run].
- **To estimate an average or a share,** use row sampling. It usually reads the whole table.
- **To look at 100 random rows,** use random ordering. It also reads the whole table, and an average from 100 rows can easily be 5% off.
- **To read less of a very large table,** use block sampling. Check first whether similar rows are stored together. On BigQuery, this is a Preview feature, and repeated queries are charged each time[^bq-sample].

Before you rely on a sample, draw it several times and compare it with one full scan. If the draws disagree, take a larger sample or change the method.

## Try it on your own data

With BenchBox 0.6.1 or later, this runs the same comparison on DuckDB:

```bash
benchbox run --platform duckdb --benchmark read_primitives \
  --scale 0.01 --seed 42 --iterations 3 --non-interactive \
  --queries sampling_full_scan,sampling_limit,sampling_random_topn,sampling_bernoulli,sampling_system
```

Your samples will differ from ours, because they are random. The [sampling guide](../benchmarks/sampling.md) explains how to turn the saved result into a report and how to cap the cost of a BigQuery run. It also has [the SQL for the sorted-table test](../benchmarks/sampling.md#layout-changes-limit-not-its-size).

If you try this on a large cloud table, [open an issue](https://github.com/BenchBox-dev/BenchBox/issues) and tell us what you found.

## How we tested

- **Machine:** Apple M4 with 16 GB of memory.
- **Software:** DuckDB 2.0.1 and PostgreSQL 16.2.
- **Data:** TPC-H `lineitem` at scale factor 0.01 (about 10 MB for the full dataset), generated with seed 42.
- **First table:** one warm-up and three measured runs of each query, on December 20, 2026.
- **Sorted-table test:** DuckDB on one thread, on December 22, 2026. We drew 20 repeatable samples per method and ran `LIMIT` once. One block sample from each table was empty, so those ranges cover 19.
- **BigQuery:** scale factor 1, US region, on-demand pricing, result cache off. Each query had one warm-up and three measured runs, and its billed bytes never changed. What we say about clustered tables and block sampling there comes from Google's documentation.
- **Not compared:** we leave out run times, because a table this small says little about a large one.

## Sources

- [Comparing sampling methods](../benchmarks/sampling.md)
- [How databases optimize LIMIT, top-K and sampling queries](../advanced/limit-topk-sampling.md)
- [Read Primitives benchmark guide](../benchmarks/read-primitives.md)
- [BenchBox PR #5152: benchmark sampling and compare saved draws](https://github.com/BenchBox-dev/BenchBox/pull/5152)

[^bq-sample]: [BigQuery table sampling](https://cloud.google.com/bigquery/docs/table-sampling), Google Cloud documentation, accessed December 2026
[^bq-cost]: [Estimate and control BigQuery costs](https://cloud.google.com/bigquery/docs/best-practices-costs), Google Cloud documentation, accessed December 2026
[^bq-dry-run]: [BigQuery dry run queries](https://cloud.google.com/bigquery/docs/running-queries#dry-run-query), Google Cloud documentation, accessed December 2026
[^pg-select]: [PostgreSQL SELECT](https://www.postgresql.org/docs/current/sql-select.html), PostgreSQL documentation, accessed December 2026
