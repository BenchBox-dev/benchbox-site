---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: building-benchbox
post_number: 24
type: technical-challenge
tags: benchbox, benchmarking, tpc-di, datagen, vector-search, methodology, sqlglot, ci
meta_description: "BenchBox now fails by name instead of silently switching data generators, drops DIGen, and checks TPC-DI results across engines before they can reach a published number."
---

# BenchBox stops guessing about benchmark data

> BenchBox used to pick a different data generator when the native one could not honour an option. It now fails with the option's name, retires the two legacy generators, and checks the TPC-DI SQL across engines in CI.

**TL;DR**: In the 0.6.0 line, a request that benchbox-datagen cannot honour (organized TPC-DI, Vector Search above 65,536 dimensions) fails with an error that names the option, where it used to run on the legacy generator. DIGen, the Java-based TPC-DI generator, is removed in 0.6.0 final, and the legacy Vector Search generator is already gone. For TPC-DI SQL, BenchBox keeps a history of accepted digests, and CI compares DataFusion and ClickHouse Local with DuckDB on every relevant change. TPC-DI results from BenchBox are not audited TPC results.

---

## Introduction

A benchmark number carries two silent inputs: the data and the SQL. If either changes without notice, two results that look comparable are not.

This post covers a set of changes that came from that worry. It starts with a fallback we found in our own data generation, then covers how we removed the code behind it and how we now guard the TPC-DI SQL as more engines run it.

## The problem: a fallback is a decision the user did not make

BenchBox generates benchmark data with benchbox-datagen, a Rust wheel. Older generators still sat behind it, and BenchBox switched to them when the native generator could not do what a run asked for. Two cases:

- TPC-DI with data organization: sorting, partitioning or clustering of the generated files.
- Vector Search with more than 65,536 dimensions.

In both cases the run succeeded, on a different generator from the one the user expected. The result recorded which generator ran, so nothing was hidden, but the user learned about it by reading the output afterward. Two results in the same table could come from different generators, and a reader comparing them had to notice.

The decision, made on 2026-12-15, was to fail first and port the missing feature into benchbox-datagen later.

## What a user sees now

PR #5094 replaced the fallback with an error. Ask for organized TPC-DI and the run stops with:

```text
benchbox-datagen does not support data organization for tpcdi (sorting,
partitioning, clustering); remove the organization options to generate plain
tpcdi data.
```

Ask for Vector Search at 65,537 dimensions and the run fails with a message that the limit is 65,536 vector dimensions, until benchbox-datagen supports wider vectors.

Vector Search is native-only. `--datagen-backend legacy` is refused for it, and the message names 0.5.1 as the last BenchBox release with the NumPy generator. Results recorded earlier with the legacy generator still load and validate.

Review of the change found one gap: a legacy backend bound through the benchmark loader, instead of the command line, got past the check. Generation now refuses it too, so the rule holds on every path into the generator.

## Why we removed the legacy generators

A fallback needs a second code path, and that path has a cost.

- **DIGen**, the official TPC-DI generator, needs Java and a TPC tools archive. The archive is no longer shipped. Its file hashes are added to a copy guard, so the files cannot return by accident.
- **The NumPy Vector Search generator** needs no extra runtime, but it was a second implementation of something the native wheel already does.

With DIGen removed, TPC-DI data comes only from benchbox-datagen, and no Java is needed. `--datagen-backend legacy` for TPC-DI will name 0.6.0rc1 as the last release with DIGen. Stored DIGen results still validate. The removal lands in 0.6.0 final, which uses benchbox-datagen 0.4.5 (rc1 used 0.4.4).

## Guarding the TPC-DI SQL

