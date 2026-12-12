---
tags: [platforms, clickhouse, tuning]
---

# ClickHouse Settings and Tuning

BenchBox runs ClickHouse with the engine's own defaults for the version in
use. This page lists the settings BenchBox still sets, the settings it used to
force and how to apply them yourself, and the measurements behind each choice.
It covers `clickhouse-server`, `clickhouse-local` (chDB) and, where noted,
`clickhouse-cloud`.

## Policy

- BenchBox changes a ClickHouse default only when the benchmark SQL needs it
  to run correctly, or when a measurement shows a query cannot finish within
  the documented budget: 8 GiB of query memory and 1200 seconds for a full
  benchmark run at scale factor 1.
- A setting is never changed only to make a query faster. A query that is
  slower at defaults but still finishes is reported at its default speed.
- Every setting BenchBox applies is recorded in the result's applied-tuning
  ledger, so you can see exactly what ran.

Before 0.6.0, BenchBox forced join settings on four queries and set
`max_threads` to 8 (server) or 4 (local). Results for those queries are not
comparable between 0.5.x and 0.6.0.

## Settings BenchBox always sets

| Setting | Value | Why |
|---|---|---|
| `join_use_nulls` | `1` | Outer joins return `NULL` for missing rows, as the benchmark SQL expects |
| `joined_subquery_requires_alias` | `0` | Accepts benchmark SQL that joins subqueries without an alias |
| `use_query_cache`, `enable_reads_from_query_cache`, `enable_writes_to_query_cache` | `0` | Cached results never enter timings. This matters on servers whose profiles turn the query cache on. Skipped only when the run sets `disable_result_cache=false` |
| `use_uncompressed_cache` | `0` | Keeps runs from depending on cache state left by earlier queries |
| `allow_experimental_correlated_subqueries` | `1` | Lets correlated subqueries in TPC-H and TPC-DS run. It is already the default on 26.8, but not on older servers |
| `enable_optimize_predicate_expression` | `1` | Pushes predicates into subqueries. It is the default on 26.8, but not on every older server |

BenchBox also sets load settings, such as the insert block size and CSV
parsing options, and chooses table layouts. A tuning file cannot change the
settings in the table above, except `enable_optimize_predicate_expression`,
which affects only speed.

## Run budget

These are platform options for `clickhouse-server` and `clickhouse-local`:

| Option | Default | Notes |
|---|---|---|
| `max_memory_usage` | `8GB` | Per-query memory limit |
| `max_execution_time` | `300` | Per-query timeout in seconds |
| `max_threads` | not set | ClickHouse chooses the thread count from the host |

```bash
benchbox run --platform clickhouse-server --benchmark tpch \
  --platform-option max_threads=8
```

`clickhouse-cloud` sets `max_memory_usage` and `max_threads` to `0`, so the
managed service handles sizing.

## Settings you can apply

Tuning files take two ClickHouse maps under `platform_optimizations`. They
apply only to tuned runs, are recorded in the ledger as executed tuning, and
change the configuration hash, so tuned and default results are never mixed.

- `clickhouse_settings`: session settings for every query.
- `clickhouse_query_settings`: settings for single queries, keyed by
  benchmark and then query id.

```yaml
platform_optimizations:
  clickhouse_settings:
    max_threads: 8
  clickhouse_query_settings:
    datavault:
      "5":
        query_plan_optimize_join_order_limit: 0
```

The maps accept a known list of performance settings, such as
`join_algorithm`, `grace_hash_join_initial_buckets`,
`query_plan_optimize_join_order_limit`, `max_threads`, `max_bytes_in_join` and
the external group-by and sort thresholds. To apply a setting outside that
list, add `clickhouse_allow_unknown_settings: true`. Settings that change
query results or the accepted SQL, the cache controls and the run budget are
rejected even then. Platforms other than ClickHouse record both maps as
dropped.

BenchBox ships `examples/tunings/clickhouse/legacy_join_settings.yaml`, which
restores the join settings 0.5.x forced. Pass it by path:

```bash
benchbox run --platform clickhouse-server --benchmark datavault --scale 1 \
  --tuning examples/tunings/clickhouse/legacy_join_settings.yaml
```

## Known modifications

All measurements below are at scale factor 1 on a GitHub-hosted runner with
4 vCPUs and 16 GB of RAM, with `max_threads` left to the engine. The server
ran ClickHouse 26.8.46.6 in a container limited to 12 GB; the embedded engine
was chDB 4.5.0. Every query returned the expected rows at defaults, with no
out-of-memory errors.

| Benchmark and query | Setting | Engine | Measured at defaults | Measured with the setting | How to apply |
|---|---|---|---|---|---|
| Data Vault Q5 | `query_plan_optimize_join_order_limit = 0` | 26.8.46.6 | 50.8 s median, 2.01 GiB | 4.1 s, 2.36 GiB (single run) | `clickhouse_query_settings` |
| Data Vault Q5 | `query_plan_optimize_join_order_limit = 16` | 26.8.46.6 | 50.8 s median | 0.4 s, 0.26 GiB (single run) | `clickhouse_query_settings` |
| Data Vault Q5 and Q21 | `join_algorithm = 'grace_hash'`, `grace_hash_join_initial_buckets = 8` | 26.8.46.6 | Q5 50.8 s, Q21 0.8 s median | Not measured on 26.8 | `clickhouse_query_settings` |
| TPC-H Q21 | `join_algorithm = 'hash'` | 26.8.46.6 | 0.15 s median | 0.1 s (single run, with `max_threads = 8`) | `clickhouse_query_settings` |
| TPC-Havoc 5_v8 | `join_algorithm = 'grace_hash'`, `grace_hash_join_initial_buckets = 8` | chDB 4.5.0 | 1.6 s | Not measured on chDB 4.5.0 | `clickhouse_query_settings` |
| Every query | `max_threads` | 26.8.46.6 | ClickHouse chooses | Before 0.6.0, BenchBox set 8 (server) or 4 (local) | `--platform-option` or `clickhouse_settings` |

Data Vault Q5 joins 14 tables, more than the default join-reordering limit of
10 on 26.8. The slow plan at the default limit is reported upstream as
[ClickHouse issue 140281](https://github.com/ClickHouse/ClickHouse/issues/140281).

With every setting above left at its default, the full SF1 runs on 26.8.46.6
take 505.4 s for Data Vault, 28.5 s for TPC-H and 463.9 s for TPC-Havoc on
`clickhouse-server`. On `clickhouse-local` they take 32.9 s for TPC-H and
299.5 s for TPC-Havoc. All are within the 1200 s budget.

### Tuned session pack

`--tuning tuned` also applies a session pack to TPC-H and TPC-DS:
`max_bytes_in_join`, `max_bytes_before_external_group_by` and
`max_bytes_before_external_sort` at half of `max_memory_usage`, plus
`optimize_aggregation_in_order = 1` and `group_by_two_level_threshold = 100000`.
Default runs do not use it.

## Related pages

- [ClickHouse Server](clickhouse-server.md)
- [ClickHouse Local Mode](clickhouse-local-mode.md)
- [Performance & Tuning](../advanced/performance-tuning.md)
