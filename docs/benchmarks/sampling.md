---
tags: [intermediate, guide, read-primitives, performance]
---

# Comparing sampling methods

A sample can return fewer rows, read less data, cost less and still give a good estimate. These are four different outcomes. A query can achieve one without the others. `LIMIT 100` returns 100 rows, but they are the first rows the engine finds, not a random selection. A 10% block sample can read a tenth of the data, but every row in a block shares that block's layout.

The [Read Primitives](read-primitives.md) `sampling` category runs ten single-table queries on `lineitem`. Each query returns one summary row: the number of rows sampled, the average `l_extendedprice` and the count of each `l_returnflag` value. A full scan gives the true population values. This guide covers how to run the queries and judge the samples. For how engines execute them, why some read far less than others and what each platform charges for, see [How databases optimize LIMIT, top-K and sampling queries](../advanced/limit-topk-sampling.md). BenchBox saves the summary from every measured run, so you can compare methods later without running more queries.

## The methods

| Query ID | Selection | Planned size |
|---|---|---|
| `sampling_full_scan` | Every row | The full table |
| `sampling_limit` | `LIMIT 100` | 100 rows, in whatever order the engine reads them |
| `sampling_random_filter` | `WHERE RANDOM() < 0.01` | About 1% of rows; every row is read |
| `sampling_system` | `TABLESAMPLE SYSTEM (10)` | About 10% of blocks or pages |
| `sampling_bernoulli` | `TABLESAMPLE BERNOULLI (1)` | About 1% of rows, each chosen independently |
| `sampling_system_random` | `SYSTEM (10)`, then `RANDOM() < 0.1` | About 1% of rows from 10% of blocks |
| `sampling_random_topn` | `ORDER BY RANDOM() LIMIT 100` | 100 rows chosen at random from the whole table |
| `sampling_system_random_topn` | `SYSTEM (10)`, `RANDOM() < 0.1`, then random top 100 | At most 100 rows from about 1% of rows |
| `sampling_topn` | `ORDER BY l_orderkey, l_linenumber LIMIT 100` | The same 100 rows every time. Not a sample: it shows whether an engine can skip data that `sampling_random_topn` has to read |
| `sampling_key` | ClickHouse `SAMPLE 1/10` | About 10% of the sampling-key range |

DuckDB samples execution vectors (usually 2,048 rows), not storage blocks. PostgreSQL samples pages and BigQuery samples storage blocks. When the table contains few sampling units, a single unit can change the sample size substantially.

## Platform support

BenchBox checks each translation. If a target dialect would drop or change the sampling method, rate, order or limit, BenchBox skips that query instead of running a different one.

| Platform | Queries that run |
|---|---|
| DuckDB, PostgreSQL | All except `sampling_key` |
| BigQuery | All except `sampling_bernoulli` and `sampling_key` |
| Snowflake | `sampling_full_scan`, `sampling_limit`, `sampling_system`, `sampling_bernoulli`, `sampling_random_topn`, `sampling_topn` |
| SQLite, Redshift, Firebolt | `sampling_full_scan`, `sampling_limit`, `sampling_random_filter`, `sampling_random_topn`, `sampling_topn` |
| ClickHouse | SQLite's five, plus `sampling_key` when `lineitem` has a sampling key |
| Databricks, Spark SQL | SQLite's five, plus `sampling_bernoulli`, written as `TABLESAMPLE (1 PERCENT)` |
| Polars, pandas | SQLite's five, plus `sampling_bernoulli` |
| PySpark DataFrames | `sampling_full_scan`, `sampling_limit`, `sampling_topn` |

We ran these queries on DuckDB, SQLite, PostgreSQL, ClickHouse, Spark, Polars, pandas and BigQuery. For Snowflake, Redshift, Databricks and Firebolt, we checked the generated SQL but didn't run it on a live warehouse.

BenchBox does not add a ClickHouse sampling key to the tables it loads, so `sampling_key` runs only on a table you created with `SAMPLE BY`. The Polars and pandas implementations of `sampling_random_filter` and `sampling_bernoulli` use the same row filter, so compare them as one method on those platforms.

