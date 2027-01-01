---
tags: [advanced, guide, vector-search, tuning]
---

<!-- Copyright 2026 Joe Harris / BenchBox Project. Licensed under the MIT License. -->

# Tune the Vector Search Index

Q5 in the [Vector Search benchmark](vector-search.md) searches an HNSW index.
A tuning file can set three index values for it on DuckDB and on PostgreSQL
with `pgvector`. This guide shows how to set them and how to judge the result.

These settings need BenchBox 0.6.1 or later.

> [!IMPORTANT]
> Check recall before latency. A faster search that misses the true neighbors
> is not an improvement. No value here is a recommendation: measure recall on
> your own embeddings, at your own size.

## What each setting does

The settings go under `platform_optimizations.hnsw_settings`:

| Setting | Effect | DuckDB range | PostgreSQL range | Index rebuild? |
| --- | --- | --- | --- | --- |
| `ef_search` | Candidates examined per search | 1 to 10,000 | 10 to 1,000 | No |
| `m` | Links kept per vector | 2 to 100 | 2 to 100 | Yes |
| `ef_construction` | Candidates examined while building | 1 to 10,000 | 4 to 1,000, and at least twice `m` | Yes |

Higher values usually raise recall. A higher `ef_search` makes each search
slower. Higher `m` and `ef_construction` make the index slower to build, and a
higher `m` also adds work to each search.

The last column matters for your own database. There, you can change
`ef_search` for a session and keep the index, but `m` and `ef_construction`
are fixed when the index is created. BenchBox builds a new temporary index in
every run, so a run that changes only `ef_search` still pays the setup cost.
It does not reload the data: when only `hnsw_settings` change between runs,
BenchBox keeps the loaded database.

Set only the values you want to change. The engine keeps its default for the
rest. Without `hnsw_settings`, all three stay at the engine defaults:

