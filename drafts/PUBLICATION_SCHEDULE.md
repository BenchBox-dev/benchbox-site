# Publication Schedule

> The BenchBox blog publication queue: one row per unpublished
> actionable article.
> **Last updated:** 2026-12-21

## How this queue works

- Each row links the one real source file for the article. There is
  one maintained copy: draft in `drafts/`, moved to `blog/` on its
  publication branch (see `PUBLISHING.md`).
- **Owner:** Joe owns priority, merge, and release. The author owns
  preparation. No owner commitments beyond that are recorded here.
- **Priority:** Joe sets it. No readiness is claimed: the next action
  is the work still owed, not a readiness verdict.
- A publication branch may carry a candidate in `blog/` while it
  awaits review. `blog/` on `main` is release-authorized.
- **Facts verified:** `-` for rows with no time-sensitive facts. For
  rows noted as time-sensitive, `never` or the `YYYY-MM-DD` date the
  author last checked the figures against current vendor terms. Set
  the date by hand during the editorial check. `npm run lint:blog`
  warns when a date is older than 45 days or still `never`; it does
  not fail on staleness.
- **Withheld:** a row marked `Publication withheld` must have a
  `hold:` field in its draft front matter, and a draft with `hold:`
  must have that row. The converter rejects `hold:` under `blog/`,
  so a withheld draft cannot ship by a plain move. Remove the field
  only when Joe releases the article.
- Published history lives in the site archive (`blog/` index,
  archive, tag and author pages, Atom feed), not in this file.
- Outlines and ideas worth keeping are listed under Backlog, not in
  the queue.

---

## Upcoming queue

