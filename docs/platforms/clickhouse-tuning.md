---
tags: [platforms, clickhouse, tuning]
---

# ClickHouse Settings and Tuning

On untuned server and local runs, ClickHouse chooses the join algorithm,
join order and thread count. This page explains which settings BenchBox
still applies, how to tune a run and what the measurements show.
It covers `clickhouse-server`, `clickhouse-local` (chDB) and, where noted,
`clickhouse-cloud`.

## Policy

- BenchBox sets resource limits and cache controls. It overrides query
  settings only for SQL compatibility or correctness, or when measurements
  show that the query cannot finish within the documented budget.
- A setting is never changed only to make a query faster. A query that is
  slower at defaults but still finishes is reported at its default speed.
- In the result bundle, `platform.effective_session_config` reports changed
  settings on the primary connection after configuration and at run start.
  It does not describe every connection. An unreadable snapshot confirms
  nothing. The applied-tuning ledger also records query settings, local
  stream settings and native streamed insert options, but not every load
  or refresh.

In 0.5.x, BenchBox set `max_threads` to 8 (server) or 4 (local). This change
can affect **any query**, not just those with different join settings.
Check the thread count and join settings before comparing results across versions.

## Correctness, compatibility and caches

BenchBox stops setup if ClickHouse rejects either required join setting.
A tuning file cannot change these settings, and conflicting workload SQL
fails before submission.

| Setting | Value | Why |
|---|---|---|
| `join_use_nulls` | `1` | Outer joins return `NULL` for missing rows |
| `join_default_strictness` | `'ALL'` | Joins without explicit strictness keep all matches, even if the server profile specifies `ANY` |

BenchBox adds `joined_subquery_requires_alias = 0` to queries so they can
join subqueries without an alias. It also requests the following session
settings. A rejected optional setting does not stop the run. Check cache
validation warnings and the session snapshots before comparing timings.

| Setting | Value | Why |
|---|---|---|
| `use_query_cache`, `enable_reads_from_query_cache`, `enable_writes_to_query_cache` | `0` | Avoid reading or writing cached results. BenchBox skips these requests if `disable_result_cache=false` |
| `use_uncompressed_cache` | `0` | Avoid reusing uncompressed blocks from earlier queries |
| `allow_experimental_correlated_subqueries` | `1` | Allow correlated subqueries in TPC-H and TPC-DS on older servers |

BenchBox also sets load options, such as the insert block size and CSV
parsing options, and chooses table layouts. The tuning maps cannot change
the settings in the table. To request predicate optimization explicitly,
set `enable_optimize_predicate_expression: 1` in `clickhouse_settings`.

## Run budget

These platform options apply to the primary session on `clickhouse-server`
and `clickhouse-local`:

| Option | Default | Notes |
|---|---|---|
| `max_memory_usage` | `8GB` | Per-query memory limit |
| `max_execution_time` | `300` | Per-query timeout in seconds |
| `max_threads` | not set | ClickHouse chooses the thread count from the host |

```bash
benchbox run --platform clickhouse-server --benchmark tpch \
  --platform-option max_threads=8
```

Each local throughput stream opens a separate session. Its memory budget
defaults to 3 GiB or the primary session's limit, whichever is lower.
A primary limit of zero means unlimited and leaves the 3 GiB default in place.
An explicit `stream_max_memory_usage` takes precedence. The stream
sets `max_bytes_before_external_group_by` and `max_bytes_before_external_sort`
to half its budget unless you set those thresholds in `clickhouse_settings`.

On `clickhouse-cloud`, `max_memory_usage` and `max_threads` default to `0`
so the managed service handles sizing. The query timeout defaults to 600 seconds.

## Settings you can apply

Tuning files take two ClickHouse maps under `platform_optimizations`. They
apply only to tuned runs. A rejected user setting fails setup or the
affected query. Only successfully applied settings contribute to the ledger
hash. Per-query settings count only after the query and its applicable
result checks succeed.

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

Both maps accept only the following performance settings. Use the exact
spelling and case. Set memory and execution time limits with platform
options, not these maps. Other platforms record the maps as dropped.

