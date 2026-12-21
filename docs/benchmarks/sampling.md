---
tags: [intermediate, guide, read-primitives, performance]
---

# Comparing sampling methods

A sample can return fewer rows, read less data, cost less and still give a good estimate. These are four different outcomes. A query can achieve one without the others. `LIMIT 100` returns 100 rows, but they are the first rows the engine finds, not a random selection. A 10% block sample can read a tenth of the data, but every row in a block shares that block's layout.

The [Read Primitives](read-primitives.md) `sampling` category runs nine single-table queries on `lineitem`. Each query returns one summary row: the number of rows sampled, the average `l_extendedprice` and the count of each `l_returnflag` value. A full scan gives the true population values. BenchBox saves the summary from every measured run, so you can compare methods later without running more queries.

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
| `sampling_key` | ClickHouse `SAMPLE 1/10` | About 10% of the sampling-key range |

The block size depends on the engine. DuckDB samples 2,048-row vectors, PostgreSQL samples pages and BigQuery samples storage blocks. With few blocks, the sample size changes a lot from one run to the next.

## Platform support

BenchBox checks each translation. If a target dialect would drop or change the sampling method, rate, order or limit, BenchBox skips that query instead of running a different one.

| Platform | Queries that run |
|---|---|
| DuckDB, PostgreSQL | All except `sampling_key` |
| BigQuery | All except `sampling_bernoulli` and `sampling_key` |
| Snowflake | `sampling_full_scan`, `sampling_limit`, `sampling_system`, `sampling_bernoulli`, `sampling_random_topn` |
| SQLite | `sampling_full_scan`, `sampling_limit`, `sampling_random_filter`, `sampling_random_topn` |
| ClickHouse | SQLite's four, plus `sampling_key` when `lineitem` has a sampling key |
| Polars, pandas | SQLite's four, plus `sampling_bernoulli` |

BenchBox does not add a ClickHouse sampling key to the tables it loads, so `sampling_key` runs only on a table you created with `SAMPLE BY`. The Polars and pandas implementations of `sampling_random_filter` and `sampling_bernoulli` use the same row filter, so compare them as one method on those platforms.

## Run the comparison

[Install BenchBox](../usage/installation.md) with the `duckdb` extra. Run the eight DuckDB queries three times on a small local dataset:

```bash
benchbox run --platform duckdb --benchmark read_primitives \
  --scale 0.01 --seed 42 --iterations 3 --non-interactive \
  --queries sampling_full_scan,sampling_limit,sampling_random_filter,sampling_system,sampling_bernoulli,sampling_system_random,sampling_random_topn,sampling_system_random_topn
```

The seed fixes the generated data, not the samples. `RANDOM()`, `TABLESAMPLE` and the DataFrame draws are not seeded, so each run selects different rows.

Each query runs once to warm up, then three measured times. The saved result JSON lists every measured run under `execution.sampling`. Warmup runs are not included.

## Read the report

