---
series: benchbox-releases
post_number: 11
requires_release: 0.6.1
type: release-notes
tags: [benchbox, release, datagen, parquet, delta-lake, iceberg, tpc-di]
status: PUBLISHED
updated: 2027-01-01
---

# Outline: BenchBox v0.6.1: direct formats, safer runs, exact decimals

Published article: [2027-01-01-v0-6-1-release-overview.md](../../../blog/2027-01-01-v0-6-1-release-overview.md).

**Audience:** people who already run BenchBox, and people choosing how to benchmark analytical engines.

**Reader's question:** what can I do now that I couldn't do in v0.6.0, and what changes when I upgrade?

**Thesis:** BenchBox v0.6.1 writes Parquet, Delta Lake, and Iceberg directly with ~80% less disk space, protects existing databases and user files from accidental overwrites, enforces exact `DECIMAL` money, and expands Hardcharger and TPC-DI platform coverage.

**Length:** 1,050 to 1,250 words. Keep data generation to ~30% so it complements rather than duplicates `generating-data-and-queries` post 4.

**Working title:** BenchBox v0.6.1: direct formats, safer runs, exact decimals

**Evidence:** [file generation and layout pilot](../../benchbox-in-action/research/file-layout-pilot-2026-12-29.md).
Its numbers come from an unreleased build and are for planning only.

## Open with the time and disk space saved

- Lead with one before-and-after table: seconds and disk space for TPC-H Parquet, TPC-H Delta and ClickBench Parquet.
- Explain it in two sentences. BenchBox 0.6.0 wrote text files first, then the Parquet or Delta tables, and kept both.
  BenchBox 0.6.1 writes the tables directly.
- The pilot at SF 1 was 1.4 to 1.6 times faster and used about a fifth of the disk space. Replace both figures with
  released results.
- Chart: disk space by dataset, 0.6.0 beside 0.6.1. It is the larger and steadier gain.
- Link [Generating sorted and split Parquet, Delta, and Iceberg](../../generating-data-and-queries/drafts/04-generating-sorted-and-split-parquet-delta-and-iceberg.md)
  for how the generator itself became faster. Don't repeat its figures
  here. They compare generator versions, and a new 0.6.0 install can already use the faster one.
- Record the `benchbox-datagen` version beside every 0.6.0 timing, because 0.6.0 accepts several.

## Get Parquet, Delta or Iceberg in one command

```bash
benchbox run --platform duckdb --benchmark tpch --scale 1 --table-format parquet
```

- Say that `delta` and `iceberg` work the same way, and that `benchbox datagen --format` writes the files without a run.
- Name TPC-DI as the exception: it cannot generate or load Delta Lake or Iceberg. Only
  `benchbox run --table-format parquet` converts its input files.
- State the limit in the same section: a few workloads still convert from text. List them from the released version.

## Choose a layout with one more option

| To test | Add | What you get |
|---|---|---|
| Sorted data | `--presort parquet-sorted` | `lineitem` ordered by ship date |
| Many files | `--file-layout parts=8` | Up to eight files for each large table |
| Folders by value | `--file-layout partition=lineitem.l_returnflag` | One folder for each value |

- Give all three options equal space. Splitting into parts is new to `benchbox run` and is the simplest way to test
  parallel loading.
- State the limits beside the table:
  - `parts=N` works with text and Parquet, not Delta or Iceberg.
  - Plain Delta and Iceberg tables are written directly. If you sort or partition some tables, the others are written as
    text first, which needs extra disk space. This is a known defect, so check it again on the release and don't promise
    a fix.
  - Partition folders load on DuckDB, Polars and pandas only.
  - Z-order and Hilbert clustering need a tuning file and a platform that supports them. DuckDB does not.
- Point to [Sort, split or partition](../../benchbox-in-action/outlines/13-sort-split-or-partition.md) for the effect on
  query times. Make no query-speed claim here.

## Share one large dataset between machines

- Two or three sentences only. `benchbox datagen --datagen-part K/N` lets each machine write a share, and
  `--verify-parts` checks the set before anyone loads it.
- Say that the machines need a shared file system, and that we have not tested it across real machines.
- Link the `datagen` reference. Do not claim that it is faster.

## Run Hardcharger and more platforms through TPC-DI