Generator choice is one input. The SQL is the other. TPC-DI first ran on DuckDB, then DataFusion and ClickHouse Local were admitted (PR #5032), and the SF3 audit passes on both. ClickHouse Local also matches DuckDB row for row. PostgreSQL, CedarDB, Doris, StarRocks, Trino, LakeSail, Polars and pandas are next. Each engine added is another way for a change to the SQL or the translator to alter results unnoticed.

Two guards cover this.

**Accepted-digest history (#5093).** For each engine BenchBox records the SHA-256 of the TPC-DI ETL SQL and of the audit SQL that ran. A new digest is appended to the list, and the old one stays. A result recorded before a later SQL or translator change therefore still validates, and the result file (schema 2.14) shows which SQL produced it.

**Cross-engine CI (#5097).** On each relevant change, CI runs the TPC-DI pipeline at SF0.01 on DataFusion and ClickHouse Local, using the engine versions from the SF3 runs. It exports each warehouse and compares it table by table with DuckDB's export. A translator change that alters results fails CI, before it can reach a published number.

The release canary gate (#5095) got a related fix. When it refuses a release, it now names and links every canary run it refused and prints the command that dispatches a fresh one.

## Adding engines without hand-patched SQL

A survey (#5102, still open as a docs PR) ran the TPC-DI SQL against each remaining engine and recorded what each one rejects. Some examples:

- CedarDB rejects `TO_CHAR` on dates.
- Trino has no temporary tables.
- LakeSail rejects a CTE before `INSERT`.
- StarRocks rejects `TRY_CAST`.

The rule we settled on: fix a translator gap as a named rewrite in the SQLGlot fork, never as per-engine SQL text in BenchBox. A rewrite is an AST transformation limited to its dialects, and it leaves other dialects alone. For the CedarDB date case, `strftime_to_date_parts` turns DuckDB's `strftime(d, '%Y%m%d')` (which PostgreSQL syntax renders as `TO_CHAR(d, 'YYYYMMDD')`) into:

```sql
SELECT LPAD(CAST(EXTRACT(YEAR FROM d) AS TEXT), 4, '0')
    || LPAD(CAST(EXTRACT(MONTH FROM d) AS TEXT), 2, '0')
    || LPAD(CAST(EXTRACT(DAY FROM d) AS TEXT), 2, '0') AS k
FROM t
```

Fork PRs #252 and #253 (release 30.40.0.8) added 14 such rewrites for CedarDB, Trino, Presto, StarRocks, Doris and LakeSail. Each has tests that render it for every target dialect and check that it is a no-op elsewhere and when applied twice. Three of them (`ignore_nulls_to_running_group_max`, `strftime_to_date_parts` and `to_timestamp_text_to_cast`) are also executed on DuckDB, and their output is compared with the original SQL.

BenchBox 0.6.0 does not use them yet. It stays on SQLGlot 30.40.0.7. Two of the rewrites change the audit SQL, so adopting them needs an explicit decision, and the cross-engine check is what will show their effect.

The process is the same for every new engine: survey what it rejects, add named rewrites, run the cross-engine check.

## What to do

- Run TPC-DI and Vector Search without organization options and with the default generator. No flag is needed.
- If a run fails naming an option, remove the option. Porting it into benchbox-datagen is the way to get it back.
- To reproduce an older result from the legacy generators, install BenchBox 0.5.1 (Vector Search) or 0.6.0rc1 (DIGen).
- The user docs describe native-only TPC-DI and Vector Search (benchbox-site#391).

## Limitations

- Organized TPC-DI and Vector Search above 65,536 dimensions are unavailable until benchbox-datagen supports them.
- The cross-engine CI runs SF0.01 on DataFusion and ClickHouse Local. It does not cover the engines still being surveyed.
- The new rewrites were not run on CedarDB, Trino, Presto, StarRocks, Doris or LakeSail when they merged.
- TPC-DI results from BenchBox are not audited TPC results.

## Conclusions

A generator or SQL change should show up as a failure or a recorded digest, so a comparison never depends on a change nobody saw. The explicit errors, the removal of DIGen and the legacy Vector Search generator, and the CI check against DuckDB all serve that.

Open an issue to tell us which organization option or vector width you need first.

---

## References

- [PR #5094: fail by name instead of switching to legacy](https://github.com/BenchBox-dev/benchbox/pull/5094)
- [PR #5093: accepted TPC-DI digest history](https://github.com/BenchBox-dev/benchbox/pull/5093)
- [PR #5097: TPC-DI cross-engine CI](https://github.com/BenchBox-dev/benchbox/pull/5097)
- [PR #5095: release canary gate](https://github.com/BenchBox-dev/benchbox/pull/5095)
- [PR #5032: DataFusion and ClickHouse Local for TPC-DI](https://github.com/BenchBox-dev/benchbox/pull/5032)
- [benchbox-sqlglot #252](https://github.com/BenchBox-dev/benchbox-sqlglot/pull/252) and [#253](https://github.com/BenchBox-dev/benchbox-sqlglot/pull/253)
