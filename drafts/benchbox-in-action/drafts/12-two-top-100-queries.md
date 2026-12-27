---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: benchbox-in-action
post_number: 12
requires_release: 0.6.1
type: technical-challenge
tags: [benchmarking, benchbox, top-k, read-primitives, sql, duckdb, bigquery, methodology]
meta_description: "Two top-100 queries shared the exact same DuckDB TOP_N operator, yet one scanned 4.1% of the table and the other scanned 100%. Storage order decided it."
---

# Two top 100 queries, one operator, 24 times the reading

> Two queries asked for the top 100 rows of a 6-million-row table. DuckDB planned the exact same `TOP_N` operator for both, yet one read 24 times as many rows.

**TL;DR**: On DuckDB, an ordered top-100 query matching storage order read 4.1% of a 6-million-row table, while a random top-100 query read 100%. Both plans showed `TOP_N`, so check rows or bytes actually scanned, not only the sort operator.

---

![Bar chart of rows DuckDB read from a table of 6,001,215 rows. A full scan and a random top 100 each read all of them. An ordered top 100 read 245,760, and LIMIT 100 read 124,928.](../images/topk_rows_read.png)

A top-K query uses `ORDER BY` and `LIMIT` to return the top K rows. Here are two of them:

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

The first returns the 100 rows with the lowest order keys; the second returns 100 random rows.

## Compare plan operators against rows actually scanned

We ran both queries on DuckDB against TPC-H `lineitem` (6,001,215 rows), alongside a full scan and plain `LIMIT 100`, and captured each execution plan:

| Query | Operator in the plan | Rows read | Share of table |
| --- | --- | ---: | ---: |
| Full scan | None | 6,001,215 | 100% |
| Random top 100 | `TOP_N` | 6,001,215 | 100% |
| Ordered top 100 | `TOP_N` | 245,760 | 4.1% |
| `LIMIT 100` | `STREAMING_LIMIT` | 124,928 | 2.1% |

Both top-100 queries used `TOP_N`, which keeps only the best 100 rows seen so far to save memory and sorting work. `TOP_N` by itself does not skip input rows.

## Prune row groups using min/max bounds

DuckDB stores tables in chunks of up to 122,880 rows (row groups) and records each column's min and max value per chunk. Our 6-million-row table spans 53 partially filled chunks.

Those bounds skip work in two places:

- **During scanning**, `TOP_N` pushes the 100th-best value seen so far into the scan as a filter[^dynamic]. Any chunk whose minimum order key exceeds that threshold is skipped.
- **Before scanning**, DuckDB's pre-scan chunk pruner (`row_group_pruner`) rules out chunks using stored bounds[^pruner]. Because `lineitem` is stored in `l_orderkey` order, chunk 1 ends at order key 122,308 and chunk 3 starts at 245,475; chunk 1 already holds more than 100 rows, so chunks 3 through 53 cannot qualify.

DuckDB read two chunks and skipped 51. Disabling `row_group_pruner` left 1-thread execution at 1 chunk, while 8 threads read 8 chunks because every thread began scanning before the threshold arrived.

The random query cannot prune anything: `RANDOM()` computes fresh values at runtime with no stored min/max bounds, so DuckDB scans every row.

## Align your sort column with physical storage order

To test a column unrelated to storage order, we asked for the 100 highest prices:

```sql
SELECT l_extendedprice
FROM lineitem
ORDER BY l_extendedprice DESC
LIMIT 100;
```

At 1 thread, DuckDB read 4,825,261 rows (80% of the table). At 4, 8, or 10 threads, it read 100%. Because high prices appear across nearly every chunk, min/max bounds ruled almost nothing out.

**Storage order drives the saving, not the query alone.** A table stored by event time answers "latest 100 events" cheaply; the same table stored by customer forces a full scan.

## Count billed columns on columnar cloud warehouses

On an unclustered 6-million-row BigQuery table with on-demand pricing, the random top 100 billed 109 MiB (`114,294,784` bytes), matching a full scan. The ordered top 100 billed 201 MiB (`210,763,776` bytes), or 1.84x as much.

BigQuery bills every column a query reads[^bq-pricing]. The random query read two columns (`l_extendedprice`, `l_returnflag`), whereas the ordered query also read the two sort columns (`l_orderkey`, `l_linenumber`). We measured rows on DuckDB and bytes billed on BigQuery to show that one query can be cheap by one metric and expensive by another.

## Check five query and storage habits

- **Inspect rows or bytes scanned, not only the operator.** In DuckDB, run `EXPLAIN (ANALYZE, FORMAT json)` and check `total_rows_scanned`; plain text `EXPLAIN ANALYZE` shows rows emitted after filtering, which can be far smaller.
- **Align sort columns with storage order.** Store or cluster tables by the primary sort column behind frequent top-K queries.
- **Select only required columns.** Columnar engines skip unread columns, cutting cloud scan bills immediately.
- **Avoid random top-K as a fast sample.** It reads the entire table; our companion post ("LIMIT is not sampling: what you save and what you lose") compares sampling options that can skip blocks.
- **Test on tables large enough to prune.** At 60,175 rows, `lineitem` fits inside one DuckDB row group, leaving nothing to skip.

See [How databases optimize LIMIT, top-K and sampling queries](../advanced/limit-topk-sampling.md) for what ten platforms document across these behaviors.

## Run the top-100 plan check yourself

With BenchBox 0.6.1 or later, run BenchBox's `read_primitives` micro-benchmark on DuckDB and capture plans:

```bash
benchbox run --platform duckdb --benchmark read_primitives \
  --scale 1 --seed 42 --iterations 3 --non-interactive \
  --capture-plans --analyze-plans \
  --queries sampling_full_scan,sampling_limit,sampling_random_topn,sampling_topn
```

Follow the [worked example](../advanced/limit-topk-sampling.md#a-worked-example-on-duckdb) to print the row-count report from the saved result.

## Review the test setup and thread effects

- **Environment**: Apple M4 (16 GB RAM), DuckDB 2.0.1 (8 threads), TPC-H `lineitem` at scale factor 1 (6,001,215 rows, seed 42).
- **Plan capture**: BenchBox wraps each query in a one-row summary for easy verification; row counts come from saved JSON plans, and the price query and `row_group_pruner` toggle ran directly via `EXPLAIN (ANALYZE, FORMAT json)`.
- **Thread sensitivity**: the ordered query read 1 chunk on 1 thread (a 49x gap vs random) and 1 to 2 chunks on 10 threads.
- **BigQuery (December 23, 2026)**: same SF 1 table, US region, unclustered, result cache off, 1 warm-up and 3 timed runs (billed bytes never changed; see [BigQuery command](../advanced/limit-topk-sampling.md#does-limit-cost-a-full-scan-on-bigquery)). Run times are omitted because this post measures data read.

## Sources

- [How databases optimize LIMIT, top-K and sampling queries](../advanced/limit-topk-sampling.md)
- [Read Primitives benchmark guide](../benchmarks/read-primitives.md)
- [BenchBox PR #5241: compare ordered top-N with sampling](https://github.com/BenchBox-dev/BenchBox/pull/5241)

[^dynamic]: [DuckDB PR #15099](https://github.com/duckdb/duckdb/pull/15099), which pushes the top-N filter into the scan, accessed December 2026
[^pruner]: [DuckDB PR #19655](https://github.com/duckdb/duckdb/pull/19655), which leaves out row groups a top-N query can't need, accessed December 2026
[^bq-pricing]: [BigQuery pricing](https://cloud.google.com/bigquery/pricing), Google Cloud, accessed December 2026
