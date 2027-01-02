# Publication Schedule

> The BenchBox blog publication queue: one row per unpublished
> actionable article.
> **Last updated:** 2026-12-31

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
| Why one min/max query replaced our platform branch | [Draft](benchbox-in-action/drafts/06-platform-specific-optimization-patterns.md) | High | 2027 Q1 - Active | Joe / author | Ready for publication date and final review | 2026-12-27 | Remeasured on an idle machine 2026-11-19 and 2026-11-20, synced with Q21 PR history (#4196 -> reverted #4200 -> #4264 in v0.6.0) and data chart (`multi_warehouse_patterns.png`); see [evidence](benchbox-in-action/research/multi-warehouse-patterns-remeasured-2026-11-11.md). Carries `requires_release: 0.5.1` |
| Benchmarking vector search: recall, latency, and scale | [Draft](benchbox-in-action/drafts/08-duckdb-vector-recall-latency.md) | Medium | 2027 Q1 - Active | Joe / author | Joe sets a publication date | 2026-12-31 | `benchbox-in-action` post 8. Carries `requires_release: 0.6.1`, which is published and contains core PRs #5225 (100-probe recall and setup time) and #5317 (`platform_optimizations.hnsw_settings`). The post's commands were rerun on the released wheel on 2026-12-31. Synced with `docs/benchmarks/vector-search.md` and `docs/benchmarks/vector-search-tuning.md` (1M upgrade caveats and `vector_width_rows.png`). See the [outline](benchbox-in-action/outlines/08-duckdb-vector-recall-latency.md). |
| LIMIT is not sampling: what you save and what you lose | [Draft](benchbox-in-action/drafts/11-limit-is-not-sampling.md) | Medium | 2027 Q1 - Active | Joe / author | Set publication date when a release containing both #5152 and #5241 ships; confirm `requires_release` and wire published link to post 12 if live | 2026-12-27 | `benchbox-in-action` post 11. Carries `requires_release: 0.6.1`; aligned with `benchbox-site#454` (`3f1a42de`), core PRs #5152 (`c4f185a9`) and #5241 (`c3155348`), and site PR #444 (`60f8f4fb`). Six local engines measured (2026-12-20); one BigQuery billing result measured 2026-12-23; Snowflake checked offline only. See [outline](benchbox-in-action/outlines/11-limit-is-not-sampling.md) and [research](benchbox-in-action/research/sampling-methods-comparison-2026-12-21.md). |
| Two top 100 queries, one operator, 24 times the reading | [Draft](benchbox-in-action/drafts/12-two-top-100-queries.md) | Medium | 2027 Q1 - Active | Joe / author | Set publication date after post 11 is live and wire published link to post 11 | 2026-12-27 | `benchbox-in-action` post 12. Carries `requires_release: 0.6.1`; needs a release containing both #5152 and #5241. DuckDB 2.0.1 53-group scan counts reproduced on core `c3155348` (kept separate from the 49-group DuckDB 1.5.5 `dbgen` note in [provenance](benchbox-in-action/research/topk-row-group-boundaries-2026-12-27.md)); BigQuery billing measured 2026-12-23. See [outline](benchbox-in-action/outlines/12-two-top-100-queries.md). |
| Sort, split or partition: what speeds up queries? | [Draft](benchbox-in-action/drafts/13-sort-split-or-partition.md) | Medium | 2027 Q1 - Active | Joe / author | Joe reviews the draft and sets a date after post 12 is live; then link post 12 | 2027-01-01 | Publication withheld. `benchbox-in-action` post 13. Carries `requires_release: 0.6.1`, which is published. Measured at SF 10 on the released package: [note](benchbox-in-action/research/file-layout-measurements-2027-01-01.md). Outline: [outline](benchbox-in-action/outlines/13-sort-split-or-partition.md) |
| Three memory checks that measured the wrong thing | [Draft](sharing-benchmark-results/drafts/04-memory-checks-that-measured-the-wrong-thing.md) | Medium | 2027 Q1 - Active | Joe / author | Publish after the held Polars 2.x upgrade study so cross-links resolve | 2026-12-27 | Split from the Polars 2.x upgrade study (PR #340 held on core `pvm-current-22-qualify-and-measure`); updated with December `tree_footprint_bytes` (PR #4668) and November spill scope. Evidence lives in `drafts/platform-deep-dives/research/` |
| Polars 2.x is up to 2x faster. Should you upgrade? | [Draft](platform-deep-dives/drafts/polars-2-version-matrix.md) | Medium | 2027 Q1 - Rework | Joe / author | Run core Polars 2.2.0 SF 10 matrix (`pvm-current-22-qualify-and-measure`), then finalize held PR #340 | 2026-11-21 | Publication withheld. PR #340 stays held on core `pvm-current-22-qualify-and-measure` so one post covers Polars 1.44 through 2.2.0. Time-sensitive: Polars issues #30608 and #30981 remain open; verify before publishing. Evidence lives in `drafts/platform-deep-dives/research/` |
| How the Results Explorer qualifies comparisons | [Draft](sharing-benchmark-results/drafts/03-results-explorer-qualifies-comparisons.md) | Medium | 2027 Q1 - Rework | Joe / author | Review reworked draft and live screenshots (`48148fd6,4f21aafa` and `ae5b321a,aab3af23`), then release hold and set publication date | 2026-12-27 | Publication withheld until Joe reviews the reworked draft and authorizes a publication date |
| Table formats for benchmarking: what we learned | [Draft](table-formats/drafts/00-table-formats-what-we-learned.md) | Medium | 2027 Q1 - Active | Joe / author | Editorial review and set publication date | 2026-12-27 | Re-measured on BenchBox 0.6.0 / DuckDB 2.0.1 (shared dataset in `table-formats/research/format-measurements-v060-2026-12-27.md`, chart `tpch_sf1_format_storage_and_query.png`); cloud benchmarks for Delta/Iceberg remain in Backlog |
| Parquet basics | [Draft](table-formats/drafts/01-parquet-basics.md) | Medium | 2027 Q1 - Active | Joe / author | Editorial review and set publication date | 2026-12-27 | Re-measured on BenchBox 0.6.0 / DuckDB 2.0.1 (shared SF 1 dataset with `00-table-formats-what-we-learned.md`, 122,880 row-group default verified, chart `parquet_sf1_codecs.png`) |
| SCD Type 2: declarative CDC vs portable SQL | [Draft](platform-deep-dives/drafts/apply-changes-into-vs-standard-sql.md) | Medium | 2027 Q1 - Active | Joe / author | Editorial review and set publication date | 2026-12-27 | Re-measured on BenchBox 0.6.0 / DuckDB 2.0.1 (`scd2_duckdb_scaling.png`, three 60-row customer SCD2 ops); Spark 4.3 AUTO CDC and Databricks doc links verified in `drafts/platform-deep-dives/research/apply-changes-into-vs-merge-verification-2026-06-27.md` |
| Cloud cost controls series intro | [Draft](cloud-cost-controls/drafts/00-series-intro.md) | Medium | 2027 Q2 - Cloud & Trials | Joe / author | Verify live cross-cloud pricing units/enforcement docs and release hold before 2027 launch | never | Publication withheld. Time-sensitive: cloud pricing units and enforcement limits change; verify before publish |
| AWS cost controls for analytics benchmarks | [Draft](cloud-cost-controls/drafts/01-aws-cost-controls-analytics-benchmarks.md) | Medium | 2027 Q2 - Cloud & Trials | Joe / author | Verify live AWS pricing/usage-limit docs and release hold before 2027 publication | never | Publication withheld. Time-sensitive: cloud prices change; verify before publish |
| GCP cost controls for BigQuery benchmarking | [Draft](cloud-cost-controls/drafts/02-gcp-bigquery-cost-controls.md) | Medium | 2027 Q2 - Cloud & Trials | Joe / author | Verify live BigQuery pricing/Editions/quota docs and release hold before 2027 publication | never | Publication withheld. Time-sensitive: cloud prices change; verify before publish |
| Snowflake credit controls for testing | [Draft](cloud-cost-controls/drafts/03-snowflake-credit-controls.md) | Medium | 2027 Q2 - Cloud & Trials | Joe / author | Verify official Snowflake credit rates/Budgets docs and release hold before 2027 publication | never | Publication withheld. Time-sensitive: cloud prices change; verify before publish |
| Databricks cost controls for benchmarking | [Draft](cloud-cost-controls/drafts/04-databricks-cost-controls.md) | Medium | 2027 Q2 - Cloud & Trials | Joe / author | Verify live Databricks $/DBU rates/tier docs and release hold before 2027 publication | never | Publication withheld. Time-sensitive: cloud prices change; verify before publish |
| Azure Synapse and Fabric cost controls | [Draft](cloud-cost-controls/drafts/05-azure-synapse-fabric-cost-controls.md) | Medium | 2027 Q2 - Cloud & Trials | Joe / author | Verify live Synapse/Fabric pricing and `az` CLI docs, then release hold before 2027 publication | never | Publication withheld. Time-sensitive: cloud prices change; verify before publish |
| The AWS Free Tier trap | [Draft](cloud-cost-controls/drafts/06-aws-free-tier-trap.md) | Medium | 2027 Q2 - Cloud & Trials | Joe / author | Verify live AWS Free Plan credits and Organizations rules, then release hold before 2027 publication | never | Publication withheld. Time-sensitive: cloud prices change; verify before publish (AWS $200 / 6-month Free Plan and Organizations Paid upgrade verified 2026-12-20; service rates still require pre-publish check) |
| Free trials intro: a benchmarker's guide | [Draft](free-trial-benchmarking/drafts/00-series-intro.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Verify live vendor terms across all 10 platforms and release hold before 2027 publication | never | Publication withheld. Time-sensitive: trial terms change; verify before publish (Databricks 28 days, Athena AWS $200/6 mo, MotherDuck Lite 10 Pulse hrs/mo verified 2026-12-20; remaining rows unverified) |
| Free trial benchmarking: Snowflake | [Draft](free-trial-benchmarking/drafts/01-snowflake.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Verify live vendor terms, record real BenchBox v0.6.0+ runs, and release hold before 2027 publication | never | Publication withheld. Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: Databricks | [Draft](free-trial-benchmarking/drafts/02-databricks.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Verify live DBU rates, record real BenchBox v0.6.0+ runs, and release hold before 2027 publication | never | Publication withheld. Time-sensitive: trial terms change; verify before publish (28-day credits, 50 DBU/hr personal-email limit, and post-trial behavior verified 2026-12-20; DBU rates unverified) |
| Free trial benchmarking: BigQuery | [Draft](free-trial-benchmarking/drafts/03-bigquery.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Verify live vendor terms, record real BenchBox v0.6.0+ bytes billed, and release hold before 2027 publication | never | Publication withheld. Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: MotherDuck | [Draft](free-trial-benchmarking/drafts/04-motherduck.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Verify post-trial downgrade and DuckDB compatibility, record real BenchBox v0.6.0+ runs, and release hold before 2027 publication | never | Publication withheld. Time-sensitive: trial terms change; verify before publish (7-day Business trial, Lite 10 Pulse hrs/mo, Business $250/org/mo, 6 AWS + 2 Azure regions verified 2026-12-20; post-trial and storage-overage rules unverified) |
| Free trial benchmarking: Redshift Serverless | [Draft](free-trial-benchmarking/drafts/05-redshift-serverless.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Verify live regional RPU rates, record real BenchBox v0.6.0+ runs, and release hold before 2027 publication | never | Publication withheld. Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: Starburst Galaxy | [Draft](free-trial-benchmarking/drafts/06-starburst-galaxy.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Verify live Galaxy credit rates, record real BenchBox v0.6.0+ runs, and release hold before 2027 publication | never | Publication withheld. Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: ClickHouse Cloud | [Draft](free-trial-benchmarking/drafts/07-clickhouse-cloud.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Verify live compute tier rates, record real BenchBox v0.6.0+ runs, and release hold before 2027 publication | never | Publication withheld. Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: Microsoft Fabric | [Draft](free-trial-benchmarking/drafts/08-microsoft-fabric.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Verify live CU/Spark billing terms, record real BenchBox v0.6.0+ runs, and release hold before 2027 publication | never | Publication withheld. Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: Firebolt | [Draft](free-trial-benchmarking/drafts/09-firebolt.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Verify live regional $/FBU rates, record real BenchBox v0.6.0+ runs, and release hold before 2027 publication | never | Publication withheld. Time-sensitive: trial terms change; verify before publish |
| Free trial benchmarking: Athena | [Draft](free-trial-benchmarking/drafts/10-athena.md) | Low | 2027 Q2 - Cloud & Trials | Joe / author | Verify Free Plan service limits, record real BenchBox v0.6.0+ runs, and release hold before 2027 publication | never | Publication withheld. Time-sensitive: trial terms change; verify before publish (AWS $200 / 6-month Free Plan verified 2026-12-20; Free Plan service limits and Athena rates unverified) |
| Parquet VARIANT benchmark, built on Ramona C. Truta's study | [Draft](designing-new-benchmarks/drafts/03-parquet-variant-benchmark.md) | Low | 2027 Review - Withheld | Joe / author | Capture real SF 1+ measurements on DuckDB (and optional Spark 4/DataFusion), rewrite around findings, and release hold for v0.6.1 | 2026-12-18 | Publication withheld; targeted for v0.6.1. Time-sensitive: carries `requires_release: 0.6.1`. Core PR 5073 and site PR 384 merged (experimental in 0.6.0). Not reviewed or endorsed by Ramona C. Truta. Outline: [outline](designing-new-benchmarks/outlines/03-parquet-variant-benchmark.md) |
| Generating sorted and split Parquet, Delta, and Iceberg | [Draft](generating-data-and-queries/drafts/04-generating-sorted-and-split-parquet-delta-and-iceberg.md) | Medium | 2027 Q1 - Active | Joe / author | Run pre-publication checks on released BenchBox 0.6.1 from PyPI, confirm the Rust migration post fix and PR #570 layout docs are live, link the v0.6.1 overview if published first, and set publication date | 2026-12-30 | Publication withheld until BenchBox 0.6.1 is on PyPI and release checks pass. `generating-data-and-queries` post 4; carries `requires_release: 0.6.1`. Wait for the Rust migration post correction before publishing. Outline: [outline](generating-data-and-queries/outlines/04-generating-sorted-and-split-parquet-delta-and-iceberg.md) |

---

## Backlog (outlines and ideas worth keeping)

Outlines and ideas worth keeping; no draft exists yet. Kept for their
planning value, not queued for publication.

| Idea | Source | Notes |
| ---- | ------ | ----- |
| BenchBox v0.6.1: faster data, in the layout you need | [Outline](benchbox-releases/outlines/11-v0-6-1-release-overview.md) | Publish first with the 0.6.1 release. Draft once the release contents are frozen; needs 0.6.0 and 0.6.1 timed on one idle machine |
| Does tuning pay off on Snowflake? | [Outline](free-trial-benchmarking/outlines/11-snowflake-tuning-results.md) | Measured in October 2026 at SF10 and SF100; only TPC-DS SF100 showed a benefit. Needs the Snowflake edition, links to the published runs, and a decision on query profiles |
| Building one dataset on several machines | BenchBox in action idea, no file | Wait for runs on real machines with a shared network drive, ideally at SF 100; so far tested on one machine only |
| Delta Lake with BenchBox | [Outline](table-formats/outlines/02-delta-lake.md) | Local SF 1 measured on BenchBox 0.6.0 (309.5 MiB snappy / 230.7 MiB zstd); Databricks/Spark cloud benchmarks pending |
| Apache Iceberg with BenchBox | [Outline](table-formats/outlines/03-iceberg.md) | Local SF 1 measured on BenchBox 0.6.0 via `pyiceberg[sql-sqlite]` (307.2 MiB snappy / 236.2 MiB zstd); cross-engine comparisons need a shared catalog |
| Vortex with BenchBox | [Outline](table-formats/outlines/04-vortex.md) | Local SF 1 measured on BenchBox 0.6.0 / DuckDB 2.0.1 (252.7 MiB, 435.6 ms 22-query median via `read_vortex`) |
| DuckLake: DuckDB-native ACID | Table formats idea, no file | Local SF 1 measured on BenchBox 0.6.0 / DuckDB 2.0.1 (338.3 MiB converted, 579.2 ms via `--platform ducklake`) |
| Vector search on DuckDB and PostgreSQL | [Outline](benchbox-in-action/outlines/02-vector-search-recall-latency.md) | Outlined; paired recall-latency comparison for DuckDB VSS and PostgreSQL pgvector only; waits on BenchBox 0.6.1 and fresh paired runs before drafting |
| Discovering the SQL vs DataFrame optimization gap | BenchBox in action idea, no draft | Research notes in series plan; 9.4x gap reveals decorrelation architecture |
| Rewriting TPC-DS Q10 and Q35 for ClickHouse | [Outline](platform-deep-dives/outlines/clickhouse-tpcds-q10-q35-semijoin-rewrites.md) | Plan only; do not draft until the listed experiments run |
| Spark Adaptive Query Execution | [Outline](platform-deep-dives/outlines/spark-adaptive-query-execution.md) | Outlined; BenchBox measurements are future work |
| TPC binary wrangling (generating-data-and-queries idea) | Series plan idea, no file | Cross-platform binary distribution for TPC data generation |
| DataFrame benchmarking: SQL to Polars/Pandas (designing-new-benchmarks idea) | Series plan idea, no file | Faithful TPC-H translation challenges |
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
