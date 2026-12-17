# Outline: BenchBox stops guessing about benchmark data

- Series: building-benchbox, post 24. Type: technical-challenge. Length: 1,200-1,600 words.
- Audience: BenchBox users who publish or compare TPC-DI and Vector Search results, and readers who build benchmark tooling.
- Thesis: a benchmark result is only comparable if the generator and the SQL behind it are the ones the reader expects. BenchBox now fails by name instead of switching generators, drops the second generator for TPC-DI and Vector Search, and guards the TPC-DI SQL with digest history and a cross-engine check.
- Source of claims: the blog brief (PRs #5093, #5094, #5095, #5097, #5032, #5102, benchbox-sqlglot #252/#253, benchbox-site#391, branch feat/remove-legacy-digen). Verified against PR state and diffs on 2026-12-17.

## Title options (under 60 characters)

1. BenchBox stops guessing about benchmark data (45)
2. When a benchmark run quietly switches generators (49)
3. Fail by name: no more silent generator fallbacks (49)

Pick 1 for the draft.

## Hook: the inspiration

A run asked for TPC-DI with sorted or partitioned output, or Vector Search at 70,000 dimensions. The native generator (benchbox-datagen, a Rust wheel) could not honour the option, so BenchBox used the legacy generator and recorded that. Nothing broke, and a reader could still end up comparing two runs made by different generators. Example: the one-line error a user sees now.

## Sections and one concrete example each

1. **The problem: a fallback is a decision the user did not make.** Example: TPC-DI with organization options and Vector Search above 65,536 dimensions used to land on the legacy generator.
2. **What happens now (#5094).** Example: the TPC-DI error text, the Vector Search refusal naming 0.5.1, and the loader-bound legacy backend that review found slipping past the check. Old legacy results still load and validate.
3. **Why remove the legacy generators.** Example: DIGen needs Java and a TPC tools archive; the archive's hashes join a copy guard so the files cannot return. Last releases: 0.5.1 (Vector Search), 0.6.0rc1 (DIGen). Branch state: lands in 0.6.0 final.
4. **Guarding the TPC-DI SQL (#5093, #5097).** Example: accepted-digest history (SHA-256 of the ETL and audit SQL per engine, appended not replaced), and the cross-engine CI job at SF0.01 on DataFusion and ClickHouse Local, compared table by table with DuckDB.
5. **Adding engines without hand-patched SQL (#5102, fork #252/#253).** Example: `TO_CHAR(d, 'YYYYMMDD')` on CedarDB, with the real before and after from `strftime_to_date_parts`. Table of four more rejections and their named rewrites. Rule: gaps become named rewrites in the fork.
6. **Release gate (#5095).** One short paragraph: the canary gate names and links the runs it refuses, with the dispatch command.
7. **What to do and what is still open.** Commands: `benchbox datagen --datagen-backend native`. Open: wider vectors, adoption of the rewrites (BenchBox 0.6.0 stays on SQLGlot 30.40.0.7), more engines. TPC-DI results are not audited TPC results.

## Facts to keep exact

Result schema 2.14; benchbox-datagen 0.4.4 in rc1 and 0.4.5 in 0.6.0 final; SQLGlot 30.40.0.7 in 0.6.0; fork release 30.40.0.8; DataFusion and ClickHouse Local are "admitted" for TPC-DI; no "supported" or "qualified".

## Not in the post

Tracker IDs, agent sessions, review-bot details, CI queue anecdotes.
