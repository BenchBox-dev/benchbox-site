# Outline: Rebuilding TPC-DI in BenchBox

- Series: building-benchbox, post 26. Type: technical-challenge. Length: 1,800-2,300 words.
- Audience: BenchBox users who run or compare TPC-DI, and readers who build benchmark tooling.
- Thesis: BenchBox's first TPC-DI was not TPC-DI, so we withdrew it and rebuilt the benchmark on the official kit. The rebuild then needed three more things to last: native data generation, one translator path with named rewrites, and guardrails (digest history, cross-engine CI, no silent fallbacks).
- Sources: PRs verified with `gh pr view` on 2026-12-17 and the internal docs on origin/develop (tpcdi-platform-qualification.md, tpcdi-duckdb-comparison.md). The brief lists them; the section notes below give the PR per point.
- Date and scope note: TPC-DI is beta in 0.6.0 (registry), reported as experimental in the rc1 notes. Results are not audited TPC results.

## Title options (under 60 characters)

1. Rebuilding TPC-DI in BenchBox (29)
2. We withdrew our TPC-DI results and rebuilt on the official kit (60, too long)
3. From withdrawn results to the official TPC-DI workload (54)

Pick 1.

## Hook: why the old TPC-DI had to go

The old path timed 38 BenchBox-written queries on BenchBox-generated tables. It never ran the specification's historical load, two incremental updates and automated audit. 33 published results rested on it. Example: the validator refusal and the withdrawal reason, in the project's own words.

## Sections and one concrete example each

1. **The old TPC-DI was not TPC-DI.** #4431/#4433 withdrew the 33 results and refused new ones. #4436 made TPC-DI refuse every entry point and removed the 38 queries. #4562 removed the old generator, ETL and metric. #4222/#4307 kept old-generator bundles out of rankings. Example: the exit-2 refusal text.
2. **Rebuilding on the official kit.** #4467 shipped the official tools, licence files and appendix SQL, unmodified. #4538 ran the historical load on DuckDB and decided each run from the official audit. #4566/#4571 added incremental updates, visibility queries and the full audit. #4672 reopened TPC-DI on DuckDB with `TPC_DI_RPS` and the evidence rule. Example: what PASSED now requires (258 of 258 audit tests, both updates within 3,600 s, visibility evidence, unchanged staging) and the label every result carries.
3. **Native data generation, no Java.** DIGen runs only on Java 8 (#4467 evidence). #4690 made benchbox-datagen the default; #4869 let CI generate without Java; #4912 accepted it as verified source evidence. #4874 added subscales 0.01, 0.1 and 1 as deterministic samples of SF3. Example: row-count table for the subscales and the cold and warm run times.
4. **One translator path.** #3201 routed TPC-DI SQL through `translate_sql_query`; #3261 deleted the regex rewrites. Translator gaps become named fork rewrites. Example: `strftime_to_date_parts` before and after (real output).
5. **More engines.** #5032 admitted DataFusion and ClickHouse Local, with SF3 audit passes and a row-for-row match with DuckDB for ClickHouse Local. Example: how admission is decided (SF0.01 export equality, SF3 audit within two hours).
6. **Guardrails so the SQL can evolve.** #5093 digest history (example: DuckDB keeps the ETL digest from before the trade-alert precision fix, and ClickHouse Local does not because the earlier SQL lost trailing zeros there). #5097 cross-engine CI. #5094 fail by name (example: the TPC-DI error text). DIGen removal in 0.6.0 final, 0.6.0rc1 the last release with it. Vector Search legacy removal in one line.
7. **What is next.** #5102 survey (open), 14 named rewrites in fork 30.40.0.8 not yet adopted (BenchBox 0.6.0 on 30.40.0.7), Presto deferred, Polars and pandas planned.
8. **Run it, limitations, conclusion.**

## Facts to keep exact

Result schema 2.14 (2.10 introduced the TPC-DI block, 2.12 the ETL platform); benchbox-datagen >=0.4.5,<0.5 (#5133); SQLGlot 30.40.0.9 in 0.6.0 (#5130; 30.40.0.7 plus ClickHouse GROUP BY ALL fix only, keeping 30.40.0.8 TPC-DI rewrites out); DIGen removed in #5123 (no published release shipped DIGen; legacy refusal names 0.5.1); legacy Vector Search last in 0.5.1; DataFusion and ClickHouse Local "admitted"; no "supported" or "qualified"; "not audited TPC results".

## Not in the post

Tracker IDs, agent sessions, review-bot details, CI queue anecdotes, owner-dialog mechanics.
