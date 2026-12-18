---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: building-benchbox
post_number: 26
requires_release: 0.6.0
type: technical-challenge
tags: benchbox, benchmarking, tpc-di, datagen, methodology, sqlglot, validation, ci
meta_description: "BenchBox withdrew its 33 TPC-DI results and rebuilt the benchmark in 0.6.0 on the official workload, native data generation, one translator and CI guardrails."
---

# Rebuilding TPC-DI in BenchBox

> A TPC-DI number only means something if the run loaded the warehouse, applied both incremental updates, and passed the automated audit.

**TL;DR**: BenchBox's first TPC-DI timed BenchBox-written queries on synthetic tables and skipped the specification's ETL and audit. We withdrew its 33 published results and rebuilt on the official workload, then replaced Java-bound DIGen with native `benchbox-datagen`, admitted DataFusion and ClickHouse Local alongside DuckDB, and added digest history, cross-engine CI, and strict error handling. TPC-DI ships as beta in 0.6.0, and BenchBox results are not audited TPC results.

---

TPC-DI measures data integration: loading a warehouse from raw source files, applying two incremental updates, and passing an automated audit. Our first implementation did none of that.

## The old TPC-DI was not TPC-DI

BenchBox's original TPC-DI shipped its own warehouse schema, 38 BenchBox-written queries, a Python ETL, and a DataFrame path. Because it timed those queries on tables our own generator created rather than the specification's historical load, incremental updates, and audit, its numbers could not be compared with TPC-DI.

