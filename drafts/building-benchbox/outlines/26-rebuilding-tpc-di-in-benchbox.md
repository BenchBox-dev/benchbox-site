# Outline: Rebuilding TPC-DI in BenchBox

- Series: building-benchbox, post 26. Type: technical-challenge. Target length: 1,100-1,400 words.
- Audience: engineers evaluating data platforms for ETL/data integration and BenchBox users running TPC-DI.
- Thesis: BenchBox v0.6.0 ships a beta TPC-DI data-integration benchmark that runs the real historical load, two incremental updates, and a 258-test automated audit on DuckDB, DataFusion, and ClickHouse Local, backed by Java-free Rust data generation, fast laptop subscales, one SQL translator path, and cross-engine parity CI.
- Scope note: Spend at most 2 sentences on BenchBox's earlier TPC-DI and omit it from the TL;DR and meta description. Focus on what was built and what it is useful for.

## Title

`Rebuilding TPC-DI in BenchBox` (29 characters)

## Sections

1. **What TPC-DI is useful for**
   - Define ETL and `TPC_DI_RPS` (geometric mean combining historical throughput with the lower incremental throughput, using a 1,800-second denominator floor per update) across CSV, fixed-width FinWire, and XML inputs, 8 dimension tables (`DimTrade` included, SCD Type 1/2 history), 4 `Fact*` tables + `Financial`, and two incremental batches.
   - Automated correctness verification (258/258 audit tests, 3,600 s update cap, visibility evidence, intact staging manifest).
   - Apples-to-apples cross-engine ETL comparison (DuckDB, DataFusion, ClickHouse Local).
   - Brief 1-sentence mention of replacing the earlier Python synthetic read-only workload (never claim BenchBox previously shipped Java DIGen).
2. **What BenchBox built in v0.6.0**
   - Full specification workload (batch 1 historical load, batches 2 and 3 incremental updates, visibility checks, shipped appendix audit SQL with recorded dialect adaptations, standard scales 3/5/10/100).
   - Native Rust data generation (`benchbox-datagen>=0.4.5,<0.5`) matching official Java-8 DIGen digests (SF 3/5/10/100 in `benchbox-datagen`, SF 3/5 pinned in BenchBox core) without requiring Java.
   - Deterministic subscales (`0.01`, `0.1`, `1`) via Python downsampling of native SF 3 (seeded customer sample before retaining tax-rate and rare-case rows), with row-count table.
3. **Three admitted engines, one SQL translator**
   - DuckDB, DataFusion, and ClickHouse Local admission criteria (SF 0.01 export equality and broken-warehouse fault tests, SF 3 258-test audit within two hours with DuckDB warehouse equality and visibility evidence, and SF 3/5 original-vs-adapted audit-modification outcome agreement on DuckDB).
   - Strict `translate_sql_query` path with shipped `benchbox-sqlglot` AST rewrites (`exact_decimal_quotients` across all three engines and `update_to_rebuild` on DataFusion/ClickHouse Local).
4. **Built-in trust guardrails**
   - Cross-engine CI comparing warehouse exports table for table at SF 0.01.
   - Executed audit SQL digest evidence added in result schema 2.14 alongside ETL digests.
   - Explicit errors instead of silent fallbacks (organized TPC-DI error example).
5. **Run it yourself**
   - Copy-paste CLI commands with engine extras (`benchbox[duckdb]`, `benchbox[datafusion]`, `benchbox[clickhouse-local]`) for SF 0.01 and SF 3, noting DuckDB's `webbed` XML extension (`allow_third_party_extensions=true`) vs BenchBox's built-in XML reader on DataFusion and ClickHouse Local, using `--platform clickhouse-local`.
6. **Scope and what comes next**
   - Beta status, non-audited TPC disclaimer, admitted engines, data-organization limit, subscale comparison rule, and concise admission criteria for additional engines.
7. **Upstream sources and acknowledgements**
   - Official TPC-DI specification and DIGen reference, `shannon-barrow/databricks-tpc-di` (MIT), `djouallah/tpcdi` (MIT), and `abroniewski/TPC-DI-MS-SQL-Benchmark` (shipped TPC appendix SQL, copyright TPC).
