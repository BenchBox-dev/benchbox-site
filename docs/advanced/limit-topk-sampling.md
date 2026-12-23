---
tags: [intermediate, concept, read-primitives, performance]
---

# How databases optimize LIMIT, top-K and sampling queries

These three queries all return 100 rows from the same table:

```sql
SELECT * FROM lineitem LIMIT 100;
SELECT * FROM lineitem ORDER BY l_orderkey LIMIT 100;
SELECT * FROM lineitem ORDER BY RANDOM() LIMIT 100;
```

The first can stop after a few blocks. The third has to look at every row. The second can do either, depending on the engine, its version and how the table is stored. The number of rows you get back tells you nothing about how many were read, and neither number tells you what you will pay.

This page explains the optimizations behind that difference, how platforms compare, and which BenchBox queries show it.

```mermaid
flowchart TD
    Q["Query with LIMIT n"] --> O{"ORDER BY?"}
    O -->|"No"| STOP["Stop once n rows are found"]
    O -->|"RANDOM()"| ALL["Read every row and keep the best n"]
    O -->|"A column"| K{"Does the engine know where the first rows are?"}
    K -->|"Yes, from an index or sort order"| ORDER["Read in order, then stop"]
    K -->|"Partly, from block min and max values"| SKIP["Skip blocks that cannot hold a top row"]
    K -->|"No"| ALL
```

## The optimizations

### Early stop

A `LIMIT` without `ORDER BY` accepts any rows, so the engine can stop as soon as it has enough.

- **Saves:** reading, and everything after it.
- **Doesn't help when:** an earlier step must finish first, such as a sort, an aggregate or building a hash table. A selective filter also means reading further to find enough matches. Parallel engines may read one block per thread before they stop.
- **Watch out:** you get whichever rows come first. That is not a random sample.

### Bounded top-K

`ORDER BY x LIMIT n` doesn't need a full sort. The engine keeps the best *n* rows seen so far, often in a heap, and drops the rest.

- **Saves:** memory, sorting and spilling to disk.
- **Doesn't save reading.** On its own, this step still looks at every row.
- **Doesn't help when:** *n* is large. Some engines switch back to a full sort.

Plans often name this step: `TOP_N` in DuckDB, `top-N heapsort` in PostgreSQL, `SortWithLimit` in Snowflake and `TakeOrderedAndProject` in Spark.

### Block skipping

Column stores record the smallest and largest value in each block. Once the engine holds *n* candidates, it knows the worst value that still qualifies. It can skip any block whose range can't beat that value. Some engines also read the most promising blocks first, so the bar rises sooner, or use the stored ranges to rule out blocks before reading any.

- **Saves:** reading.
- **Helps most when:** the table is stored in, or close to, the order you sort by.
- **Doesn't help when:** every block spans the full range of values, the table has only one block, or you sort by an expression such as `RANDOM()`, which has no stored range.

### Reading in order

If an index or the table's sort key already matches the `ORDER BY`, the engine reads rows in that order and stops after *n*. There is nothing left to sort.

- **Saves:** both reading and sorting.
- **Doesn't help when:** the `ORDER BY` columns or directions don't match the index or sort key.

### Late fetch

The engine finds the top *n* rows using only the sort column, then reads the other columns for those rows alone. This is also called late materialization.

- **Saves:** reading wide or large columns.
- **Doesn't help when:** the query returns few columns, or *n* is above the engine's limit for this step.

### Block and row sampling

Block sampling (`TABLESAMPLE SYSTEM`) picks whole blocks and can skip the others. Row sampling (`TABLESAMPLE BERNOULLI` or `WHERE RANDOM() < p`) decides row by row, so it generally has to read the rows it throws away.

- **Block sampling saves reading**, but rows in a block tend to be alike, so estimates can be biased.
- **Row sampling is a better sample**, but usually costs a full scan.
- **Neither helps much on a small table.** With one block, block sampling reads all or nothing.

## Which BenchBox query shows it

The [Read Primitives](../benchmarks/read-primitives.md) `sampling` queries return the same five-column summary of `lineitem`, so you can compare them directly.

| Query ID | What it asks for | What it shows |
|---|---|---|
| `sampling_full_scan` | All | The baseline |
| `sampling_limit` | Any 100 | Early stop |
| `sampling_random_topn` | 100 random rows | Bounded top-K without skipping |
| `sampling_topn` | The first 100 rows by order key and line number | Bounded top-K, plus skipping or reading in order if the engine supports it |
| `sampling_system` | About 10% of blocks | Block sampling |
| `sampling_bernoulli` | About 1% of rows | Row sampling |

