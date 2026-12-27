# Publication Schedule

> The BenchBox blog publication queue: one row per unpublished
> actionable article.
> **Last updated:** 2026-12-26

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

2027 editorial cadence buckets:
- **2027 Q1 (Active / Post-0.6.0):** Near-ready BenchBox engineering and methodology drafts synced with `v0.6.0+`.
- **2027 Q1 (Rework & Re-measure):** Drafts needing fresh local `v0.6.0` measurements, Explorer rework, or the core Polars 2.2.0 matrix.
- **2027 Q2 (Cloud Cost & Free Trials):** Time-sensitive vendor cost-control and free-trial drafts; require live pricing verification right before publication.
- **2027 Review (Withheld):** Withheld drafts kept for 2027 schedule or v0.6.1 measurement review.

| Article | Source | Priority | 2027 window | Owner | Next action | Facts verified | Blockers / notes |
| ------- | ------ | -------- | ----------- | ----- | ----------- | -------------- | ---------------- |
| BenchBox in action: when the same query needs different code | [Draft](benchbox-in-action/drafts/06-platform-specific-optimization-patterns.md) | High | 2027 Q1 - Active | Joe / author | Sync Q21 PR history (#4196/#4200/#4264), add verified chart, then set publication date | 2026-11-20 | Remeasured on an idle machine 2026-11-19 and 2026-11-20, including the complete DataFrame queries on BenchBox 0.5.0 and 0.5.1; see [evidence](benchbox-in-action/research/multi-warehouse-patterns-remeasured-2026-11-11.md). Carries `requires_release: 0.5.1` |
| Benchmarking vector search: recall, latency, and scale | [Draft](benchbox-in-action/drafts/08-duckdb-vector-recall-latency.md) | Medium | 2027 Q1 - Active | Joe / author | Wait for the first BenchBox release after 0.6.0; confirm `requires_release` (`0.6.1` vs `0.7.0`), update for PR #5317 `hnsw_settings` and 1M caveats, run on released wheel, then set publication date | 2026-12-23 | `benchbox-in-action` post 8. Carries `requires_release: 0.6.1`; needs 100-probe recall and setup time from core PR #5225. Numbers come from `docs/benchmarks/vector-search.md` on `next` (synthetic data, default index settings, one machine). See the [outline](benchbox-in-action/outlines/08-duckdb-vector-recall-latency.md). |
| LIMIT Is Not Sampling: What You Save and What You Lose | [Draft](benchbox-in-action/drafts/11-limit-is-not-sampling.md) | Medium | 2027 Q1 - Active | Joe / author | Set publication date when a release containing both #5152 and #5241 ships; confirm `requires_release` | 2026-12-23 | `benchbox-in-action` post 11. Carries `requires_release: 0.6.1`; aligned with `benchbox-site#454` (`3f1a42de`), core PR #5152 (`c4f185a9`), and site PR #444 (`60f8f4fb`). Six local engines measured (2026-12-20); One BigQuery billing result measured 2026-12-23; Snowflake checked offline only. Links to post 12: remove the link if this goes out first. See [outline](benchbox-in-action/outlines/11-limit-is-not-sampling.md) and [research](benchbox-in-action/research/sampling-methods-comparison-2026-12-21.md). |
| Two Top 100 Queries, One Operator, 24 Times the Reading | [Draft](benchbox-in-action/drafts/12-two-top-100-queries.md) | Medium | 2027 Q1 - Active | Joe / author | Set publication date after post 11 is live | 2026-12-23 | `benchbox-in-action` post 12. Carries `requires_release: 0.6.1`; needs a release containing both #5152 and #5241. DuckDB rows read reproduced on core `c3155348`; BigQuery billing measured 2026-12-23. See [outline](benchbox-in-action/outlines/12-two-top-100-queries.md). |
| Three memory checks that measured the wrong thing | [Draft](building-benchbox/drafts/23-memory-checks-that-measured-the-wrong-thing.md) | Medium | 2027 Q1 - Active | Joe / author | Credit `tree_footprint_bytes` (11 GiB stop) as Changed, scope Nov spill, and publish after Polars 2.x study | - | Split from the Polars 2.x upgrade post; publish after it so this post can link to it. Evidence lives in `drafts/platform-deep-dives/research/` |
| Polars 2.x is up to 2x faster. Should you upgrade? | [Draft](platform-deep-dives/drafts/polars-2-version-matrix.md) | Medium | 2027 Q1 - Rework | Joe / author | Run core Polars 2.2.0 SF 10 matrix (`pvm-current-22-qualify-and-measure`), then finalize held PR #340 | 2026-11-21 | Publication withheld. PR #340 stays held on core `pvm-current-22-qualify-and-measure` so one post covers Polars 1.44 through 2.2.0. Time-sensitive: Polars issues #30608 and #30981 remain open; verify before publishing. Evidence lives in `drafts/platform-deep-dives/research/` |
| How the Results Explorer qualifies comparisons | [Draft](building-benchbox/drafts/17-results-explorer-qualifies-comparisons.md) | Medium | 2027 Q1 - Rework | Joe / author | Rework around current Explorer comparison-qualification design with fresh screenshots, then review hold with Joe | - | Publication withheld |
| Table formats for benchmarking: what we learned | [Draft](table-formats/drafts/00-table-formats-what-we-learned.md) | Medium | 2027 Q1 - Rework | Joe / author | Re-measure locally on BenchBox v0.6.0 / DuckDB 2.0.1, fix CLI commands, add chart, and set publication date | - | Cloud benchmarks for Delta/Iceberg pending (see Backlog) |
| Parquet basics | [Draft](table-formats/drafts/01-parquet-basics.md) | Medium | 2027 Q1 - Rework | Joe / author | Re-measure locally on BenchBox v0.6.0 / DuckDB 2.0.1, fix CLI commands and 122,880 row-group default, add chart | - | Shared SF 1 measurement dataset with `00-table-formats-what-we-learned.md` |
| SCD Type 2: declarative CDC vs portable SQL MERGE | [Draft](platform-deep-dives/drafts/apply-changes-into-vs-standard-sql.md) | Medium | 2027 Q1 - Rework | Joe / author | Remove stale DuckDB MERGE-skip claim, re-measure on BenchBox v0.6.0 / DuckDB 2.0.1, verify Databricks doc links | - | Evidence lives in `drafts/platform-deep-dives/research/`; verify claims against it |
| Cloud cost controls series intro | [Draft](cloud-cost-controls/drafts/00-series-intro.md) | Medium | 2027 Q2 - Cloud & Trials | Joe / author | Fix CLI flags, cross-platform table, and frontmatter; review before 2027 series launch | - | - |
| AWS cost controls for analytics benchmarks | [Draft](cloud-cost-controls/drafts/01-aws-cost-controls-analytics-benchmarks.md) | Medium | 2027 Q2 - Cloud & Trials | Joe / author | Remediate CLI/pricing bugs, add `hold:`, and verify live vendor pricing right before 2027 publication | never | Time-sensitive: cloud prices change; verify before publish |
| GCP cost controls for BigQuery benchmarking | [Draft](cloud-cost-controls/drafts/02-gcp-bigquery-cost-controls.md) | Medium | 2027 Q2 - Cloud & Trials | Joe / author | Remediate SQL/CLI bugs, add `hold:`, and verify live vendor pricing right before 2027 publication | never | Time-sensitive: cloud prices change; verify before publish |
| Snowflake credit controls for testing | [Draft](cloud-cost-controls/drafts/03-snowflake-credit-controls.md) | Medium | 2027 Q2 - Cloud & Trials | Joe / author | Remediate monitor/Budgets notes, add `hold:`, and verify live vendor pricing right before 2027 publication | never | Time-sensitive: cloud prices change; verify before publish |
| Databricks cost controls for benchmarking | [Draft](cloud-cost-controls/drafts/04-databricks-cost-controls.md) | Medium | 2027 Q2 - Cloud & Trials | Joe / author | Fix $/DBU table and frontmatter, add `hold:`, and verify live vendor pricing right before 2027 publication | never | Time-sensitive: cloud prices change; verify before publish |
| Azure Synapse and Fabric cost controls | [Draft](cloud-cost-controls/drafts/05-azure-synapse-fabric-cost-controls.md) | Medium | 2027 Q2 - Cloud & Trials | Joe / author | Fix Synapse hourly rounding and `az` CLI flags, add `hold:`, and verify live vendor pricing right before 2027 publication | never | Time-sensitive: cloud prices change; verify before publish |
| The AWS Free Tier trap | [Draft](cloud-cost-controls/drafts/06-aws-free-tier-trap.md) | Medium | 2027 Q2 - Cloud & Trials | Joe / author | Rewrite around AWS $200 / 6-month Free plan and Organizations rules, add `hold:`, verify before 2027 publication | never | Time-sensitive: cloud prices change; verify before publish. Held 2026-12-20: AWS Free Tier is now up to $200 credits over 6 months, which breaks the draft's 12-month premise; an author note at the top of the draft says what changed and the argument is not reworked |
| Free trials intro: a benchmarker's guide | [Draft](free-trial-benchmarking/drafts/00-series-intro.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Strip fabricated claims, align v0.6.0 CLI/MCP, add `hold:`, and verify live vendor terms before 2027 publication | never | Time-sensitive: trial terms change; verify before publish. Held 2026-12-20: intro table corrected 2026-12-20 to the vendor pages (Databricks credits valid 28 days, Athena AWS credits up to $200 over 6 months, MotherDuck 10 Pulse hours per month); the other rows' figures are still unverified |
| Free trial benchmarking: Snowflake | [Draft](free-trial-benchmarking/drafts/01-snowflake.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Strip fabricated timings, align v0.6.0 CLI/MCP, add `hold:`, verify terms and run real benchmarks before 2027 publication | never | Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: Databricks | [Draft](free-trial-benchmarking/drafts/02-databricks.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Strip fabricated timings, align v0.6.0 CLI/MCP, add `hold:`, verify terms and run real benchmarks before 2027 publication | never | Time-sensitive: trial terms change; verify before publish. Held 2026-12-20: corrected to credits valid 28 days, the 50 DBU/hr personal-email limit and the post-trial behaviour per docs.databricks.com; the $400 amount is confirmed but DBU rates, estimates and the no-card claim are not verified |
| Free trial benchmarking: BigQuery | [Draft](free-trial-benchmarking/drafts/03-bigquery.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Strip fabricated timings and bad scan math, align v0.6.0 CLI/MCP, add `hold:`, verify terms before 2027 publication | never | Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: MotherDuck | [Draft](free-trial-benchmarking/drafts/04-motherduck.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Strip fabricated timings and raw TODO prose, align v0.6.0/DuckDB >=1.5, add `hold:`, verify terms before 2027 publication | never | Time-sensitive: trial terms change; verify before publish. Held 2026-12-20: corrected to the 7-day Business trial, Lite plan with 10 Pulse hours, Business at $250 per org per month, and six AWS plus two Azure regions; the CU-hour run estimates, the storage-limit query blocking and what happens after the trial are not verified |
| Free trial benchmarking: Redshift Serverless | [Draft](free-trial-benchmarking/drafts/05-redshift-serverless.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Strip fabricated timings, align v0.6.0 CLI/MCP, add `hold:`, verify terms and run real benchmarks before 2027 publication | never | Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: Starburst Galaxy | [Draft](free-trial-benchmarking/drafts/06-starburst-galaxy.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Strip fabricated timings and unverified credit math, align v0.6.0 CLI/MCP, add `hold:`, verify terms before 2027 publication | never | Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: ClickHouse Cloud | [Draft](free-trial-benchmarking/drafts/07-clickhouse-cloud.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Strip fabricated timings, fix `clickhouse-cloud` selector/extra, add `hold:`, verify terms before 2027 publication | never | Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: Microsoft Fabric | [Draft](free-trial-benchmarking/drafts/08-microsoft-fabric.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Strip fabricated timings, fix `--platform-option` setup, add `hold:`, verify terms before 2027 publication | never | Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: Firebolt | [Draft](free-trial-benchmarking/drafts/09-firebolt.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Strip fabricated timings, fix `firebolt:cloud` selector/env vars, add `hold:`, verify terms before 2027 publication | never | Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: Athena | [Draft](free-trial-benchmarking/drafts/10-athena.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Strip fabricated timings and MB/TB math errors, fix `--output` flag, add `hold:`, verify terms before 2027 publication | never | Time-sensitive: trial terms change; verify before publish. Held 2026-12-20: corrected to up to $200 credits over 6 months per aws.amazon.com/free; the run-count table is recomputed from $200; the Free plan's service limits and other figures are not verified |
| Parquet VARIANT benchmark, built on Ramona C. Truta's study | [Draft](building-benchbox/drafts/28-parquet-variant-benchmark.md) | Low | 2027 Review - Withheld | Joe / author | Capture real SF 1+ measurements on DuckDB (and optional Spark 4/DataFusion), rewrite around findings, and release hold for v0.6.1 | 2026-12-18 | Publication withheld; targeted for v0.6.1. Time-sensitive: carries `requires_release: 0.6.1`. Core PR 5073 and site PR 384 merged (experimental in 0.6.0). Not reviewed or endorsed by Ramona C. Truta. Outline: [outline](building-benchbox/outlines/28-parquet-variant-benchmark.md) |
| What we built on top of SQLGlot | [Draft](building-benchbox/drafts/11-what-we-built-on-top-of-sqlglot.md) | Low | 2027 Review - Withheld | Joe / author | Review in 2027 whether to reframe around `benchbox-sqlglot` or retire | - | Publication withheld for 2027 editorial review; pre-v0.5.0 upstream SQLGlot framing predates published Post 20 |
| DuckDB architecture claim notes | [Claim notes](platform-deep-dives/drafts/duckdb-architecture.md) | Low | 2027 Review - Withheld | Joe / author | Review in 2027 whether to shape into a post draft or move to research notes | - | Publication withheld for 2027 editorial review; supporting claim notes only; evidence in [verification notes](platform-deep-dives/research/duckdb-architecture-verification-2026-02-20.md) |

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
| Vector search on DuckDB and PostgreSQL | [Outline](benchbox-in-action/outlines/02-vector-search-recall-latency.md) | Outlined; recall comparison covers DuckDB and pgvector, other engines as exact search only; waits on the first release after 0.6.0 and new runs before drafting |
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
