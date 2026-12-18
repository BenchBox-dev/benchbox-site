# Outline: Rebuilding TPC-DI in BenchBox

- Series: building-benchbox, post 26. Type: technical-challenge. Target length: 1,100-1,400 words.
- Audience: engineers evaluating data platforms for ETL/data integration and BenchBox users running TPC-DI.
- Thesis: BenchBox v0.6.0 ships a beta TPC-DI data-integration benchmark that runs the real historical load, two incremental updates, and a 258-test automated audit on DuckDB, DataFusion, and ClickHouse Local, backed by Java-free Rust data generation, fast laptop subscales, one SQL translator path, and cross-engine parity CI.
- Scope note: Spend at most 2 sentences on BenchBox's earlier TPC-DI and omit it from the TL;DR and meta description. Focus on what was built and what it is useful for.

## Title

`Rebuilding TPC-DI in BenchBox` (29 characters)

## Sections

1. **What TPC-DI is useful for**
   - Real ETL throughput (`TPC_DI_RPS`) across CSV, fixed-width FinWire, and XML inputs, SCD Type 1/2 dimensions, fact foreign keys, and two incremental batches.
   - Automated correctness verification (258/258 audit tests, 3,600 s update cap, visibility evidence, intact staging manifest).
   - Apples-to-apples cross-engine ETL comparison (DuckDB, DataFusion, ClickHouse Local).
   - Brief 1-sentence mention of replacing the earlier synthetic read-only version.
2. **What BenchBox built in v0.6.0**
   - Full specification workload (batch 1 historical load, batches 2 and 3 incremental updates, visibility checks, unmodified appendix audit SQL, standard scales 3/5/10/100).
   - Native Rust data generation (`benchbox-datagen>=0.4.5,<0.5`) verified against DIGen at SF 10, eliminating Java 8.
   - Deterministic subscales (`0.01`, `0.1`, `1`) with row-count table and laptop check timings.
3. **Three admitted engines, one SQL translator**
   - DuckDB, DataFusion, and ClickHouse Local admission criteria (SF 0.01 export equality, SF 3 258-test audit within two hours, fault-sensitivity checks).
   - Strict `translate_sql_query` path with named `benchbox-sqlglot` AST rewrites (`strftime_to_date_parts` example).
4. **Built-in trust guardrails**
   - Cross-engine CI comparing warehouse exports table for table.
   - Accepted SQL digest history in result schema 2.14.
   - Explicit errors instead of silent fallbacks (organized TPC-DI error example).
5. **Run it yourself**
   - Copy-paste CLI commands for SF 0.01 and SF 3 on DuckDB (noting `allow_third_party_extensions=true`), plus DataFusion and ClickHouse Local.
6. **Scope and what comes next**
   - Beta status, non-audited TPC disclaimer, admitted engines, data-organization limit, subscale comparison rule, and upcoming SQL/DataFrame engine roadmap.
7. **Upstream sources and acknowledgements**
   - Official TPC-DI specification and DIGen reference, `shannon-barrow/databricks-tpc-di` (MIT), `djouallah/tpcdi` (MIT), and `abroniewski/TPC-DI-MS-SQL-Benchmark` (unmodified TPC appendix SQL).