### Syntax differences

BenchBox handles these differences for you. They matter when you write your own sampling queries:

- **DuckDB** needs the word `PERCENT`. `TABLESAMPLE SYSTEM (10 PERCENT)` samples about 10% of the table, but `SYSTEM (10)` returns 10 rows.
- **BigQuery** supports `TABLESAMPLE SYSTEM` only. For a random row filter, use `WHERE RAND() < 0.01`. You can't sample a view.
- **Snowflake and SQLite** return a 64-bit integer from `RANDOM()`, not a number between 0 and 1. A filter such as `RANDOM() < 0.01` therefore keeps about half the rows. BenchBox skips the filter queries on Snowflake and scales the value on SQLite.
- **ClickHouse** uses `SAMPLE 1/10` instead of `TABLESAMPLE`. It works on `MergeTree` tables created with `SAMPLE BY`, and it selects the same rows every time.

`TABLESAMPLE` runs before `WHERE`. A later filter, sort or limit can shrink a block sample, but it can't bring back rows from blocks that weren't selected.

## Run the comparison

[Install BenchBox](../usage/installation.md) with the `duckdb` extra. Run eight of the queries three times on a small local dataset:

```bash
benchbox run --platform duckdb --benchmark read_primitives \
  --scale 0.01 --seed 42 --iterations 3 --non-interactive \
  --queries sampling_full_scan,sampling_limit,sampling_random_filter,sampling_system,sampling_bernoulli,sampling_system_random,sampling_random_topn,sampling_system_random_topn
```

The seed fixes the generated data, not the samples. Random draws can differ across runs or repeat by chance. A key-based sample can select the same keys every time.

Each query runs once to warm up, then three measured times. The saved result JSON lists every measured run under `execution.sampling`. Warmup runs are not included.

## Read the report