The sampling queries, saved draws and [example script](https://github.com/BenchBox-dev/benchbox/blob/c4f185a9fd32237029ffdb6386dd9349d588acf9/examples/use_cases/sampling.py) were added **after 0.6.0**. Run the script from a checkout that includes it. It reads one saved result and compares each method with the full scan from the same run:

```bash
uv run python examples/use_cases/sampling.py result.json
```

Use it from your own code through `analyze_sampling` in `benchbox.core.analysis.sampling`. It needs the result for one run, which `benchbox.core.results.loader.load_result_file` reads from a saved file.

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

**Median fraction** is the median of the sampled rows divided by the full-scan rows. The report also shows the planned rate. Methods ending in `LIMIT 100` have no planned rate, because their output size is fixed by the limit.

**Median absolute price error** compares each sample's average price with the full-scan average and takes the median of the absolute differences. Errors of -5%, 0% and +5% give 5%, not 0%.

**Flag distance** is half the sum of the differences between the sample's and the population's share of each return flag. Zero means the shares match. One means they share nothing.

**Fraction variation** is the coefficient of variation of the fraction across runs. DuckDB's `sampling_system` gave 0.573: the table has about 30 vectors, so one run sampled one vector and another sampled four. Block sampling is coarse when the table has few blocks.

The combined top-N query returned no rows in one run. The report shows `empty=1 nonempty=2` and computes price error and flag distance from the two non-empty runs only. An empty run gives no estimate, so the report leaves out timing and resource comparisons for that method.

> [!IMPORTANT]
> These values come from three runs on 60,175 rows. They show how to read the report. They do not show which method is more accurate in general.

### Layout changes LIMIT, not its size

`LIMIT 100` returned the same 100 rows each time, so its fraction variation is zero. That consistency does not make it a good sample. Its price error depends on how the table is stored. The BenchBox tests store the same values in two orders. `LIMIT 100` returns 100 rows both times, but its average changes from the true 1.5 to 1.0 when similar values are stored together.

Block sampling has the same weakness. Google warns that block samples from partitioned or clustered BigQuery tables are more biased than samples from other tables ([table sampling](https://cloud.google.com/bigquery/docs/table-sampling)).

## Timing and cost evidence

The report shows median times and a speedup against the full scan only when every compared run succeeded, returned rows, was not served from a cache and ran in the same iterations as the full scan. For BigQuery and Snowflake it also needs evidence that the cache was off. For BigQuery that comes from each job. For Snowflake it comes from a confirmed `USE_CACHED_RESULT=FALSE` session setting. When the evidence is missing, the report says `cache_state_unknown` and shows no speedup.

Resource ratios, such as bytes billed against the full scan, appear only when the platform reported that field for every compared run.

Do not quote local speedups at this scale. These queries take under a millisecond on DuckDB. SQLite's `LIMIT 100` reported a 215× speedup because the query stops after 100 rows, not because it sampled the table. Speed and cost depend on the engine, the table layout and the data size.

## A cost-capped BigQuery run

BigQuery bills on-demand queries for the data in the blocks it reads. `TABLESAMPLE` results are never cached, so each run is billed again. `LIMIT` and `WHERE RAND()` read every block, so they do not reduce the bytes billed.

A small table is usually one block. A `TABLESAMPLE` query on it reads the whole table, and the report shows a fraction and byte ratios near 1.0. BigQuery also bills a minimum of 10 MB for each table a query reads ([on-demand pricing](https://cloud.google.com/bigquery/pricing#on_demand_pricing)). Use a table with many blocks before you compare bytes billed. Google says BigQuery typically splits a table into blocks only when it is larger than about 1 GB.

Set the per-query limit from Python. `maximum_bytes_billed` is not a `--platform-option` key. The result cache is off by default.

```python
from benchbox import ReadPrimitives
from benchbox.platforms.bigquery import BigQueryAdapter

queries = [
    "sampling_full_scan", "sampling_limit", "sampling_random_filter", "sampling_system",
    "sampling_system_random", "sampling_random_topn", "sampling_system_random_topn",
]
adapter = BigQueryAdapter(project_id="your-project-id", maximum_bytes_billed=2_000_000_000)
results = ReadPrimitives(scale_factor=1.0).run_with_platform(adapter, query_subset=queries, iterations=3)
```

`maximum_bytes_billed` limits each query job, not the run. Each of the seven queries runs four times: one warmup and three measured runs. The most this run can bill for these queries is therefore 7 × 4 × the limit, plus any loading, validation or setup queries. A full scan larger than the limit fails, and the report then has no baseline to compare with.

Estimate first with `--dry-run`, as described in [BigQuery](../platforms/bigquery.md). Check the bytes billed in the saved result before you increase the scale.

## See also

- [Read Primitives](read-primitives.md) - All query categories
- [Investigating WHERE clause simplification](where-simplification.md) - Another worked Read Primitives comparison
- [BigQuery](../platforms/bigquery.md) - Authentication, cost controls and dry runs
