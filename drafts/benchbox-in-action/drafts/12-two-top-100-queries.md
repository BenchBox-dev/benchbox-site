---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: benchbox-in-action
post_number: 12
requires_release: 0.6.1
type: technical-challenge
tags: [benchmarking, benchbox, top-k, read-primitives, sql, duckdb, bigquery, methodology]
meta_description: "Two top 100 queries used the same DuckDB operator. One read 4% of the table and the other read all of it. The sort column made the difference."
---

# Two top 100 queries, one operator, 24 times the reading

> Two queries each asked for the top 100 rows of a 6-million-row table. The query plan named the same operator for both. One read 24 times as many rows.

**TL;DR**: A database that sorts for the top 100 can sometimes skip most of the table. On DuckDB, a top 100 in the table's stored order read 4% of the rows. A random top 100 read all of them. The operator name was the same, so check how much a query read, not only how it sorted.

---

![Bar chart of rows DuckDB read from a table of 6,001,215 rows. A full scan and a random top 100 each read all of them. An ordered top 100 read 245,760, and LIMIT 100 read 124,928.](../images/topk_rows_read.png)

"Show me the top 100" is one of the most common questions people ask a database. It is written with `ORDER BY` and `LIMIT`, and it is often called a top-K query, where K is the number of rows you keep.

Here are two of them:

```sql
SELECT l_extendedprice, l_returnflag
FROM lineitem
ORDER BY l_orderkey, l_linenumber
LIMIT 100;

SELECT l_extendedprice, l_returnflag
FROM lineitem
ORDER BY RANDOM()
LIMIT 100;
```

The first returns the 100 rows with the lowest order numbers. The second returns 100 random rows. They look like the same amount of work, and the query plan seems to agree.

## What we measured

`lineitem` is the largest table in TPC-H, a standard benchmark for analytical databases. Our copy has 6,001,215 rows. We ran both queries on DuckDB, with a full scan and a plain `LIMIT 100` for comparison, and saved the plan for each:

| Query | Operator in the plan | Rows read | Share of table |
| --- | --- | ---: | ---: |
| Full scan | None | 6,001,215 | 100% |
| Random top 100 | `TOP_N` | 6,001,215 | 100% |
| Ordered top 100 | `TOP_N` | 245,760 | 4.1% |
| `LIMIT 100` | `STREAMING_LIMIT` | 124,928 | 2.1% |

Both top 100 queries used `TOP_N`. That operator doesn't sort the whole table. It keeps the best 100 rows found so far and throws the rest away, which saves memory and sorting time.

It doesn't, by itself, save any reading. Something else did that.

## How DuckDB skipped most of the table

DuckDB stores a table in chunks of up to 122,880 rows, called row groups. For each one, it records the lowest and highest value in every column. Our table has 53.

That helps in two ways.

**While reading,** the query keeps its best 100 rows so far. The worst of them sets a bar, and DuckDB passes that bar to the scan as a filter[^dynamic]. If a chunk's lowest order number is above the bar, no row inside can qualify, and the scan skips it.

**Before reading,** DuckDB can use the same stored values to rule chunks out[^pruner]. Our table is stored in order-number order. The first chunk ends at order 122,308 and the third starts at 245,475. The first chunk alone holds more than 100 rows, so nothing from the third chunk onward can make the top 100.

DuckDB read two chunks and skipped the other 51. To see what each step added, we turned off DuckDB's `row_group_pruner` optimizer and ran the query again. With one thread, DuckDB still read a single chunk. With eight threads it read eight, most likely because each thread had started a chunk before the bar was set.

The random query can't do this. `RANDOM()` gives each row a new value when the query runs, so there is no stored lowest or highest value to check. Any row might win, and DuckDB has to read them all.

## When sorting by a column doesn't help

Our ordered query was the best case, because the table was already stored in the order we asked for. So we tried a column that has nothing to do with storage order, and asked for the 100 highest prices:

```sql
SELECT l_extendedprice
FROM lineitem
ORDER BY l_extendedprice DESC
LIMIT 100;
```

With one thread, DuckDB read 4,825,261 rows, or 80% of the table. With 4, 8 or 10 threads, it read all of it.

The operator and the filter were still there. But nearly every chunk contains some high prices, so few chunks could be ruled out.