The most useful comparison is `sampling_topn` with `sampling_random_topn`. Both keep 100 rows, but only the first gives the engine a chance to skip data. If both read the whole table, the engine didn't skip anything on this table.

`sampling_topn` is not a sample. It returns the same rows every time, and they are the lowest keys in the table.

Older queries cover related cases:

- `limit` and `limit_ordered` both run `SELECT * ... ORDER BY l_orderkey, l_linenumber LIMIT 100`. Despite its name, `limit` does sort. These two return every column, so they can benefit from late fetch.
- `topn` sorts by `l_extendedprice`, which isn't related to storage order. It is a harder case for block skipping.
- `optimizer_limit_pushdown` puts a sorted `LIMIT` above a join.
- `approx_top_k_lineitem` finds the most frequent values. That is a different problem, despite the similar name.

## A worked example on DuckDB

`sampling_topn`, the platforms it runs on and the rows-read lines in the report were added **after 0.6.0**. Use a checkout that includes them. Run four queries at scale 1, which gives `lineitem` about 6 million rows:

```bash
benchbox run --platform duckdb --benchmark read_primitives \
  --scale 1 --seed 42 --iterations 3 --non-interactive \
  --capture-plans --analyze-plans \
  --queries sampling_full_scan,sampling_limit,sampling_random_topn,sampling_topn
```

`--capture-plans --analyze-plans` runs each query again after the timed runs, to record what the engine did. Then print the report from the saved result:

```bash
uv run python examples/use_cases/sampling.py result.json
```

On DuckDB 2.0.1 with 8 threads, the captured plans showed:

| Query ID | Operator | Rows read | Share of table |
|---|---|---:|---:|
| `sampling_full_scan` | None | 6,001,215 | 100% |
| `sampling_limit` | `STREAMING_LIMIT` | 124,928 | 2.1% |
| `sampling_random_topn` | `TOP_N (K=100)` | 6,001,215 | 100% |
| `sampling_topn` | `TOP_N (K=100)` | 245,760 | 4.1% |

**The two top-N queries used the same operator, but one read about 24 times as many rows.** The operator name tells you how the engine sorted. It doesn't tell you what it read.

The saved plans explain each number:

- DuckDB stores tables in row groups of 122,880 rows. This table has 53. `sampling_topn` read two of them and `sampling_random_topn` read all 53. Two steps did this. The scan's `Dynamic Filter (l_orderkey)` skips row groups that can't beat the best rows so far. DuckDB also rules out row groups before reading, from their stored smallest and largest values. With that second step turned off, 8 threads read 8 row groups instead of 2, most likely because each thread had started one before the filter was ready.
- `sampling_limit` scanned twice. It found 100 row positions in the first 2,048 rows, then fetched the other columns from one row group. That is late fetch.

### When the order doesn't match the table

`lineitem` is generated in order-key order, which is the best case for `sampling_topn`. To see a harder case, we sorted the same table by a column that has nothing to do with storage order:

```sql
EXPLAIN (ANALYZE, FORMAT json)
SELECT l_extendedprice FROM lineitem ORDER BY l_extendedprice DESC LIMIT 100;
```

The `total_rows_scanned` field shows the rows read. With one thread, DuckDB read 4,825,261 rows, or 80% of the table. With 4, 8 or 10 threads it read all of it. Every row group holds a wide range of prices, so few can be ruled out.

> [!IMPORTANT]
> These numbers describe one table on one DuckDB version. `sampling_topn` read one row group with one thread, and one or two with ten. Don't use them to rank engines.

**Use scale 1 or larger.** At scale 0.01, `lineitem` has 60,175 rows and fits in a single DuckDB row group, so there is nothing to skip. Other engines use other block sizes.

## How platforms compare

We checked these sources on 22 December 2026. This section reports what each vendor or project says about its own engine, not BenchBox measurements. **Not documented** means we found no statement in the official sources, not that the feature is missing.

<div class="whole-word-table" role="region" aria-label="Platform comparison" tabindex="0">

| Platform | `LIMIT` stops early | Top-K skips data | Block sampling |
|---|---|---|---|
| BigQuery | Clustered only | One narrow case | Yes (preview) |
| Snowflake | Yes | Yes | Yes |
| Redshift | Not documented | Yes, since patch 199 | None documented |
| Databricks | Partly | Not documented | None documented |
| Spark | Yes | Some data sources | Since 4.2, some data sources |
| DuckDB | Yes | Yes | Yes |
| PostgreSQL | Yes | With a matching index | Yes |
| ClickHouse | Yes | Yes | Needs a sampling key |
| SQLite | Yes | With matching index or rowid order | None |
| Polars | Yes | Yes, for Parquet | None documented |

