# Research Notes: LIMIT Is Not Sampling (BenchBox in Action #11)

**Date:** 2026-12-21
**Series:** `benchbox-in-action` (post #11)
**Target release gate:** `requires_release: 0.7.0` (sampling queries and analysis API merged to `develop` after v0.6.0, and 0.6.1 will not be cut from `develop`)

## 1. Implementation provenance

- **Core PR:** `BenchBox-dev/BenchBox#5152` (`c4f185a9fd32237029ffdb6386dd9349d588acf9`, merged 2026-12-20, after `v0.6.0` tagged 2026-12-18).
  - Adds the `sampling` category (9 queries on TPC-H `lineitem`) to Read Primitives (`benchbox/core/read_primitives/sampling_sql.py`, `sampling.py`, `sampling_frames.py`).
  - Records every measured draw (excluding warmup runs) under `execution.sampling` in the saved result bundle (`result_schema_version: 2.14`+ / bundle schema 6).
  - Adds offline analysis API `analyze_sampling` in `benchbox/core/analysis/sampling.py` and runnable CLI script `examples/use_cases/sampling.py`.
  - Adds `tests/unit/core/read_primitives/test_sampling_sql.py`, `test_sampling_capture.py`, `test_sampling_frames.py`, `tests/unit/core/analysis/test_sampling.py`, and `tests/integration/validation/test_sampling_live.py`.
- **Site PR:** `BenchBox-dev/benchbox-site#444` (`60f8f4fb`, merged 2026-12-20 to `next`).
  - Adds `docs/benchmarks/sampling.md` ("Comparing sampling methods") and updates `docs/benchmarks/read-primitives.md`, `docs/benchmarks/index.md`, `docs/nav.yml`, and `docs/reference/python-api/benchmarks/read-primitives.md`.

## 2. The nine Read Primitives sampling queries

Every query wraps an inner `SELECT l_extendedprice, l_returnflag FROM lineitem ...` in a single-row summary:

```sql
SELECT
  COUNT(*) AS sampled_rows,
  AVG(l_extendedprice) AS avg_price,
  COUNT(CASE WHEN l_returnflag = 'A' THEN 1 END) AS flag_a,
  COUNT(CASE WHEN l_returnflag = 'N' THEN 1 END) AS flag_n,
  COUNT(CASE WHEN l_returnflag = 'R' THEN 1 END) AS flag_r
FROM (SELECT l_extendedprice, l_returnflag FROM lineitem ...) AS sampled
```

| Query ID | Inner clause | Nominal fraction | Fixed/capped |
| --- | --- | --- | --- |
| `sampling_full_scan` | (none) | Baseline (1.0) | No |
| `sampling_limit` | `LIMIT 100` | None (fixed size) | Fixed 100 |
| `sampling_random_filter` | `WHERE RANDOM() < 0.01` | 0.01 | No |
| `sampling_system` | `TABLESAMPLE SYSTEM (10)` | 0.10 | No |
| `sampling_bernoulli` | `TABLESAMPLE BERNOULLI (1)` | 0.01 | No |
| `sampling_system_random` | `TABLESAMPLE SYSTEM (10) WHERE RANDOM() < 0.1` | 0.01 | No |
| `sampling_random_topn` | `ORDER BY RANDOM() LIMIT 100` | None (fixed size) | Fixed 100 |
| `sampling_system_random_topn` | `TABLESAMPLE SYSTEM (10) WHERE RANDOM() < 0.1 ORDER BY RANDOM() LIMIT 100` | None (capped) | At most 100 |
| `sampling_key` | `SAMPLE 1/10` (ClickHouse only) | 0.10 | No |

### Translation safety (`sampling_sql.py`)

`translate_sampling_query()` translates SQL through BenchBox's SQLGlot fork with `strict="raise_unsupported"` and compares the parsed AST signature (selected columns, `TABLESAMPLE` method/percent/size, `< threshold` on `RAND`, `ORDER BY RAND`, `LIMIT`) against the canonical query. If a dialect would silently drop or change the sampling method, rate, ordering, or limit, BenchBox raises `QuerySkippedError` instead of executing a different sample.

Specific dialect rules verified in `sampling_sql.py` and `test_sampling_sql.py`:
- **DuckDB:** Adds `PERCENT` keyword (`TABLESAMPLE SYSTEM (10 PERCENT)`, `TABLESAMPLE BERNOULLI (1 PERCENT)`), because bare `TABLESAMPLE SYSTEM (10)` in DuckDB means 10 rows rather than 10%. Supports all 8 non-keyed queries.
- **PostgreSQL:** Preserves `TABLESAMPLE SYSTEM (10)` and `TABLESAMPLE BERNOULLI (1)` (PostgreSQL interprets the argument as a percentage). Supports all 8 non-keyed queries.
- **BigQuery:** Translates `TABLESAMPLE SYSTEM (10 PERCENT)` and `RAND()`. Skips `sampling_bernoulli` (BigQuery does not support row-level `BERNOULLI` in `TABLESAMPLE`) and `sampling_key`. Supports 7 queries. Validated offline via AST translation tests only.
- **Snowflake:** Supports `sampling_full_scan`, `sampling_limit`, `sampling_system`, `sampling_bernoulli`, and `sampling_random_topn` (5 queries). Skips `sampling_random_filter`, `sampling_system_random`, and `sampling_system_random_topn` because Snowflake's `RANDOM()` returns a signed 64-bit integer rather than a `[0, 1)` float, so `WHERE RANDOM() < 0.01` would fail semantically. Skips `sampling_key`. Validated offline via AST translation tests only.
- **SQLite:** No `TABLESAMPLE` support. Supports 4 queries (`full_scan`, `limit`, `random_filter`, `random_topn`). Translates `RANDOM()` to `(CAST(RANDOM() & 9007199254740991 AS REAL) / 9007199254740992)` because SQLite's `RANDOM()` returns a signed 64-bit integer.
- **ClickHouse:** No `TABLESAMPLE` support. Supports SQLite's 4 queries (rewriting `RANDOM()` to `randCanonical()`), plus `sampling_key` (`SAMPLE 1 / 10`) only when `lineitem` was created with a `SAMPLE BY` clause (BenchBox does not add `SAMPLE BY` to default loaded tables, so ClickHouse skips `sampling_key` on default loads).
- **Polars & pandas (DataFrame mode, `sampling_frames.py`):** Support 5 queries (`full_scan`, `limit`, `random_filter`, `bernoulli`, `random_topn`). Both `sampling_random_filter` and `sampling_bernoulli` map to the same independent per-row uniform `[0, 1)` draw using `numpy.random.default_rng().random(...) < 0.01` (so treat them as one method on DataFrames). Top-N uses `bottom_k(100, by="_draw")` in Polars and `nsmallest(100, "_draw")` in pandas.

## 3. Measured local runs (6 platforms, 2026-12-20)

All six local bundles were generated by `tests/integration/validation/test_sampling_live.py` on **2026-12-20** on the same host:
- **Host:** Apple M4, 10 CPUs, 16.0 GB RAM, Darwin 27.0.0, Python 3.12.15
- **Dataset:** TPC-H `lineitem`, SF 0.01, `--seed 42` -> **60,175 rows**
- **True population values (`sampling_full_scan`):**
  - `sampled_rows`: `60,175`
  - `avg_price`: `35,765.51` (`35765.51326...`, sample stddev `21,844.23`)
  - `flag_a`: `14,876` (`24.72%`), `flag_n`: `30,397` (`50.51%`), `flag_r`: `14,902` (`24.76%`)
- **Protocol:** 1 warmup iteration + 3 measured iterations per query; random draws are unseeded (`--seed 42` fixes only the generated data).
- **Bundle paths (local host):**
  - DuckDB 2.0.1: `sampling-revision-20-live/test_sampling_bundle_duckdb_0/read_primitives_sf001_duckdb_sql_20261220_132432_5a96bfd2.json`
  - PostgreSQL 16.2: `sampling-revision-20-pg/test_sampling_bundle_postgresq0/read_primitives_sf001_postgresql_sql_20261220_132523_e46d54dc.json`
  - SQLite 3.53.1: `sampling-revision-20-live/test_sampling_bundle_sqlite_0/read_primitives_sf001_sqlite_sql_20261220_132433_f6435bba.json`
  - ClickHouse Local 26.11.1.1: `sampling-revision-20-live/test_sampling_bundle_clickhous0/read_primitives_sf001_clickhouse:local_sql_20261220_132434_2adad2ab.json`
  - Polars 2.1.0: `sampling-revision-20-live/test_sampling_bundle_polars_df0/read_primitives_sf001_polars_df_20261220_132434_43c3ccf1.json`
  - Pandas 3.0.5: `sampling-revision-20-live/test_sampling_bundle_pandas_df0/read_primitives_sf001_pandas_df_20261220_132435_41665820.json`

### DuckDB 2.0.1 (matches `docs/benchmarks/sampling.md` verbatim)

| Query ID | Rows (3 draws) | Median fraction | Fraction CV | Median abs price error | Flag distance | Median ms | Speedup | Notes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `sampling_full_scan` | 60,175, 60,175, 60,175 | n/a | n/a | n/a | n/a | 0.700 | n/a | baseline |
| `sampling_limit` | 100, 100, 100 | 0.0017 | 0.000 | 2.34% | 0.088 | 0.577 | 1.21x | identical rows each draw (`avg_price=36,601.55`, flags 25/59/16) |
| `sampling_random_filter` | 632, 645, 616 | 0.0105 | 0.023 | 0.70% | 0.031 | 0.691 | 1.01x | full scan + RNG |
| `sampling_system` | 8,192, 6,144, 2,048 | 0.1021 | 0.573 | 1.05% | 0.010 | 0.428 | 1.63x | 4, 3, and 1 DuckDB 2,048-row vectors (~30 vectors in table) |
| `sampling_bernoulli` | 569, 610, 641 | 0.0101 | 0.060 | 0.91% | 0.013 | 0.682 | 1.03x | row-level independent 1% |
| `sampling_system_random` | 735, 199, 206 | 0.0034 | 0.809 | 1.38% | 0.047 | 0.448 | 1.56x | inherits vector-count swings |
| `sampling_random_topn` | 100, 100, 100 | 0.0017 | 0.000 | 2.41% | 0.085 | 0.845 | 0.83x | full scan + sort/top-N |
| `sampling_system_random_topn` | 0, 100, 100 | 0.0017 | 0.866 | 1.86% | 0.086 | 0.490 | n/a | `empty=1 nonempty=2`; speedup withheld due to empty draw |

### PostgreSQL 16.2 (8 KB page granularity vs DuckDB 2,048-row vectors)

| Query ID | Rows (3 draws) | Median fraction | Fraction CV | Median abs price error | Flag distance | Median ms | Speedup |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `sampling_full_scan` | 60,175, 60,175, 60,175 | n/a | n/a | n/a | n/a | 5.042 | n/a |
| `sampling_limit` | 100, 100, 100 | 0.0017 | 0.000 | 2.34% | 0.088 | 0.067 | 75.62x |
| `sampling_random_filter` | 602, 618, 602 | 0.0100 | 0.015 | 2.47% | 0.020 | 1.263 | 3.99x |
| `sampling_system` | 5,653, 5,758, 6,868 | 0.0957 | 0.110 | 0.65% | 0.017 | 0.640 | 7.88x |
| `sampling_bernoulli` | 624, 626, 605 | 0.0104 | 0.019 | 1.20% | 0.017 | 0.347 | 14.54x |
| `sampling_system_random` | 507, 495, 565 | 0.0084 | 0.072 | 3.09% | 0.043 | 0.286 | 17.64x |
| `sampling_random_topn` | 100, 100, 100 | 0.0017 | 0.000 | 2.89% | 0.035 | 4.594 | 1.10x |
| `sampling_system_random_topn` | 100, 100, 100 | 0.0017 | 0.000 | 1.94% | 0.047 | 0.354 | 14.23x |

Note the structural contrast: on the same 60,175-row table, PostgreSQL's `sampling_system` had `fraction_cv = 0.110` (5,653 / 5,758 / 6,868 rows) with zero empty draws in `sampling_system_random_topn`, whereas DuckDB's 2,048-row vector granularity produced `fraction_cv = 0.573` (8,192 / 6,144 / 2,048 rows) and an empty draw (`0, 100, 100`).

### SQLite 3.53.1, ClickHouse Local 26.11.1.1, Polars 2.1.0, Pandas 3.0.5

- **`sampling_limit` across all six local platforms:** returned the exact same first 100 rows on every draw on every engine (`avg_price = 36,601.55`, `flag_a = 25`, `flag_n = 59`, `flag_r = 16`, `median_abs_price_err = 2.34%`, `flag_dist = 0.088`, `fraction_cv = 0.000`).
- **SQLite 3.53.1:** `sampling_limit` took `0.021 ms` vs `4.472 ms` full scan (`215.50x` speedup: stopping after 100 rows, not sampling). `sampling_random_filter`: 580/597/616 rows (`4.40%` err, `0.018` flag dist, `1.813 ms`). `sampling_random_topn`: 100/100/100 rows (`5.60%` err, `0.028` flag dist, `2.274 ms`).
- **ClickHouse Local 26.11.1.1:** `sampling_full_scan` `1.885 ms`, `sampling_limit` `1.058 ms` (`1.78x`), `sampling_random_filter` 622/586/624 rows (`1.65%` err, `0.024` flag dist, `1.821 ms`), `sampling_random_topn` 100/100/100 rows (`8.37%` err, `0.062` flag dist, `2.125 ms`, `0.89x`).
- **Polars 2.1.0:** `sampling_full_scan` `0.636 ms`; `sampling_limit` `0.404 ms` (`1.58x`); `sampling_random_filter` 622/570/609 rows (`3.38%` err, `0.031` flag dist, `0.882 ms`, `0.72x`); `sampling_bernoulli` 603/637/596 rows (`1.82%` err, `0.013` flag dist, `1.008 ms`, `0.63x`); `sampling_random_topn` `1.347 ms` (`0.47x`). Generating random floats over 60,175 rows in Python/NumPy (`map_batches`) costs more than Polars's native full-scan aggregation at SF 0.01.
- **Pandas 3.0.5:** `sampling_full_scan` `1.220 ms`; `sampling_limit` `0.461 ms` (`2.65x`); `sampling_random_filter` 554/598/587 rows (`2.07%` err, `0.010` flag dist, `0.712 ms`, `1.71x`); `sampling_bernoulli` 583/627/584 rows (`1.13%` err, `0.046` flag dist, `0.805 ms`, `1.52x`); `sampling_random_topn` `1.645 ms` (`0.74x`).

**Caveat on local timings:** At SF 0.01 (60,175 rows), most local queries run in under 5 ms (under 1 ms on DuckDB and Polars). Local speedups at this scale reflect fixed startup/short-circuit behavior rather than production scan savings and should not be cited as cross-platform speed rankings.

## 4. Layout sensitivity experiments (DuckDB 2.0.1, `SET threads = 1`)

### Experiment A: Controlled synthetic table (`test_sampling_live.py`, verified 2026-12-21)

Table of `size` rows (`500` and `5,000`), `l_extendedprice = 1 + (i % 2)` (half `1`, half `2`, true mean `1.5`), `l_returnflag = 'A'` for even `i` and `'R'` for odd `i` (50/50 split):
- **Interleaved (`ORDER BY i`):** `LIMIT 100` -> 100 rows, mean `1.5`, 50 A / 50 R (`0.00%` price error, `0.000` flag distance).
- **Clumped (`ORDER BY i % 2, i`):** `LIMIT 100` -> 100 rows, mean `1.0`, 100 A / 0 R (`33.33%` price error, `0.500` flag distance). Same population and row count. Each layout was queried once, so this says nothing about variation between draws.

### Experiment B: TPC-H `lineitem` SF 0.01 sorted by `l_shipdate` (remeasured 2026-12-22)

Using the exact SF 0.01 `lineitem` table (`seed=42`, 60,175 rows, true `avg_price = 35,765.51`, flags `24.72% A / 50.51% N / 24.76% R`). The SQL is below. Both copies have a full sort order (`l_orderkey, l_linenumber` and `l_shipdate, l_orderkey, l_linenumber`), seeds are 1 to 20, and one `SYSTEM` draw per layout is empty, so its medians cover 19 draws:
- **As loaded (ordered by `l_orderkey`):**
  - `LIMIT 100` (26 distinct orders): `2.34%` price error, `0.088` flag distance (25 A, 59 N, 16 R).
  - `TABLESAMPLE SYSTEM (10 PERCENT)` (20 seeded draws, seeds 1-20): row counts `0` to `20,480` (median `6,144`), median abs price error `0.91%`, median flag distance `0.009` (max `0.050`).
  - `TABLESAMPLE BERNOULLI (1 PERCENT)` (20 seeded draws): row counts `552` to `652` (median `589`), median abs price error `1.81%`, median flag distance `0.023` (max `0.047`).
- **Same rows re-sorted by `l_shipdate`** (where `l_returnflag` strongly correlates with ship date, as older orders are returned/accepted and recent orders are `'N'`):
  - `LIMIT 100`: `1.96%` price error, **`0.505` flag distance** (`64 A, 0 N, 36 R`: completely missing every `'N'` row, which is 50.5% of the table!).
  - `TABLESAMPLE SYSTEM (10 PERCENT)` (20 seeded draws): median flag distance jumps about 22x from `0.009` to **`0.199`** (max `0.505`), because entire 2,048-row vectors sit inside single date regimes.
  - `TABLESAMPLE BERNOULLI (1 PERCENT)` (20 seeded draws): median flag distance `0.020` (max `0.054`): unaffected by physical sort order.
  - `TABLESAMPLE BERNOULLI (10 PERCENT)` (20 seeded draws): median flag distance `0.005` (max `0.014`) as loaded vs `0.007` (max `0.016`) sorted by `l_shipdate`.

- **Share of `N` rows (whole table 50.5%), used in the post, its hero chart and the guide:**
  - `LIMIT 100`: 59% as loaded, 0% sorted.
  - `SYSTEM (10 PERCENT)`, 19 non-empty draws: 48.0% to 55.5% as loaded; 0% to 100% sorted, with five draws at 0% and three at 100%.
  - `BERNOULLI (1 PERCENT)`, 20 draws: 45.8% to 55.1% as loaded; 45.1% to 54.3% sorted.

SQL for one flag-distance value (change the seed, sampling clause or table name for the others):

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

## 5. Offline analysis metrics and guardrails (`benchbox.core.analysis.sampling`)

- **Actual fraction:** `median(sampled_rows / baseline_rows)`.
- **Fraction CV:** sample standard deviation divided by mean across draws (requires at least `MIN_SAMPLE_SIZE` draws).
- **Median absolute relative price error:** `median(|avg_price_i - baseline_price| / baseline_price)` over non-empty draws. Absolute value ensures `-5%`, `0%`, and `+5%` report `5%`, not `0%`.
- **Flag distance (total variation distance):** `median(0.5 * sum(|p_sample(f) - p_pop(f)|))` over non-empty draws, where `f in {A, N, R}`. `0.0` = identical distribution, `1.0` = disjoint distributions.
- **Empty draws:** Tracked explicitly (`empty_draws`). Quality metrics use non-empty draws only; any empty draw withholds speedup and resource ratios (`empty_samples`, `timing_and_scan_comparison_unavailable`).
- **Timing & resource ratio gates:** Reported only when all compared runs succeeded, returned rows, ran in matching iterations as the full scan, and were confirmed uncached. For BigQuery and Snowflake, missing cache evidence triggers `cache_state_unknown` and withholds speedups (Snowflake accepts a validated `USE_CACHED_RESULT=FALSE` receipt; BigQuery reports per-job cache status). Resource ratios (`bytes_processed`, `bytes_scanned`, `bytes_billed`, `slot_ms`, `rows_scanned`) appear only when reported for every compared run.

## 6. Official vendor documentation verified (2026-12-21)

- **BigQuery Table Sampling** (`https://cloud.google.com/bigquery/docs/table-sampling`):
  - Table sampling is a Preview feature with limited support (checked 2026-12-22).
  - A positive percentage of a non-empty table always returns some rows, unlike DuckDB `SYSTEM`, which can select no vectors.
  - `TABLESAMPLE SYSTEM` randomly selects a percentage of physical data blocks and reads all rows in selected blocks.
  - BigQuery typically splits tables or partitions into blocks once larger than ~1 GB; smaller tables may be a single block, causing `TABLESAMPLE` to read the whole table.
  - `TABLESAMPLE` results are never cached, so every execution incurs storage read billing under on-demand pricing.
  - Block samples from partitioned or clustered tables can be more biased than samples from non-partitioned, non-clustered tables.
  - Cannot sample views directly, and a sampled table can appear only once per statement.
- **BigQuery Cost Best Practices & Pricing** (`https://cloud.google.com/bigquery/docs/best-practices-costs`, `https://cloud.google.com/bigquery/pricing#on_demand_pricing`):
  - Applying `LIMIT` to non-clustered tables does not reduce bytes scanned or compute cost under on-demand pricing; BigQuery still bills for reading all referenced columns across the table.
  - Minimum 10 MB billed per table referenced in on-demand queries.
- **Snowflake SAMPLE / TABLESAMPLE** (`https://docs.snowflake.com/en/sql-reference/constructs/sample`):
  - `BERNOULLI` (`ROW`, default) evaluates each row independently (supports percentage or exact `<num> ROWS` up to 1,000,000).
  - `SYSTEM` (`BLOCK`) samples storage blocks (normally micro-partitions; finer granularity for very small tables); supports percentage only and `REPEATABLE`/`SEED`.
  - `LIMIT` returns rows in the fastest way possible rather than sampling.
- **DuckDB Sampling** (`https://duckdb.org/docs/stable/sql/query_syntax/sample`):
  - Supports `system` (vector-level, ~2,048 rows per vector), `bernoulli` (row-level), and `reservoir` (exact row count). Percentage syntax defaults to `system`; row-count syntax defaults to `reservoir`.
- **PostgreSQL SELECT / TABLESAMPLE** (`https://www.postgresql.org/docs/current/sql-select.html`):
  - Supports `BERNOULLI` (row-level full scan) and `SYSTEM` (block/page-level scan, subject to clustering effects), plus `REPEATABLE (seed)`. `TABLESAMPLE` runs before `WHERE`. `LIMIT` without `ORDER BY` returns whichever rows are fastest to produce.
- **ClickHouse SAMPLE** (`https://clickhouse.com/docs/reference/statements/select/sample`):
  - Deterministic key-range sampling on `MergeTree` tables declared with `SAMPLE BY` (expression must be in the primary key and return an unsigned integer, typically a hash of a high-cardinality key). Reduces disk reads and supports consistent cross-table joins on a shared sampling key plus `_sample_factor` scaling.
