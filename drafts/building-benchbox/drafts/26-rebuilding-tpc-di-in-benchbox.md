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

> BenchBox's first TPC-DI was not TPC-DI, so we withdrew its 33 results and rebuilt the benchmark on the official kit, then made the rebuild last with native data generation, one translator path and cross-engine checks.

**TL;DR**: The old BenchBox TPC-DI timed queries we wrote on tables we generated, and never ran the specification's workload. We withdrew the 33 published results and rebuilt on the official tools, appendix SQL, incremental updates and audit. Data generation then moved from DIGen (which needs Java) to native benchbox-datagen, DataFusion and ClickHouse Local were admitted next to DuckDB, and digest history, cross-engine CI and errors in place of silent fallbacks now let the SQL change without breaking published numbers. TPC-DI is beta in 0.6.0, and BenchBox results are not audited TPC results.

---

## Introduction

TPC-DI measures data integration: loading a warehouse from raw files, applying two incremental updates, and passing an automated audit. A TPC-DI number is only worth reading if the run did that work.

Ours did not. This post covers why we withdrew our first TPC-DI, how the rebuild works, and what we added so that adding engines and changing SQL no longer puts results at risk.

## The old TPC-DI was not TPC-DI

BenchBox's first TPC-DI had its own warehouse, 38 queries we wrote ourselves, a Python ETL, and a DataFrame path. It timed those queries on tables our own generator produced. It never ran the specification's historical load, two incremental updates and audit, so none of its results could be compared with the specification.

33 results were published on that basis. We took them down in November 2026 (PRs #4431 and #4433). The withdrawal note in the corpus reads: "these results timed BenchBox-written queries on BenchBox-generated tables and did not measure the TPC-DI workload." The bundle validator now refuses any bundle from the old workload, and results from the old generator are excluded from ranking (#4222, #4307).

Removal followed in two steps:

1. #4436 made every TPC-DI entry point refuse, and removed the 38 BenchBox-written queries. `benchbox run`, `benchbox datagen`, the MCP tools and the Python API exited with: "TPC-DI is unavailable while BenchBox reworks it to run the specification's workload (historical load, two incremental updates, automated audit). Earlier BenchBox TPC-DI results were withdrawn."
2. #4562 removed the old generator, ETL and metric, and corrected claims about TPC-DI in the docs that were no longer true.

## Rebuilding on the official kit

The rebuild starts from the TPC's own material:

- **Tools and licenses (#4467, #4471).** The rebuild started by packaging the official TPC-DI tools archive byte-identical with its license files and notices (later removed once native generation replaced DIGen in #5123).
- **Appendix SQL.** The audit, validation and visibility SQL ship unmodified. The TPC site offers no appendix download, so the copy we ship is a widely shared one, recorded with SHA-256 values and provenance.
- **Historical load (#4538).** DuckDB loads the first batch from the official source files, and the official audit decides the run.
- **Incremental updates and full audit (#4566, #4571).** The incremental-update SQL is packaged, and the DuckDB path runs both updates, the visibility queries and the full audit.
- **Reopening (#4672).** TPC-DI returned on DuckDB with a metric, `TPC_DI_RPS`, and an evidence rule.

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

All three pass 258 of 258 audit tests on DuckDB, and two runs with the same seed give byte-identical files. A cold run at 0.01 took 11.6 seconds and a warm run took 5.3 seconds, on a loaded 10-core Mac with DuckDB and the generate, load and power phases. BenchBox labels every subscale result an unofficial subscale run, not a standard-scale measurement.

## One translator path for every engine

The old TPC-DI SQL reached engines through regular expressions and per-call fallbacks. In #3201 we sent all TPC-DI SQL through `translate_sql_query`, with strict mode raising an error where the old path logged and skipped. In #3261 we deleted the regex rewrites.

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
- Three engines are admitted: DuckDB, DataFusion and ClickHouse Local.
- Organized TPC-DI (sorted, partitioned or clustered output) is unavailable until benchbox-datagen supports it.
- Subscales are samples. Compare them only with other runs at the same sampler version and scale.

## Conclusions

The rebuild took three steps: withdraw what was wrong, rebuild on the official workload, and add checks so the result stays comparable as engines and SQL change. Run TPC-DI on the engines listed above, and open an issue to tell us which engine or organization option you need next.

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