</div>

### LIMIT without ORDER BY

- **BigQuery:** [stops early on clustered tables](https://docs.cloud.google.com/bigquery/docs/best-practices-costs#avoid-limit-non-clustered-table). On other tables, `LIMIT` doesn't change how much is read.
- **Snowflake:** [reads only enough partitions](https://docs.snowflake.com/en/release-notes/performance-improvements-2024) to cover the first *n* rows.
- **Redshift:** not documented.
- **Databricks:** [starts with a few partitions](https://docs.databricks.com/aws/en/release-notes/runtime/11.3lts#increasing-initial-partitions-to-scan-for-selective-queries). This comes from an older release note, for Runtime 11.3.
- **Spark:** [tries a few partitions first](https://github.com/apache/spark/blob/v4.3.0/sql/core/src/main/scala/org/apache/spark/sql/execution/SparkPlan.scala#L535), then more if it needs them.
- **DuckDB:** [stops early](https://github.com/duckdb/duckdb/pull/12433), using one thread for a plain table scan.
- **PostgreSQL:** [stops early](https://www.postgresql.org/docs/18/using-explain.html), except for steps that must finish first.
- **ClickHouse:** stops early, but [each thread may read a block](https://clickhouse.com/docs/reference/settings/session-settings/max-threads) first.
- **SQLite:** [stops when its counter reaches zero](https://www.sqlite.org/opcode.html#DecrJumpZero).
- **Polars:** [reads only the slice it needs](https://docs.pola.rs/user-guide/lazy/optimizations/) in lazy scans.

### ORDER BY with LIMIT

- **BigQuery:** documents one case, a very large partitioned table [sorted by the partitioning column with a search-type filter](https://docs.cloud.google.com/bigquery/docs/search#order_by_limit_optimization). Skipping blocks by clustering column is not documented.
- **Snowflake:** [top-K pruning](https://docs.snowflake.com/en/user-guide/querying-top-k-pruning-optimization) skips partitions when the first sort column holds whole numbers, dates, timestamps, strings or binary values.
- **Redshift:** [keeps only the top K rows and skips blocks](https://aws.amazon.com/about-aws/whats-new/2026/04/amazon-redshift-topk-optimization) for eligible queries, from [patch 199](https://docs.aws.amazon.com/redshift/latest/mgmt/cluster-versions.html#cluster-version-199). AWS doesn't list which queries are eligible.
- **Databricks:** Photon has a [TopK operator](https://docs.databricks.com/aws/en/compute/photon#supported-operators-expressions-and-data-types). Skipping data is not documented.
- **Spark:** [`TakeOrderedAndProject`](https://github.com/apache/spark/blob/v4.3.0/sql/core/src/main/scala/org/apache/spark/sql/execution/limit.scala#L307) keeps the top K rows. Data sources [can take over the top-K step](https://github.com/apache/spark/blob/v4.3.0/sql/catalyst/src/main/java/org/apache/spark/sql/connector/read/SupportsPushDownTopN.java), as JDBC does. Skipping Parquet row groups is not documented.
- **DuckDB:** [`TOP_N`](https://duckdb.org/2024/11/14/optimizers) with a [filter pushed into the scan](https://github.com/duckdb/duckdb/pull/15099) since 1.2, and [row groups left out](https://github.com/duckdb/duckdb/pull/19655) since 1.5.
- **PostgreSQL:** keeps the [top N rows](https://www.postgresql.org/docs/release/8.3.0/). It reads less only with a [matching B-tree index](https://www.postgresql.org/docs/18/indexes-ordering.html).
- **ClickHouse:** [reads in sort-key order](https://clickhouse.com/docs/reference/statements/select/order-by#optimization-of-data-reading) when it can. Otherwise it [skips granules while the query runs](https://clickhouse.com/docs/reference/settings/session-settings/use-top-k-dynamic-filtering), on by default since 26.5.
- **SQLite:** [keeps only the rows it needs](https://github.com/sqlite/sqlite/blob/version-3.55.0/src/select.c#L877-L885), and doesn't sort when [rowid or index order matches](https://www.sqlite.org/queryplanner.html#_sorting_by_rowid).
- **Polars:** [keeps only the top K](https://github.com/pola-rs/polars/pull/23979) since 1.32.3 and [skips Parquet row groups](https://github.com/pola-rs/polars/pull/30006) since 2.1.

### Sampling

- **BigQuery:** [`TABLESAMPLE SYSTEM`](https://docs.cloud.google.com/bigquery/docs/table-sampling) (preview) reads only the chosen blocks. `WHERE RAND() < p` scans the whole table.
- **Snowflake:** [`SYSTEM` or `BLOCK`](https://docs.snowflake.com/en/sql-reference/constructs/sample) picks blocks and is "often faster" than `BERNOULLI` or `ROW`, which picks rows.
- **Redshift:** no documented `TABLESAMPLE`. AWS shows [`ORDER BY RANDOM() LIMIT n`](https://docs.aws.amazon.com/redshift/latest/dg/r_RANDOM.html) instead.
- **Databricks:** [`TABLESAMPLE (n PERCENT)`](https://docs.databricks.com/aws/en/sql/language-manual/sql-ref-syntax-qry-select-sampling) samples rows. `TABLESAMPLE (n ROWS)` is a `LIMIT`, not a random sample.
- **Spark:** [`TABLESAMPLE (n PERCENT)`](https://spark.apache.org/docs/latest/sql-ref-syntax-qry-select-sampling.html) samples rows. [Block sampling](https://spark.apache.org/releases/spark-release-4-2-0.html) needs Spark 4.2 and a data source that supports it.
- **DuckDB:** [`SYSTEM`](https://duckdb.org/docs/2.0/sql/query_syntax/samples) picks groups of about 2,048 rows and can skip the rest. `BERNOULLI` picks rows.
- **PostgreSQL:** [`SYSTEM`](https://www.postgresql.org/docs/18/sql-select.html#SQL-FROM) picks pages. `BERNOULLI` scans the whole table.
- **ClickHouse:** [`SAMPLE`](https://clickhouse.com/docs/reference/statements/select/sample) reads less, but the table needs a sampling key. The same query always picks the same rows.
- **SQLite:** no built-in sampling.
- **Polars:** [`DataFrame.sample`](https://docs.pola.rs/api/python/stable/reference/dataframe/api/polars.DataFrame.sample.html) works on rows that are already in memory.

### Which sampling queries BenchBox runs

BenchBox skips a query when the platform has no equivalent, rather than running something different. See the [platform list in the sampling guide](../benchmarks/sampling.md#platform-support). On Spark and Databricks, `TABLESAMPLE (n PERCENT)` runs as `sampling_bernoulli` because it samples rows.

## What you pay for

Reading fewer rows lowers your bill only if the platform charges for reading.

**Platforms that charge for data read:**

- **BigQuery, on-demand:** [bytes processed](https://cloud.google.com/bigquery/pricing), with a 10 MB minimum per table and per query. See `total_bytes_billed` in [`INFORMATION_SCHEMA.JOBS`](https://docs.cloud.google.com/bigquery/docs/information-schema-jobs#schema).
- **Redshift Spectrum:** [bytes scanned in S3](https://aws.amazon.com/redshift/pricing/), with a 10 MB minimum per query. See [`SYS_EXTERNAL_QUERY_DETAIL`](https://docs.aws.amazon.com/redshift/latest/dg/SYS_EXTERNAL_QUERY_DETAIL.html).

**Platforms that charge for compute time:**

- **BigQuery, capacity pricing:** slot time. See `total_slot_ms` in the same view.
- **Snowflake:** [time the warehouse runs](https://docs.snowflake.com/en/user-guide/cost-understanding-compute#virtual-warehouse-credit-usage), with a 60-second minimum. See partitions scanned in the [query profile](https://docs.snowflake.com/en/user-guide/ui-snowsight-activity#inefficient-pruning).
- **Redshift:** [time the cluster runs](https://aws.amazon.com/redshift/pricing/), or RPU time on Serverless with a 60-second minimum. See `input_rows` and `blocks_read` in [`SYS_QUERY_DETAIL`](https://docs.aws.amazon.com/redshift/latest/dg/SYS_QUERY_DETAIL.html).
- **Databricks:** [DBUs](https://www.databricks.com/product/pricing), including [time a warehouse sits idle](https://docs.databricks.com/aws/en/compute/sql-warehouse/create). See `read_rows` and `pruned_files` in [`system.query.history`](https://docs.databricks.com/aws/en/admin/system-tables/query-history).

**Engines you run yourself** cost only the machines they run on:

- **Spark:** use `EXPLAIN FORMATTED` and the [SQL tab](https://spark.apache.org/docs/latest/web-ui.html#sql-metrics).
- **DuckDB:** use `EXPLAIN (ANALYZE, FORMAT json)` and look for `total_rows_scanned`. The normal text output shows the rows a scan passed on, not the rows it read.
- **PostgreSQL:** use `EXPLAIN ANALYZE`.
- **ClickHouse:** see `read_rows` in `system.query_log`. ClickHouse Cloud [charges for compute](https://clickhouse.com/docs/products/cloud/reference/billing/billing-overview).
- **SQLite:** use `EXPLAIN QUERY PLAN`.
- **Polars:** use `explain()`.

### Does LIMIT cost a full scan on BigQuery?

Often, yes. Under on-demand pricing:

- **On a table that isn't clustered, `LIMIT` doesn't reduce the bytes you pay for.** `SELECT * FROM big_table LIMIT 10` is billed for every column of the whole table. On a partitioned table, [a filter on the partitioning column](https://docs.cloud.google.com/bigquery/docs/querying-partitioned-tables) limits the bill to the partitions that match.
- **On a clustered table, `LIMIT` can reduce the bytes**, because BigQuery stops once it has read enough blocks.
- **The columns you name matter.** BigQuery charges for the columns a query uses, so replacing `SELECT *` with the columns you need lowers the cost on any table.
- **Looking at a few rows can be free.** [Preview the table](https://docs.cloud.google.com/bigquery/docs/best-practices-costs#preview-data) instead of querying it.

We checked the first point on 23 December 2026. At scale 1, `lineitem` has 6,001,215 rows, and our copy wasn't clustered or partitioned:

<div class="whole-word-table" role="region" aria-label="BigQuery bytes billed" tabindex="0">

| Query ID | Rows summarized | Bytes billed | Ratio to full scan |
|---|---|---:|---:|
| `sampling_full_scan` | Every row | 114,294,784 | 1.00 |
| `sampling_limit` | Any 100 rows | 114,294,784 | 1.00 |
| `sampling_random_topn` | Random 100 | 114,294,784 | 1.00 |
| `sampling_topn` | First 100 in key order | 210,763,776 | 1.84 |

</div>

**`LIMIT 100` was billed the same as reading every row.** The ordered top 100 was billed more than the full scan because it also reads the two columns it sorts by. The other three queries read only the price and return flag.

To repeat this, use a BenchBox checkout that includes `sampling_topn` and a project with on-demand pricing. We used the US region with the result cache off. Each query had one warmup and three measured runs, and every run was billed the same. This generates and loads the data, then runs the four queries, for less than $0.02 at $6.25 per TiB:

```bash
benchbox run --platform bigquery --benchmark read_primitives \
  --scale 1 --seed 42 --iterations 3 --phases generate,load,power --non-interactive \
  --acknowledge-billable-platform \
  --queries sampling_full_scan,sampling_limit,sampling_random_topn,sampling_topn
```

Google's documentation isn't consistent here. The [cost guide](https://docs.cloud.google.com/bigquery/docs/best-practices-costs#avoid-limit-non-clustered-table) describes the clustered-table exception, but the [pricing page](https://cloud.google.com/bigquery/pricing) says you are charged for the columns you select even with a `LIMIT`. Set [maximum bytes billed](https://docs.cloud.google.com/bigquery/docs/best-practices-costs#restrict-bytes-billed) and check `total_bytes_billed` rather than assuming either way. The sampling guide has a [cost-capped example](../benchmarks/sampling.md#a-cost-capped-bigquery-run).

### On platforms that charge for time

On Snowflake, Redshift and Databricks SQL warehouses, reading less saves money only if it lets the warehouse or cluster finish sooner and stop. If it keeps running for other work, or a query finishes inside the minimum charge, the bill stays the same. Faster queries still help the people waiting for them.

## Read your own results

1. **Compare rows or bytes read with the full scan**, not the number of rows returned.
2. **Compare `sampling_topn` with `sampling_random_topn`.** The same operator with fewer rows read means the engine skipped data.
3. **Check that the result cache was off.** A cached query reads nothing.
4. **Test your own sort columns and table layout.** Skipping depends on both.
5. **Use a large enough table.** With only one or two blocks, there is nothing to skip.

The report shows rows or bytes read when the platform provides them. It leaves them out when they are unknown, so a missing number doesn't mean zero.

## See also

- [Comparing sampling methods](../benchmarks/sampling.md) - How accurate each sample is, and how to run the comparison
- [Read Primitives](../benchmarks/read-primitives.md) - All query categories
- [Optimizer tests](optimizer-tests.md) - Queries that test other optimizations
- [Investigating WHERE clause simplification](../benchmarks/where-simplification.md) - A similar comparison for filters
- [BigQuery](../platforms/bigquery.md) - Authentication and cost controls