33 results had been published on that basis. In November 2026 we withdrew them (#4431, #4433) with a corpus note stating that they timed BenchBox-written queries on BenchBox-generated tables instead of the TPC-DI workload. The bundle validator now rejects bundles from the old workload, and old-generator results stay out of rankings (#4222, #4307).

Removal happened in two steps:

1. Every TPC-DI entry point (`benchbox run`, `benchbox datagen`, MCP tools, and the Python API) was disabled and the 38 BenchBox-written queries were deleted (#4436). Each command exited with: "TPC-DI is unavailable while BenchBox reworks it to run the specification's workload (historical load, two incremental updates, automated audit). Earlier BenchBox TPC-DI results were withdrawn."
2. The old generator, Python ETL, and metric were removed, and stale claims were scrubbed from the docs (#4562).

## Rebuilding on the official kit

The rebuild started from the TPC's own artifacts:

- **Official tools and licenses.** We first packaged the byte-identical TPC-DI tools archive with its license files and notices (#4467, #4471), then retired it once native generation replaced DIGen (#5123).
- **Unmodified appendix SQL.** The audit, validation, and visibility queries ship unmodified from a widely circulated copy recorded with SHA-256 checksums and provenance, since the TPC site does not host a standalone appendix download.
- **Historical load.** DuckDB loaded batch 1 from the official source files, with the official audit deciding the outcome (#4538).
- **Incremental updates and full audit.** Packaging the incremental-update SQL let DuckDB execute both updates, the visibility queries, and the full audit (#4566, #4571).
- **Reopening with an evidence rule.** TPC-DI reopened on DuckDB with the `TPC_DI_RPS` metric and an explicit pass rule (#4672).

The evidence rule decides what a run is allowed to say. Unlike other BenchBox benchmarks where BenchBox's own row-count checks decide the status, a TPC-DI run reads PASSED only when every official audit test is OK, both incremental updates finish within 3,600 seconds, the visibility evidence is complete and the staging manifest is unchanged. The first runs on DuckDB passed 258 of 258 audit tests at scale factor 3 and at scale factor 5.

Every TPC-DI result carries one label: "Derived from TPC-DI. Not an audited TPC result; not comparable to TPC Benchmark Results." Standard scale factors are 3, 5 (the default), 10 and 100.

The same PRs added a check against the one open DuckDB implementation that gates on an audit. A script compares the two warehouses table by table and fails on any difference that is not listed with the specification clause that makes BenchBox's value right. Where the specification and the other project differ, the specification wins. One example: DIGen's answer key has an invalid customer-tier count of 251 where the specification's rule gives 252 at scale factor 3, so BenchBox recounts that value independently and corrects the key.

## Native data generation, no Java

DIGen, the official generator, runs only on Java 8. Java 17, 21, 25 and 27 fail in our tests with a missing-class error, so a TPC-DI run meant finding and pointing at a Java 8 install.

benchbox-datagen, the Rust wheel BenchBox already used for other benchmarks, now generates the TPC-DI source files:

- **Default (#4690).** Native generation is the default for TPC-DI. Tests compare its staging files with DIGen output at scale factor 10 by stored file digests.
- **No Java in CI (#4869).** The results corpus generates TPC-DI without Java.
- **Verified source (#4912).** A native result records the generator version as verified source evidence.

**Subscales (#4874).** Scale factor 3 is about 4.5 million rows in the historical load, which is a lot for a quick check. Scales 0.01, 0.1 and 1 are deterministic samples of the native scale factor 3 data. The sampler picks securities in seeded order and samples trades inside them, and adds customers only where the audit needs a tax rate the sample lacks. The audit SQL is unchanged.

| Scale | Historical rows | Incremental 1 | Incremental 2 |
|---|---|---|---|
| 0.01 | 143,234 | 1,932 | 1,928 |
| 0.1 | 300,543 | 4,631 | 4,623 |
| 1 | 1,628,608 | 9,772 | 9,763 |

All three pass 258 of 258 audit tests on DuckDB, and two runs with the same seed produce byte-identical files. In a development check on a loaded 10-core Mac (generate, load, and power phases on DuckDB; exact DuckDB and `benchbox-datagen` versions not logged), scale 0.01 took 11.6 seconds cold and 5.3 seconds warm. BenchBox labels every subscale result an unofficial subscale run, not a standard-scale measurement.

## One translator path for every engine

The old TPC-DI SQL reached engines through regular expressions and per-call fallbacks. We routed all TPC-DI SQL through `translate_sql_query` in strict mode, raising errors where the old path logged and skipped (#3201), then deleted the regex rewrites (#3261).

The rule that came out of it: a translator gap is fixed as a named rewrite in BenchBox's SQLGlot fork, never as per-engine SQL text in BenchBox. A rewrite is an AST transformation limited to its dialects. For example, CedarDB rejects `TO_CHAR` on dates. The `strftime_to_date_parts` rewrite turns `strftime(d, '%Y%m%d')` (which renders as `TO_CHAR(d, 'YYYYMMDD')` for PostgreSQL syntax) into:

```sql
SELECT LPAD(CAST(EXTRACT(YEAR FROM d) AS TEXT), 4, '0')
    || LPAD(CAST(EXTRACT(MONTH FROM d) AS TEXT), 2, '0')
    || LPAD(CAST(EXTRACT(DAY FROM d) AS TEXT), 2, '0') AS k
FROM t
```

## More engines

DataFusion and ClickHouse Local are admitted for TPC-DI (#5032), next to DuckDB. Each runs the TPC-DI ETL and the audit on its own engine, with an adapter, a profile and a list of approved audit modifications. Both pass the full audit at scale factor 3, and the ClickHouse Local warehouse matches DuckDB's row for row.

Admission needs more than a passing audit. The admission rule requires the engine's warehouse export at scale 0.01 to equal DuckDB's, an SF3 run to pass all 258 audit rows within two hours, and every change to the audit SQL to give the same outcome as the original on a set of deliberately broken warehouses.

## Guardrails so the SQL can change

More engines mean more reasons to change the SQL. Four guardrails keep a change from altering a published number unnoticed.

**Accepted-digest history (#5093).** BenchBox records the SHA-256 of the ETL SQL and of the executed audit SQL for each engine, and each new digest is appended to the accepted list. A result recorded before a later SQL or translator change still validates. Result schema 2.14 requires the executed audit digest. The history also records real differences between engines: DuckDB keeps the ETL digest from before a trade-alert precision fix, and ClickHouse Local does not, because that earlier SQL lost trailing zeros there.

**Cross-engine CI (#5097).** On each relevant change, CI runs TPC-DI at scale 0.01 on DuckDB, DataFusion and ClickHouse Local, with DataFusion 55.0.0 and chDB 4.5.0 pinned from the larger runs. It then compares each warehouse export with DuckDB's, and any difference fails the step. A translator change that alters results fails CI before it reaches a published number.

**Errors in place of silent fallbacks (#5094).** If benchbox-datagen cannot honor an option, BenchBox now says so by name instead of switching to the legacy generator. TPC-DI with sorting, partitioning or clustering stops with:

```text
benchbox-datagen does not support data organization for tpcdi (sorting,
partitioning, clustering); remove the organization options to generate plain
tpcdi data.
```

The same change removed the legacy Vector Search generator (0.5.1 is its last release).

**No second generator (#5123).** DIGen and Java discovery are removed in BenchBox 0.6.0. TPC-DI data comes only from `benchbox-datagen` (`>=0.4.5,<0.5` via #5133), no published release carries the TPC-DI tools archive, and its file hashes sit in a copy guard so the files cannot return. `--datagen-backend legacy` refuses TPC-DI and names 0.5.1, the last published release with a different TPC-DI generator. Stored DIGen results still validate.

## What is next

A survey (#5102, still open) ran the TPC-DI SQL on PostgreSQL, CedarDB, Doris, StarRocks, Trino, Presto and LakeSail and recorded what each rejects. Trino has no temporary tables, LakeSail rejects a CTE before `INSERT`, and StarRocks rejects `TRY_CAST`.

The SQLGlot fork release 30.40.0.8 (fork PRs #252 and #253) adds 14 named rewrites for those gaps. BenchBox 0.6.0 ships 30.40.0.9 (#5130), which adds only a ClickHouse `GROUP BY ALL` parser fix on top of 30.40.0.7 and leaves those 14 TPC-DI rewrites out of 0.6.0. The new rewrites have been rendered for every target dialect in tests, and three are also executed on DuckDB. None has run on the target engines yet. Two of them change the audit SQL, so adopting them needs an explicit decision. The cross-engine check will show their effect.

Presto is deferred, because no connector gives both row updates and an atomic publish. Polars and pandas are planned as DataFrame modes. The order is the same for each engine: survey, named rewrites, then the cross-engine check.

## Run it

```bash
$ benchbox run --platform duckdb --benchmark tpcdi --scale 3 \
    --phases generate,load,power \
    --platform-option allow_third_party_extensions=true
```

The option lets DuckDB install the community extension that reads `CustomerMgmt.xml`. For a quick check, use `--scale 0.01`. See the [TPC-DI benchmark guide](../benchmarks/tpc-di.md) for scale options, engine profiles and audit details.

## Limitations

- TPC-DI results from BenchBox are not audited TPC results and are not comparable to TPC Benchmark Results.
- TPC-DI is beta in 0.6.0 and measures the historical load plus two incremental updates.
- Three engines are admitted: DuckDB, DataFusion, and ClickHouse Local.
- Organized TPC-DI (sorted, partitioned, or clustered output) is unavailable until `benchbox-datagen` supports it.
- Subscales are samples. Compare them only with runs at the same sampler version and scale.

Try TPC-DI on DuckDB, DataFusion, or ClickHouse Local, and [open an issue](https://github.com/BenchBox-dev/BenchBox/issues) if another engine or data-organization option should move up the queue.

---

## References

- [PR #4431: withdraw the 33 TPC-DI bundles](https://github.com/BenchBox-dev/BenchBox/pull/4431)
- [PR #4436: make TPC-DI unavailable while it is reworked](https://github.com/BenchBox-dev/BenchBox/pull/4436)
- [PR #4467: ship the official TPC-DI tools](https://github.com/BenchBox-dev/BenchBox/pull/4467)
- [PR #4672: reopen TPC-DI on DuckDB](https://github.com/BenchBox-dev/BenchBox/pull/4672)
- [PR #4690: native TPC-DI generation by default](https://github.com/BenchBox-dev/BenchBox/pull/4690)
- [PR #4874: test scales 0.01, 0.1 and 1](https://github.com/BenchBox-dev/BenchBox/pull/4874)
- [PR #5032: DataFusion and ClickHouse Local](https://github.com/BenchBox-dev/BenchBox/pull/5032)
- [PR #5093: accepted TPC-DI digest history](https://github.com/BenchBox-dev/BenchBox/pull/5093)
- [PR #5094: fail by name instead of switching to legacy](https://github.com/BenchBox-dev/BenchBox/pull/5094)
- [PR #5097: TPC-DI cross-engine CI](https://github.com/BenchBox-dev/BenchBox/pull/5097)
- [PR #5123: remove the legacy DIGen generator](https://github.com/BenchBox-dev/BenchBox/pull/5123)
- [PR #5130: adopt benchbox-sqlglot 30.40.0.9](https://github.com/BenchBox-dev/BenchBox/pull/5130)
- [PR #5133: key benchbox-datagen compatibility on output contracts](https://github.com/BenchBox-dev/BenchBox/pull/5133)
- [benchbox-sqlglot #252](https://github.com/BenchBox-dev/benchbox-sqlglot/pull/252) and [#253](https://github.com/BenchBox-dev/benchbox-sqlglot/pull/253)