| Engine | `ef_search` | `m` | `ef_construction` |
| --- | ---: | ---: | ---: |
| [DuckDB VSS](https://duckdb.org/docs/current/core_extensions/vss) | 64 | 16 | 128 |
| [pgvector 0.8.7](https://github.com/pgvector/pgvector/blob/v0.8.7/README.md#hnsw) | 40 | 16 | 64 |

If you omit `ef_search`, BenchBox sets it to the engine default for Q5, even
if you set only `m` or `ef_construction`. It does not inherit the previous
session value, including a PostgreSQL server, database or role override.
BenchBox restores the previous session value after Q5, on success or error.

## Write the tuning file

Save this as `hnsw.yaml`. The same file works on both engines:

```yaml
primary_keys: {enabled: false}
foreign_keys: {enabled: false}
platform_optimizations:
  hnsw_settings:
    ef_search: 512
    m: 32
    ef_construction: 200
```

Keep the first two lines. A tuning file otherwise enables primary keys, which
also changes the exact queries that you compare Q5 with.

Check the file before you run it:

```bash
benchbox tuning validate hnsw.yaml --platform duckdb
benchbox tuning validate hnsw.yaml --platform postgresql
```

## Run it on DuckDB

Install the VSS extension once, as described in
[Measuring approximate search on DuckDB](vector-search.md#measuring-approximate-search-on-duckdb).
Then run the benchmark with and without the file:

```bash
benchbox run --platform duckdb --benchmark vector_search --scale 0.1 \
  --phases generate,load,power --iterations 20 --seed 42

benchbox run --platform duckdb --benchmark vector_search --scale 0.1 \
  --phases generate,load,power --iterations 20 --seed 42 --tuning hnsw.yaml
```

## Run it on PostgreSQL

BenchBox does not enable `pgvector`. Run this once in `template1`, so that the
database BenchBox creates has the extension:

```sql
CREATE EXTENSION vector;
```

Replace the connection values with your own. Add
`--platform-option password=...` if your server needs one.

```bash
benchbox run --platform postgresql --benchmark vector_search --scale 0.1 \
  --phases generate,load,power --iterations 20 --seed 42 \
  --platform-option host=localhost --platform-option port=5432 \
  --platform-option username=postgres \
  --platform-option database=vector_tuned --tuning hnsw.yaml
```

For the baseline, use another database name and leave out `--tuning`.

## Read recall first

The end of each run prints the recall and the settings that produced it:

```text
Q5 recall@10: 93.5% over 100 probes (duckdb-hnsw-ef_construction-200-ef_search-512-m-32)
```

The name in brackets is the Q5 revision. It contains only the settings you
explicitly requested, not the defaults BenchBox used for omitted settings.
The main result file has the revision in `benchmark.query_revisions`, and
`benchmark.vector_search` holds:

- `recall_at_10` and `min_recall_at_10`: the mean and the lowest recall over
  100 probes.
- `latency_ms`: Q5 latency. Compare it with Q1, the exact search, in the same run.
- `table_copy_ms` and `index_build_ms`: the setup cost, which latency excludes.
  PostgreSQL's index build time includes `ANALYZE`; DuckDB's does not.

BenchBox checks the live HNSW settings while Q5's temporary index exists. If
the engine reports a different value, Q5 fails. That check does not verify
the layout of an existing database reused for the run. The whole-run tuning
receipt can still report `applied_unverified`.

## What we measured

These runs searched 100,000 synthetic vectors. Times and recall are the median
of three runs, with the range in brackets. "Lowest probe" is the worst recall of
any probe in the three runs. "Setup" is the table copy plus the index build.

### DuckDB

| Settings | Mean recall@10 | Lowest probe | Q5 p50 (ms) | Q1 exact p50 (ms) | Setup (s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Engine defaults | 0.20 (0.19–0.21) | 0.0 | 1.03 (0.96–1.11) | 8.09 (8.01–8.54) | 5.7 (5.6–6.3) |
| `ef_search` 128 | 0.33 (0.33–0.36) | 0.0 | 1.17 (1.15–1.37) | 7.97 (7.85–8.50) | 5.6 (5.6–6.6) |
| `ef_search` 512 | 0.72 (0.70–0.72) | 0.2 | 2.30 (2.27–2.69) | 8.02 (7.94–8.71) | 6.1 (5.6–8.4) |
| `ef_search` 512, `m` 32, `ef_construction` 200 | 0.94 (0.93–0.94) | 0.6 | 3.25 (3.23–3.64) | 8.24 (8.19–8.69) | 15.7 (15.3–17.4) |

### PostgreSQL with pgvector

| Settings | Mean recall@10 | Lowest probe | Q5 p50 (ms) | Q1 exact p50 (ms) | Setup (s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Engine defaults | 0.16 (0.16–0.16) | 0.0 | 1.79 (1.57–2.03) | 12.20 (12.17–12.58) | 22.3 (21.9–26.5) |
| `ef_search` 128 | 0.39 (0.37–0.39) | 0.0 | 4.31 (4.20–5.37) | 12.47 (12.13–12.60) | 21.8 (21.3–23.3) |
| `ef_search` 512 | 0.76 (0.75–0.77) | 0.3 | 14.75 (13.67–15.53) | 12.51 (12.48–12.86) | 21.6 (21.5–23.6) |
| `ef_search` 512, `m` 32, `ef_construction` 200 | 0.96 (0.96–0.97) | 0.7 | 25.17 (24.93–32.91) | 13.45 (12.23–15.25) | 117.5 (116.4–156.2) |

In these runs:

- **More search effort raised recall and latency together.** On DuckDB, the
  settings with the highest recall still beat the exact search.
- **A tuned index can lose to an exact search.** On PostgreSQL, both rows with
  `ef_search` 512 were slower than Q1, which finds every neighbor and needs no
  index.
- **Build settings alone were not enough.** With `m` 32 and `ef_construction`
  200 but the default `ef_search`, mean recall was about 0.41 on DuckDB and
  0.35 on PostgreSQL. We leave out the timings because other work on the
  machine disturbed those runs.
- **A good mean hid weak probes.** At a mean of 0.94, one DuckDB probe still
  found only six of its ten neighbors.

Do not use the two tables to rank DuckDB against PostgreSQL. They use different
index implementations and server settings.

**How we ran it:** `benchbox run` at commit
[`54537664f8`](https://github.com/BenchBox-dev/BenchBox/commit/54537664f8e03716be9e4c9ec6b5baff3d29fac6),
scale 0.1, 128 dimensions, benchbox-datagen 0.4.10 and seed 42, with 20 timed
measurements per query. DuckDB was version 2.0.1 with eight threads. PostgreSQL
was version 16.15 with pgvector 0.8.7, default server settings and BenchBox's
default session settings: 512 MB of `maintenance_work_mem` and up to two
parallel workers per query. Everything ran on one Apple M4 with ten cores and
16 GB of memory. The machine was not dedicated, so small timing differences mean
little.

The vectors are synthetic and point in random directions, which is hard for an
index. These figures do not predict recall on real embeddings, at other sizes or
on other hardware.

## Choose values for your data

1. Decide the lowest recall your application accepts, for the mean and for the
   worst probe.
2. Measure the defaults. If they meet the target, stop.
3. Raise `ef_search` in steps. You can do this without rebuilding your own index.
4. If recall is still too low, or Q5 is no longer faster than Q1, try a higher
   `m` and `ef_construction`. Include the longer build in the
   [break-even calculation](vector-search.md#at-what-size-would-an-index-pay-for-itself).
5. Repeat the check on your own embeddings and at your full size. BenchBox
   generates its data, so you need to run this step outside BenchBox: compare
   the index's top ten with an exact top ten for a sample of real queries.

## Compare runs with different settings

Runs with different settings are different tests, because recall changes as well
as latency. `benchbox compare` therefore lists Q5 under "Separated queries" and
shows each recall. It does not count Q5 as a speedup or a regression.

> [!WARNING]
> `--fail-on-regression` does not check separated queries. Comparing the default
> and tuned DuckDB runs above exited 0 with a 10% limit, although Q5 took about
> three times as long. A passing check says nothing about the tuning change.

To test an engine upgrade, keep the settings the same in both runs.

## Errors

BenchBox rejects a bad setting during configuration validation, before it
generates data or opens the benchmark database, and exits 1:

| Problem | Message |
| --- | --- |
| Unknown name | `'ef-search' is not one of ef_construction, ef_search, m; did you mean 'ef_search'?` |
| Not a positive integer | `'ef_search' must be a positive integer, not '512'` |
| Outside the engine's range (DuckDB) | `'hnsw_settings' ef_search=20000 is outside the duckdb range 1 to 10000` |
| Outside the Q5 range (PostgreSQL) | `'hnsw_settings' ef_search=5 is outside the postgresql range 10 to 1000` |
| `ef_construction` too low for `m` | `'hnsw_settings' ef_construction=64 must be at least twice m=64 on postgresql` |
| Another platform | `'hnsw_settings' cannot be applied on platform 'clickhouse-local': only duckdb and postgresql have a verified Vector Search Q5 index` |
| Another benchmark | `'hnsw_settings' apply only to Vector Search Q5, not to benchmark 'tpch'` |

A refused run leaves an already loaded database as it was.

The `ef_construction` rule also counts defaults. On PostgreSQL, setting only
`m: 64` fails because `ef_construction` stays at 64.

PostgreSQL Q5 needs ten neighbors. Before the range check was tightened, a
low search effort such as `ef_search: 5` could pass validation but fail Q5
by returning fewer than ten rows. In the
[live PostgreSQL check at `fb19db29d7`](https://github.com/BenchBox-dev/BenchBox/actions/runs/52313215082),
`ef_search: 5` and `ef_search: 9` both exited 1 during validation.
`ef_search: 10` exited 0 after `generate,load,power` and reported recall
over 100 probes. This checks the lower bound, not the quality of that setting
for your data.

If Q5 is skipped, for example because an extension is missing, BenchBox logs a
warning that the settings were not used. A skipped Q5 has no recall.

## See Also

- [Vector Search benchmark](vector-search.md) - queries, metrics and default-setting results
- [Tuning commands](../reference/cli/tuning.md) - how `--tuning` finds and checks a file