- **Hardcharger (beta):** GizmoData's distributed SQL server (2.15.0 or later) for TPC-H and TPC-DS; note GizmoSQL now receives bug fixes only, so pick Hardcharger for new deployments. Thank Philip Moore in the closing.
- List the added SQL platforms and the DataFrame mode for TPC-DI, all beta.
- Say what readers gain: they can test a full extract, transform and load workload on the engine they use, and check
  the answers against 258 audit tests.
- Call the results unofficial. Publish no TPC-DI speed comparison.

## Answer two questions about your queries

- Sampling and top-N queries: link [LIMIT is not sampling](../../benchbox-in-action/drafts/11-limit-is-not-sampling.md)
  and [Two top 100 queries](../../benchbox-in-action/drafts/12-two-top-100-queries.md).
- Vector search: recall is now averaged over 100 searches, and index settings can be tuned on DuckDB and PostgreSQL.
  Link [Benchmarking vector search](../../benchbox-in-action/drafts/08-duckdb-vector-recall-latency.md).

## Upgrade in five minutes

Keep this to one table, ordered by how many readers each row affects. Link the changelog for the rest.

| If you | Do this |
|---|---|
| Reuse a loaded database with a new file layout | Add `--platform-option force_recreate=true` to reload it |
| Need Snappy files | Pass `--table-format parquet:snappy` (or `delta:snappy`, `iceberg:snappy`) to `benchbox run`, or `--compression snappy` to `benchbox datagen` and `benchbox convert` (Zstandard is now the default) |
| Run TPC-H, TPC-DS or another benchmark with decimal columns on SQLite or cuDF | Switch to DuckDB. BenchBox now stops, because neither engine keeps decimals exact |
| Point BenchBox at a server that holds your own data | Use an empty database. BenchBox now replaces only databases that hold its marker, but calling `load_data` directly from Python can still add rows to your tables |
| Use `compare` in CI | Check your thresholds, because some verdicts can change. It now uses the median of the measured runs, not the last run |
| Compare money results with 0.6.0 on QuestDB, NYC Taxi, or DataFrames on Polars, DataFusion, PySpark or LakeSail | Start a new baseline. These now store money as exact decimals |
| Compare Vector Search recall, or TPC-DI load times on DuckDB or ClickHouse Local, with 0.6.0 | Run both sides again |
| Published Dask results, or TPC-DS results from pandas, Dask, Polars or DataFusion | Check "Results to run again" in the changelog. Some queries returned wrong rows or skipped work |

- Say which servers the database protection was tested on, and that Snowflake, Databricks, BigQuery and Redshift were
  tested with simulated connections only.
- Say that pandas and Dask still store money as floating point outside TPC-DI, if the release keeps that choice. It
  depends on core #5635.

## Close with one command to try

- Repeat the Parquet command, then the same command with `--presort parquet-sorted`, so readers can see the difference.
- Thank outside contributors by name from the final changelog.

## Leave these out

- Money accuracy by engine, query plan repairs, test infrastructure and release process.
- Multi-machine speed, and any "times faster" figure from comparing generator versions.
- Any suggestion that cloud features were tested on live services.

## Meet these conditions before drafting

- [x] BenchBox 0.6.1 is released on PyPI (2026-12-31, tag `v0.6.1`, `e5b58d94`).
- [ ] Time and disk space are measured for 0.6.0 and the released 0.6.1 on one idle machine, at SF 1 and SF 10, three
      alternating runs each, for the three datasets in the opening table. *(Done 2026-12-31 in `research/generation-060-vs-061-2026-12-31.md`, with exact disk sizes and a busy-host load caveat; rerun on a quiet host if idle-host wall times are wanted before publish.)*
- [x] Every command in the post runs on the released package.
- [x] The upgrade table matches the final `v0.6.1` release notes (`#5506` and `#5635` shipped; `#5583` merged after the `v0.6.1` tag so the `load_data` limit remains in 0.6.1; `#5517` stayed open).
- [x] Site pull request #570 (and PR #615 release-doc fixes) are merged.
- [x] The list of workloads that still convert from text is checked on the released package (`tpcds_obt`, `joinorder`, `tpcdi`, plus downloaded-source `nyctaxi` and `flightdata` >= SF 0.1).
- [ ] Wire published links to companion 0.6.1 posts (`generating-data-and-queries` #4, `benchbox-in-action` #8, #11, #12, #13) as each publishes.

**Separate speed post:** write "How much faster is BenchBox data generation now?" only if the released version is at
least twice as fast as 0.6.0 at SF 10. Otherwise the results stay in this post.