**The saving comes from how the table is stored, not from the query alone.** If you often ask for the latest 100 events, a table stored by event time can answer by reading a small part. The same table stored by customer might need a full read.

## Reading less is not the same as paying less

On a service that charges for the data a query reads, the ordered query can cost more.

On December 23, 2026, we ran the same queries on BigQuery with on-demand pricing. We didn't cluster the table, which means we didn't ask BigQuery to store similar rows together. The random top 100 was billed 114,294,784 bytes, the same as the full scan. The ordered top 100 was billed 210,763,776 bytes, or 1.84 times as much.

The reason is columns, not rows. BigQuery charges for each column a query uses[^bq-pricing]. The random query used two: price and return flag. The ordered query also had to read the two columns it sorted by.

This isn't a comparison of the two databases. We measured rows on one and bytes billed on the other. It shows that a query can be cheap by one measure and expensive by another.

## What to check in your own queries

- **Look at rows or bytes read, not only the operator.** In DuckDB, run `EXPLAIN (ANALYZE, FORMAT json)` and look for `total_rows_scanned`. The row count in the normal text output is what a scan passed on, which can be far smaller. Other databases report this in a query profile or a history table.
- **Compare the sort column with the storage order.** A top 100 is cheapest when they match. If one top 100 matters a lot, consider storing or clustering the table by its sort column.
- **Name only the columns you need.** This helps on any database that stores columns separately, and it lowers the bill on services that charge for bytes read.
- **Don't use a random top 100 to save work.** It is a fair way to pick 100 rows, but it reads the whole table. Our companion post ("LIMIT is not sampling: what you save and what you lose") compares other ways to sample, including one that can read less.
- **Test on a table big enough to skip.** At 60,175 rows, `lineitem` fits in one DuckDB row group, so there is nothing to leave out.

The guide on [how databases optimize LIMIT, top-K and sampling queries](../advanced/limit-topk-sampling.md) lists what ten platforms document about each of these.

## Try it yourself

With BenchBox 0.6.1 or later, this runs the four queries and saves their plans:

```bash
benchbox run --platform duckdb --benchmark read_primitives \
  --scale 1 --seed 42 --iterations 3 --non-interactive \
  --capture-plans --analyze-plans \
  --queries sampling_full_scan,sampling_limit,sampling_random_topn,sampling_topn
```

The [worked example](../advanced/limit-topk-sampling.md#a-worked-example-on-duckdb) shows how to print the report from the saved result.

## How we tested

- **Machine:** Apple M4 with 16 GB of memory.
- **Software:** DuckDB 2.0.1 with 8 threads.
- **Data:** TPC-H `lineitem` at scale factor 1, generated with seed 42.
- **Queries:** BenchBox wraps each query in a one-row summary, so the result is small and easy to check. The row counts come from the saved plans. We ran the price query and the test with one step turned off separately, with `EXPLAIN (ANALYZE, FORMAT json)`.
- **Threads matter:** the ordered query read one row group with one thread, and one or two with ten. With one, the random query reads about 49 times as much, not 24.
- **BigQuery:** the same scale, in the US region, with the result cache off and no clustering or partitioning. Each query had one warm-up and three measured runs, and its billed bytes never changed. The [guide](../advanced/limit-topk-sampling.md#does-limit-cost-a-full-scan-on-bigquery) has the command.
- **Not compared:** we leave out run times, because this post is about how much each query read.

## Sources

- [How databases optimize LIMIT, top-K and sampling queries](../advanced/limit-topk-sampling.md)
- [Read Primitives benchmark guide](../benchmarks/read-primitives.md)
- [BenchBox PR #5241: compare ordered top-N with sampling](https://github.com/BenchBox-dev/BenchBox/pull/5241)

[^dynamic]: [DuckDB PR #15099](https://github.com/duckdb/duckdb/pull/15099), which pushes the top-N filter into the scan, accessed December 2026
[^pruner]: [DuckDB PR #19655](https://github.com/duckdb/duckdb/pull/19655), which leaves out row groups a top-N query can't need, accessed December 2026
[^bq-pricing]: [BigQuery pricing](https://cloud.google.com/bigquery/pricing), Google Cloud, accessed December 2026