| Article | Source | Priority | Owner | Next action | Facts verified | Blockers / notes |
| ------- | ------ | -------- | ----- | ----------- | ------------- | ---------------- |
| Moving BenchBox data and query generation to Rust | [Draft](building-benchbox/drafts/25-moving-generation-to-benchbox-datagen.md) | High | Joe / author | Verify install/CLI examples against published v0.6.0 wheel, then set publication date | 2026-12-19 | `building-benchbox` post 25. Carries `requires_release: 0.6.0`; workflow-first framing, separated CLI vs standalone Parquet paths, wheel-versioned timings, output-contract pinning (`>=0.4.5,<0.5`) |
| Rebuilding TPC-DI in BenchBox | [Draft](building-benchbox/drafts/26-rebuilding-tpc-di-in-benchbox.md) | High | Joe / author | Verify DuckDB/DataFusion/ClickHouse Local subscale commands on published v0.6.0 wheel, then set publication date | 2026-12-19 | `building-benchbox` post 26. Carries `requires_release: 0.6.0`; `TPC_DI_RPS` definition, `exact_decimal_quotients` rewrite, core vs library digest scopes, SF 0.01 fault vs SF 3/5 qualification, upstream credits |
| Reading query plans alongside benchmark results | [Draft](building-benchbox/drafts/27-publishing-query-plans-with-benchmark-results.md) | High | Joe / author | Verify capture/compare/history workflow on published v0.6.0 wheel, then set publication date | 2026-12-19 | `building-benchbox` post 27. Requires BenchBox 0.6.0; continuous `Q5` workflow using real published DuckDB plan tree, `BENCHBOX_PLAN_HISTORY_DIR` setup, logical vs physical fingerprint bounds |
| Benchmarking vector search: recall, latency, and scale | [Draft](benchbox-in-action/drafts/08-duckdb-vector-recall-latency.md) | Medium | Joe / author | Optional: refresh the documented 0.4.2 trace on published v0.6.0 wheel; set publication date | 2026-12-19 | `benchbox-in-action` post 8. Requires BenchBox 0.6.0; HNSW defined up front, 0.4.2 historical trace warning adjacent to command, absent `benchmark.vector_search` disclosure |
| Did the database drop the weaker WHERE filter? | [Draft](benchbox-in-action/drafts/09-where-filter-simplification.md) | Medium | Joe / author | Set publication date when v0.6.0 publishes | 2026-12-19 | `benchbox-in-action` post 9. Requires BenchBox 0.6.0; non-causal separate-profile interpretation, two ABBA rounds (4 samples per form). See the [outline](benchbox-in-action/outlines/09-where-filter-simplification.md). |
| Validating data platforms in CI/CD with BenchBox | [Draft](benchbox-in-action/drafts/10-ci-cd-data-platform-validation.md) | High | Joe / author | Exercise workflow against published v0.6.0 wheel, then set publication date | 2026-12-19 | `benchbox-in-action` post 10. Requires BenchBox 0.6.0; companion-safe result selection, exit 3 missing/failed baseline queries, baseline bootstrap guide, calibrated `7ms`/`82ms` floors. See the [outline](benchbox-in-action/outlines/10-ci-cd-data-platform-validation.md). |
| LIMIT Is Not Sampling: What You Save and What You Lose | [Draft](benchbox-in-action/drafts/11-limit-is-not-sampling.md) | Medium | Joe / author | Set publication date when the release containing PR #5152 ships; confirm `requires_release` (`0.6.1` vs `0.7.0`) | 2026-12-21 | `benchbox-in-action` post 11. Carries `requires_release: 0.6.1`; core PR #5152 (`c4f185a9`) and site PR #444 (`60f8f4fb`) merged after 0.6.0. Six local engines measured (2026-12-20); BigQuery and Snowflake validated offline only (vendor docs checked 2026-12-21). See [outline](benchbox-in-action/outlines/11-limit-is-not-sampling.md) and [research](benchbox-in-action/research/sampling-methods-comparison-2026-12-21.md). |
| BenchBox in action: when the same query needs different code | [Draft](benchbox-in-action/drafts/06-platform-specific-optimization-patterns.md) | High | Joe / author | Editorial check done 2026-12-17 (heading, length and post number kept; meta description now says 39 of 40 tests). Held in drafts until the owner sets a publication date | 2026-11-20 | Remeasured on an idle machine 2026-11-19 and 2026-11-20, including the complete DataFrame queries on BenchBox 0.5.0 and 0.5.1; see [evidence](benchbox-in-action/research/multi-warehouse-patterns-remeasured-2026-11-11.md). Carries `requires_release: 0.5.1` |
| How the Results Explorer qualifies comparisons | [Draft](building-benchbox/drafts/17-results-explorer-qualifies-comparisons.md) | Medium | Joe / author | Resolve hold with Joe, then editorial check | - | Publication withheld |
| Parquet VARIANT benchmark, built on Ramona C. Truta's study | [Draft](building-benchbox/drafts/28-parquet-variant-benchmark.md) | Low | Joe / author | Capture real SF 1+ measurements on DuckDB (and optional Spark 4/DataFusion), rewrite around findings, and release hold for v0.6.1 | 2026-12-18 | Publication withheld; targeted for v0.6.1. Time-sensitive: carries `requires_release: 0.6.1`. Core PR 5073 and site PR 384 merged (experimental in 0.6.0). Not reviewed or endorsed by Ramona C. Truta. Outline: [outline](building-benchbox/outlines/28-parquet-variant-benchmark.md) |
| Free trials intro: a benchmarker's guide | [Draft](free-trial-benchmarking/drafts/00-series-intro.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: trial terms change; verify before publish. Held 2026-12-20: intro table corrected 2026-12-20 to the vendor pages (Databricks credits valid 28 days, Athena AWS credits up to $200 over 6 months, MotherDuck 10 Pulse hours per month); the other rows' figures are still unverified |
| Free trial benchmarking: Snowflake | [Draft](free-trial-benchmarking/drafts/01-snowflake.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: Databricks | [Draft](free-trial-benchmarking/drafts/02-databricks.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: trial terms change; verify before publish. Held 2026-12-20: corrected to credits valid 28 days, the 50 DBU/hr personal-email limit and the post-trial behaviour per docs.databricks.com; the $400 amount is confirmed but DBU rates, estimates and the no-card claim are not verified |
| Free trial benchmarking: BigQuery | [Draft](free-trial-benchmarking/drafts/03-bigquery.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: MotherDuck | [Draft](free-trial-benchmarking/drafts/04-motherduck.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: trial terms change; verify before publish. Held 2026-12-20: corrected to the 7-day Business trial, Lite plan with 10 Pulse hours, Business at $250 per org per month, and six AWS plus two Azure regions; the CU-hour run estimates, the storage-limit query blocking and what happens after the trial are not verified |
| Free trial benchmarking: Redshift Serverless | [Draft](free-trial-benchmarking/drafts/05-redshift-serverless.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: Starburst Galaxy | [Draft](free-trial-benchmarking/drafts/06-starburst-galaxy.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: ClickHouse Cloud | [Draft](free-trial-benchmarking/drafts/07-clickhouse-cloud.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: Microsoft Fabric | [Draft](free-trial-benchmarking/drafts/08-microsoft-fabric.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: Firebolt | [Draft](free-trial-benchmarking/drafts/09-firebolt.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: Athena | [Draft](free-trial-benchmarking/drafts/10-athena.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: trial terms change; verify before publish. Held 2026-12-20: corrected to up to $200 credits over 6 months per aws.amazon.com/free; the run-count table is recomputed from $200; the Free plan's service limits and other figures are not verified |
| Cloud cost controls series intro | [Draft](cloud-cost-controls/drafts/00-series-intro.md) | Medium | Joe / author | Human editorial check and review | - | - |
| AWS cost controls for analytics benchmarks | [Draft](cloud-cost-controls/drafts/01-aws-cost-controls-analytics-benchmarks.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: cloud prices change; verify before publish |
| GCP cost controls for BigQuery benchmarking | [Draft](cloud-cost-controls/drafts/02-gcp-bigquery-cost-controls.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: cloud prices change; verify before publish |
| Snowflake credit controls for testing | [Draft](cloud-cost-controls/drafts/03-snowflake-credit-controls.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: cloud prices change; verify before publish |
| Databricks cost controls for benchmarking | [Draft](cloud-cost-controls/drafts/04-databricks-cost-controls.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: cloud prices change; verify before publish |
| Azure Synapse and Fabric cost controls | [Draft](cloud-cost-controls/drafts/05-azure-synapse-fabric-cost-controls.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: cloud prices change; verify before publish |
| The AWS Free Tier trap | [Draft](cloud-cost-controls/drafts/06-aws-free-tier-trap.md) | Medium | Joe / author | Human editorial check and review | never | Time-sensitive: cloud prices change; verify before publish. Held 2026-12-20: AWS Free Tier is now up to $200 credits over 6 months, which breaks the draft's 12-month premise; an author note at the top of the draft says what changed and the argument is not reworked |
| Table formats for benchmarking: what we learned | [Draft](table-formats/drafts/00-table-formats-what-we-learned.md) | Low | Joe / author | Human editorial check and review; set publication date | - | Cloud benchmarks for Delta/Iceberg pending (see Backlog) |
| Parquet basics | [Draft](table-formats/drafts/01-parquet-basics.md) | Low | Joe / author | Human editorial check and review; set publication date | - | - |
| What we built on top of SQLGlot | [Draft](building-benchbox/drafts/11-what-we-built-on-top-of-sqlglot.md) | Unset (Joe) | Joe / author | Human editorial check and review | - | - |
| SCD Type 2: declarative CDC vs portable SQL MERGE | [Draft](platform-deep-dives/drafts/apply-changes-into-vs-standard-sql.md) | Unset (Joe) | Joe / author | Human editorial check and review | - | Evidence lives in `drafts/platform-deep-dives/research/`; verify claims against it |
| DuckDB architecture claim notes | [Claim notes](platform-deep-dives/drafts/duckdb-architecture.md) | Unset (Joe) | Joe / author | Shape into a post draft or attach to its post; human editorial check | - | Supporting note, not a post draft; corrects an "under 10 seconds" TPC-H SF10 claim with measured M4 wall times; evidence in [verification notes](platform-deep-dives/research/duckdb-architecture-verification-2026-02-20.md) |
| Polars 2.x is up to 2x faster. Should you upgrade? | [Draft](platform-deep-dives/drafts/polars-2-version-matrix.md) | Unset (Joe) | Joe / author | Human editorial check and review; set publication date | 2026-11-21 | Time-sensitive: a Polars release after 2.1.0 dates the post and may change the query 4 memory result; Polars issues #30608 and #30981 were open on 2026-11-21. Evidence lives in `drafts/platform-deep-dives/research/`; verify claims against it |
| Three memory checks that measured the wrong thing | [Draft](building-benchbox/drafts/23-memory-checks-that-measured-the-wrong-thing.md) | Unset (Joe) | Joe / author | Human editorial check and review; set publication date | - | Split from the Polars 2.x upgrade post; publish after it so this post can link to it. Evidence lives in `drafts/platform-deep-dives/research/` |

---

## Backlog (outlines and ideas worth keeping)

Outlines and ideas worth keeping; no draft exists yet. Kept for their
planning value, not queued for publication.

| Idea | Source | Notes |
| ---- | ------ | ----- |
| Delta Lake with BenchBox | [Outline](table-formats/outlines/02-delta-lake.md) | Local SF1 storage measured (305 MB); Databricks/Spark cloud benchmarks pending |
| Apache Iceberg with BenchBox | [Outline](table-formats/outlines/03-iceberg.md) | Local SF1 measured via pyiceberg SQLite catalog; cross-engine comparisons need a shared catalog |
| Vortex with BenchBox | [Outline](table-formats/outlines/04-vortex.md) | Local SF1 measured (274 MB) via DuckDB vortex extension |
| DuckLake: DuckDB-native ACID | Table formats idea, no file | Local SF1 storage measured (309 MB); DuckDB-native ACID benchmark planning |
| Vector search across six engines | [Outline](benchbox-in-action/outlines/02-vector-search-recall-latency.md) | Outlined; claims corrected to v0.6.0; waits on per-engine proof before drafting |
| Discovering the SQL vs DataFrame optimization gap | BenchBox in action idea, no draft | Research notes in series plan; 9.4x gap reveals decorrelation architecture |
| Rewriting TPC-DS Q10 and Q35 for ClickHouse | [Outline](platform-deep-dives/outlines/clickhouse-tpcds-q10-q35-semijoin-rewrites.md) | Plan only; do not draft until the listed experiments run |
| Spark Adaptive Query Execution | [Outline](platform-deep-dives/outlines/spark-adaptive-query-execution.md) | Outlined; BenchBox measurements are future work |
| TPC binary wrangling (building-benchbox idea) | Series plan idea, no file | Cross-platform binary distribution for TPC data generation |
| DataFrame benchmarking: SQL to Polars/Pandas (building-benchbox idea) | Series plan idea, no file | Faithful TPC-H translation challenges |
| Cost controls posts 7-9 ideas (Budget Actions, tool comparison, multi-cloud synthesis) | Series plan ideas, no files | Follow-ups once posts 1-6 publish |
| BenchBox in action ideas (scale-factor rankings, cloud vs embedded cost, tuned vs untuned, DataFrame translation) | Series plan ideas, no files | Methodology findings, drafted as results land |

---

## Notes

- Previously published posts are not listed here; the site archive
  is the record.
- Trial-credit figures, cloud pricing, and platform trial terms go
  stale fast. Every time-sensitive row must be re-verified against
  current vendor terms during its editorial check.
- Any draft that states prices gets a time-sensitive row. Price
  and trial figures in a series plan are planning figures; the
  `Facts verified` column governs when they were last checked.