| Purpose | Accepted names |
|---|---|
| Joins | `join_algorithm`, `grace_hash_join_initial_buckets`, `grace_hash_join_max_buckets`, `max_bytes_in_join`, `max_rows_in_join` |
| Planning | `enable_optimize_predicate_expression`, `query_plan_enable_optimizations`, `query_plan_join_swap_table`, `query_plan_optimize_join_order_limit` |
| Parallelism | `max_threads`, `max_insert_threads`, `max_streams_to_max_threads_ratio` |
| Reading | `max_block_size`, `preferred_block_size_bytes`, `optimize_move_to_prewhere`, `optimize_read_in_order`, `optimize_use_projections`, `use_skip_indexes` |
| Aggregation | `distributed_aggregation_memory_efficient`, `group_by_two_level_threshold`, `group_by_two_level_threshold_bytes`, `optimize_aggregation_in_order` |
| Spilling to disk | `max_bytes_before_external_group_by`, `max_bytes_before_external_sort`, `max_bytes_ratio_before_external_group_by`, `max_bytes_ratio_before_external_sort` |
| Compilation | `compile_aggregate_expressions`, `compile_expressions`, `min_count_to_compile_expression` |

Save the [join settings example](https://github.com/BenchBox-dev/BenchBox/blob/66fb8cce79089c326c27f08346e434fbba19b810/examples/tunings/clickhouse/legacy_join_settings.yaml)
as `legacy_join_settings.yaml`. It is a source example, not part of the
installed package. It groups settings used before the defaults changed;
it does **not** reproduce a 0.5.x release. For example, the Data Vault Q5
join-order override was added after 0.5.1. That release also used a
spilling join for local TPC-Havoc 5_v7. The maps select by benchmark and
query, not by server or local mode. Keep only the entries you want.

```bash
benchbox run --platform clickhouse-server --benchmark datavault --scale 1 \
  --tuning ./legacy_join_settings.yaml
```

## Known modifications

These historical SF1 measurements left join planning and `max_threads`
to ClickHouse but still set `enable_optimize_predicate_expression = 1`.
Current untuned runs leave that choice to ClickHouse too. The
[server run](https://github.com/BenchBox-dev/BenchBox/actions/runs/48910175065)
used ClickHouse 26.8.46.6 in a 12 GiB container on a GitHub-hosted runner
with 4 vCPUs and 16 GB of RAM. The
[local run](https://github.com/BenchBox-dev/BenchBox/actions/runs/48910178393)
used chDB 4.5.0 (ClickHouse 26.11.1). The measured queries returned the
expected row counts without an out-of-memory error.

The Q5 sweep and plans used a separate client. It did not inherit the
benchmark session's resource limits or cache controls. Its effective
settings were not recorded. Compare the single runs with the sweep's own
51.0-second baseline, which requested no join-order override, not with
the 50.8-second benchmark median. These runs do not establish a regression
between versions.

| Benchmark and query | Setting | Engine | Without the override | With the override | How to apply |
|---|---|---|---|---|---|
| Data Vault Q5 | `query_plan_optimize_join_order_limit = 0` | 26.8.46.6 | 50.8 s median, 2.01 GiB | 4.1 s, 2.36 GiB (single run) | `clickhouse_query_settings` |
| Data Vault Q5 | `query_plan_optimize_join_order_limit = 16` | 26.8.46.6 | 50.8 s median | 0.4 s, 0.26 GiB (single run) | `clickhouse_query_settings` |
| Data Vault Q5 and Q21 | `join_algorithm = 'grace_hash'`, `grace_hash_join_initial_buckets = 8` | 26.8.46.6 | Q5 50.8 s, Q21 0.8 s median | Not measured on 26.8 | `clickhouse_query_settings` |
| TPC-H Q21 | `join_algorithm = 'hash'` | 26.8.46.6 | 0.15 s median | No matched measurement | `clickhouse_query_settings` |
| TPC-Havoc 5_v8 | `join_algorithm = 'grace_hash'`, `grace_hash_join_initial_buckets = 8` | chDB 4.5.0 | 1.6 s | Not measured on chDB 4.5.0 | `clickhouse_query_settings` |
| Every query | `max_threads` | Server and Local | ClickHouse chooses | In 0.5.x, BenchBox set 8 (server) or 4 (local) | `--platform-option` or `clickhouse_settings` |

Data Vault Q5 joins 14 tables, more than the default join-reordering limit of
10 on 26.8. [ClickHouse reports a fix in 26.10 and later](https://github.com/ClickHouse/ClickHouse/issues/140281#issuecomment-7693215587).

The [historical SF1 workload runs](https://github.com/BenchBox-dev/BenchBox/actions/runs/48910171502)
also finished within the 1200 s budget. On `clickhouse-server` (26.8.46.6),
Data Vault took 505.4 s, TPC-H 28.5 s and TPC-Havoc 463.9 s.
On `clickhouse-local` (chDB 4.5.0), TPC-H took 32.9 s and TPC-Havoc 299.5 s.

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
