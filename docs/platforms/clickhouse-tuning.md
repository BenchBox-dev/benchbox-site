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
- In the local result, `platform.effective_session_config` reports changed
  settings on the primary connection after configuration and at run start.
  An unreadable snapshot does not confirm the settings. The applied-tuning
  ledger also records query settings, local stream settings and native
  streamed insert options. It is not a transcript of every load or refresh.

In 0.5.x, BenchBox set `max_threads` to 8 (server) or 4 (local). This change
can affect **any query**, not just those with different join settings.
Check the thread count and join settings before comparing results across versions.

## Settings BenchBox always sets

| Setting | Value | Why |
|---|---|---|
| `join_use_nulls` | `1` | Outer joins return `NULL` for missing rows, as the benchmark SQL expects |
| `joined_subquery_requires_alias` | `0` | Accepts benchmark SQL that joins subqueries without an alias |
| `use_query_cache`, `enable_reads_from_query_cache`, `enable_writes_to_query_cache` | `0` | Cached results never enter timings. This matters on servers whose profiles turn the query cache on. Skipped only when the run sets `disable_result_cache=false` |
| `use_uncompressed_cache` | `0` | Keeps runs from depending on cache state left by earlier queries |
| `allow_experimental_correlated_subqueries` | `1` | Lets correlated subqueries in TPC-H and TPC-DS run. It is already the default on 26.8, but not on older servers |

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
apply only to tuned runs. Successfully applied user settings contribute to
the applied ledger hash. If ClickHouse rejects a requested session setting
or a selected query cannot apply its requested settings, the run reports a
failure rather than counting those settings as applied.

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
the external group-by and sort thresholds. Use the exact spelling of each
setting. Unknown names are rejected. Set memory and execution time limits
with platform options, not these maps. Other platforms record the maps as
dropped.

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

The SF1 benchmark runs used a GitHub-hosted runner with 4 vCPUs and 16 GB
of RAM, with `max_threads` unset. The server ran ClickHouse 26.8.46.6 in a
12 GiB container. The embedded engine was chDB 4.5.0. Each query returned
the expected row count without an out-of-memory error.

The single runs in the “Measured with the setting” column used a separate
client. They did
not inherit the benchmark session's resource limits or cache controls.
Compare the Q5 single runs with their own baseline of 51.0 seconds at
limit 10, not with the benchmark median. These observations do not establish
a regression between engine versions.

| Benchmark and query | Setting | Engine | Measured at defaults | Measured with the setting | How to apply |
|---|---|---|---|---|---|
| Data Vault Q5 | `query_plan_optimize_join_order_limit = 0` | 26.8.46.6 | 50.8 s median, 2.01 GiB | 4.1 s, 2.36 GiB (single run) | `clickhouse_query_settings` |
| Data Vault Q5 | `query_plan_optimize_join_order_limit = 16` | 26.8.46.6 | 50.8 s median | 0.4 s, 0.26 GiB (single run) | `clickhouse_query_settings` |
| Data Vault Q5 and Q21 | `join_algorithm = 'grace_hash'`, `grace_hash_join_initial_buckets = 8` | 26.8.46.6 | Q5 50.8 s, Q21 0.8 s median | Not measured on 26.8 | `clickhouse_query_settings` |
| TPC-H Q21 | `join_algorithm = 'hash'` | 26.8.46.6 | 0.15 s median | No matched measurement | `clickhouse_query_settings` |
| TPC-Havoc 5_v8 | `join_algorithm = 'grace_hash'`, `grace_hash_join_initial_buckets = 8` | chDB 4.5.0 | 1.6 s | Not measured on chDB 4.5.0 | `clickhouse_query_settings` |
| Every query | `max_threads` | 26.8.46.6 | ClickHouse chooses | Before 0.6.0, BenchBox set 8 (server) or 4 (local) | `--platform-option` or `clickhouse_settings` |

Data Vault Q5 joins 14 tables, more than the default join-reordering limit of
10 on 26.8. The slow plan at the default limit is reported upstream as
[ClickHouse issue 140281](https://github.com/ClickHouse/ClickHouse/issues/140281).

With no join or thread overrides, the full SF1 runs on 26.8.46.6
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