The sampling queries, saved draws and [example script](https://github.com/BenchBox-dev/benchbox/blob/c3155348250804e9978abda0e81d34cd2f28f136/examples/use_cases/sampling.py) need BenchBox **0.6.1 or later**. Run the script from a checkout of 0.6.1 or later. It reads one saved result and compares each method with the full scan from the same run:

```bash
uv run python examples/use_cases/sampling.py result.json
```

From Python, pass the second value returned by `load_result_file` to the analyzer. It contains the saved draws. This reads one result file without submitting another query.

```python
from benchbox.core.analysis.sampling import analyze_sampling
from benchbox.core.results.loader import load_result_file

_, bundle = load_result_file("result.json")
report = analyze_sampling(bundle)
sample = report.methods["sampling_system"]
print(sample.median_rows, sample.median_ms, sample.speedup, sample.notes)
```

On DuckDB 2.0.1, the run above gave these values:

| Query ID | Rows in each run | Median fraction | Median absolute price error | Flag distance |
|---|---|---:|---:|---:|
| `sampling_limit` | 100, 100, 100 | 0.0017 | 2.34% | 0.088 |
| `sampling_random_filter` | 632, 645, 616 | 0.0105 | 0.70% | 0.031 |
| `sampling_system` | 8,192, 6,144, 2,048 | 0.1021 | 1.05% | 0.010 |
| `sampling_bernoulli` | 569, 610, 641 | 0.0101 | 0.91% | 0.013 |
| `sampling_system_random` | 735, 199, 206 | 0.0034 | 1.38% | 0.047 |
| `sampling_random_topn` | 100, 100, 100 | 0.0017 | 2.41% | 0.085 |
| `sampling_system_random_topn` | 0, 100, 100 | 0.0017 | 1.86% | 0.086 |

**Median fraction** is the median of the sampled row counts divided by the full-scan count. A limit caps the output at 100 rows. It doesn't promise 100 rows or a particular fraction, even if a filter before the limit selects about 1%.

**Median absolute price error** measures relative error. For each nonempty draw, calculate `abs(sample mean - full mean) / full mean`. Take the median of those values. Errors of -5%, 0% and +5% give 5%, not 0%. If the full-scan mean is zero, the report omits the error.

**Flag distance** is the median total variation distance across nonempty draws. For each draw, take the absolute difference between the sample and population shares of each return flag, sum the differences and divide by two. Moving 0.1 of the population share from one flag to another gives `(0.1 + 0.1) / 2 = 0.1`. Zero means the shares match.

**Fraction variation** is the coefficient of variation of the fraction across runs. DuckDB's `sampling_system` gave 0.573: the table has about 30 vectors, so one run sampled one vector and another sampled four. Block sampling is coarse when the table has few blocks. PostgreSQL samples smaller 8 KB pages, and its three runs were closer together: 5,653, 5,758 and 6,868 rows, a variation of 0.110.

A sample can also be empty. With 30 vectors and a 10% chance for each, DuckDB selects none about 4% of the time. BigQuery behaves differently: a positive percentage of a non-empty table [always returns some rows](https://cloud.google.com/bigquery/docs/table-sampling).

The combined top-N query returned no rows in one run. The report shows `empty=1 nonempty=2` and computes price error and flag distance from the two non-empty runs only. An empty run gives no estimate, so the report leaves out timing and resource comparisons for that method.

> [!IMPORTANT]
> These values come from three runs on 60,175 rows. They show how to read the report. They do not show which method is more accurate in general.

A random sample of 100 rows is small. Prices in this table have a standard deviation of 21,844 around a mean of 35,766, so the average of 100 random rows has a standard error of about 6%. To halve that error, take four times as many rows.

### Layout changes LIMIT, not its size

`LIMIT 100` returned 100 rows each time. The saved counts tell us nothing about whether those were the same rows. Without `ORDER BY`, SQL doesn't promise which rows come first.

In a controlled DuckDB test with one thread, BenchBox stored equal numbers of ones and twos. At both 500 and 5,000 rows, the full-scan mean was 1.5. With alternating values, the first 100 also averaged 1.5. With the ones stored together first, the first 100 averaged 1.0. The count stayed the same while the estimate changed.

The same thing happens with realistic data. We made two copies of the 60,175-row `lineitem` table, one in order-number order and one sorted by ship date. Recent shipments mostly have return flag `N`, which makes up 50.5% of the table. A good sample should be about half `N`:

| Method | `N` rows, order-number order | `N` rows, ship-date order |
|---|---:|---:|
| `LIMIT 100` | 59% | 0% |
| `SYSTEM (10 PERCENT)`, 20 draws | 48% to 56% | 0% to 100% |
| `BERNOULLI (1 PERCENT)`, 20 draws | 46% to 55% | 45% to 54% |

To repeat this test, run the following in a DuckDB database that contains `lineitem` at scale factor 0.01. We used seeds 1 to 20. Change the seed, sampling clause or table name for the other values, and skip a draw if `sampled_rows` is 0. One `SYSTEM` draw from each copy was empty.

```sql
SET threads = 1;
CREATE TABLE by_orderkey AS
  SELECT * FROM lineitem ORDER BY l_orderkey, l_linenumber;
CREATE TABLE by_shipdate AS
  SELECT * FROM lineitem ORDER BY l_shipdate, l_orderkey, l_linenumber;

SELECT
  COUNT(*) AS sampled_rows,
  ROUND(100.0 * COUNT(*) FILTER (WHERE l_returnflag = 'N') / COUNT(*), 1) AS n_percent
FROM by_shipdate TABLESAMPLE SYSTEM (10 PERCENT) REPEATABLE (1);
```

Block sampling has the same weakness. Google warns that block samples from partitioned or clustered BigQuery tables are more biased than samples from other tables ([table sampling](https://cloud.google.com/bigquery/docs/table-sampling)).

## Timing and cost evidence

`median_ms` describes client elapsed time for accepted draws marked uncached. It can appear even when a comparison is unavailable. At this scale, small changes in client overhead can dominate the measurement. Don't use these runs to rank engines.

A speedup divides the full-scan median time by the method's median time. Both must be positive. The comparison requires a stable full scan and at least three matching measured iterations. All compared draws must succeed, return rows and be uncached.

The report checks for missing runs. If a method's saved draws don't match the planned number of runs or the result's query records, the report notes `incomplete_measurement_evidence` and leaves out that method's speedup and resource ratios. If full-scan runs are missing, it notes `baseline_incomplete` and leaves them out for every method. The other figures still appear, based on the runs that remain.

For BigQuery, check the cache status of each job. Snowflake can also supply evidence through a verified `USE_CACHED_RESULT=FALSE` session setting. Unknown cache status prevents a comparison.

Each resource ratio divides the method's median by the full-scan median, the opposite direction from speedup. The report needs that field for every compared draw and a positive full-scan median. A bytes-billed ratio of 0.4 means the method billed 40% as many bytes. It doesn't mean the query took 40% as long.

The report also shows the median rows or bytes each method read, when the platform provides them. Redshift, Databricks, ClickHouse and Spark supply these for every run. For DuckDB and PostgreSQL, add `--capture-plans --analyze-plans` to the run, and the report shows rows read and the limit or top-N operator from the saved plan. PostgreSQL doesn't report rows read for `TABLESAMPLE` scans, and before version 18 it rounds the counts for parallel scans. The report shows `n/a` for both. A missing figure means unknown, not zero.

## A cost-capped BigQuery run

Under BigQuery's on-demand pricing, `LIMIT` alone generally doesn't reduce bytes billed on an unclustered table ([our measurement and the exceptions](../advanced/limit-topk-sampling.md#does-limit-cost-a-full-scan-on-bigquery)). A random row filter alone doesn't let the engine skip blocks. `TABLESAMPLE` can skip blocks, but BigQuery doesn't cache those query results. Repeated draws can incur charges each time. Google labels [table sampling](https://cloud.google.com/bigquery/docs/table-sampling) a Preview feature with limited support.

A positive block sample of a single-block table reads the whole block. A subsequent filter can still return few rows. BigQuery typically splits a table into blocks only above about 1 GB. At scale factor 1, `lineitem` is about that size and may be a single block, so the example below uses scale factor 10. Check the reported bytes rather than assuming a scale factor guarantees savings. [On-demand pricing](https://cloud.google.com/bigquery/pricing#on_demand_pricing) includes a 10 MB minimum per referenced table and per query.

Set the per-query limit from Python. `maximum_bytes_billed` is not a `--platform-option` key. The result cache is off by default.

```python
from benchbox import ReadPrimitives
from benchbox.platforms.bigquery import BigQueryAdapter

queries = [
    "sampling_full_scan", "sampling_limit", "sampling_random_filter", "sampling_system",
    "sampling_system_random", "sampling_random_topn", "sampling_system_random_topn",
]
adapter = BigQueryAdapter(
    project_id="your-project-id", query_cache=False, maximum_bytes_billed=2_000_000_000
)
results = ReadPrimitives(scale_factor=10.0).run_with_platform(adapter, query_subset=queries, iterations=3)
```

At scale factor 10, a full scan of the two columns these queries read is about 1.1 GB, which fits under the 2 GB limit. Budget for seven queries with one warmup and three measured draws each. At 2 GB per job, those 28 planned jobs have a combined ceiling of 56 GB. This isn't a cap on the entire run. Allow separately for retries, setup, loading and validation. If the full scan exceeds its limit, the report has no baseline.

BenchBox `--dry-run` previews the workload. For a byte estimate, use a [BigQuery dry run](https://cloud.google.com/bigquery/docs/running-queries#dry-run-query) on the generated SQL before submitting paid jobs. Check actual bytes billed before increasing the scale.

## See also

- [How databases optimize LIMIT, top-K and sampling queries](../advanced/limit-topk-sampling.md) - What each engine does, and what you pay for
- [Read Primitives](read-primitives.md) - All query categories
- [Investigating WHERE clause simplification](where-simplification.md) - Another worked Read Primitives comparison
- [BigQuery](../platforms/bigquery.md) - Authentication, cost controls and dry runs
