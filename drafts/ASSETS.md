# Draft assets

Every non-Markdown file under `drafts/`, with what happens to it now that
the drafts live in this repository. Drafts are never published; published
posts and their images live in `blog/`.

| Path | Decision | Reason |
|---|---|---|
| `building-benchbox/images/*.png` (54 pre-v0.6.0 files, excluding `v060_*` and the named rows below) | keep | Legacy building-benchbox drafts and outlines link to them. Each is a byte-identical copy of the published image in `blog/images/`, which the published posts use; `scripts/render-blog-charts.mjs --publish` keeps the two in step for rendered charts. |
| `sharing-benchmark-results/images/compare_{mixed_mode_guardrails,mixed_mode_receipt,scale_mismatch}.png` | keep | Draft-only 2x live Chromium captures of `benchbox.dev/results/compare` (`48148fd6,4f21aafa` mixed-mode TPC-H SF 0.1 and `ae5b321a,aab3af23` DuckDB 1.5.5 TPC-DS SF 1 vs SF 10) for the withheld draft `03-results-explorer-qualifies-comparisons.md`. Not copied to `blog/images/` until that draft publishes. |
| `building-benchbox/images/comparison_template.png` | keep | Byte-identical to `blog/images/comparison_template.png`. No draft links to it, but the published copy is a public URL, so the pair stays together until the published one is retired. |
| `building-benchbox/images/sqlglot_fork_translation_flow.{svg,png}` | keep | Hero diagram for the SQLGlot fork post. The SVG is the editable source (Martian Mono and Instrument Sans by local font name); the PNG is a 2x Chromium render of it at 1250x608 CSS pixels and is byte-identical to `blog/images/sqlglot_fork_translation_flow.png`. |
| `building-benchbox/images/tpcds_obt_query_compatibility.{svg,png}` | keep | Hero diagram for the TPC-DS OBT post: the 99 TPC-DS queries coloured by compatibility. The SVG is the editable source; the PNG is a 2x Chromium render of it at 1250x608 CSS pixels and is byte-identical to `blog/images/tpcds_obt_query_compatibility.png`. |
| `building-benchbox/images/tpcds_obt_q93_parameters.png` | keep | Before and after image for the TPC-DS OBT post: Q93's filter and row counts on BenchBox 0.4.2 and 0.5.0. `research/tpcds-obt-q93-parameters-2026-11-09.md` records the commands and results behind it. Byte-identical to `blog/images/tpcds_obt_q93_parameters.png`. |
| `cloud-cost-controls/images/layered_cost_controls.{svg,png}` | keep | Cloud cost-control diagram for `cloud-cost-controls/drafts/00-series-intro.md` comparing what bills, what stops new work, and what keeps billing across AWS, BigQuery, Snowflake, Databricks, and Azure. The SVG is the editable source (Martian Mono and Instrument Sans); the PNG is a 2x Chromium render at 1250x608 CSS pixels. |
| `table-formats/images/tpch_sf1_format_storage_and_query.{svg,png}` | keep | Two-panel data chart for `table-formats` post #0 (`00-table-formats-what-we-learned.md`): BenchBox 0.6.0 TPC-H SF 1 on-disk storage sizes in MiB (with conversion wall times) and DuckDB 2.0.1 22-query median runtimes across Parquet, Vortex, Delta Lake, DuckLake, and native DuckDB. Values come from `table-formats/research/format-measurements-v060-2026-12-27.md`. The SVG is the editable source; the PNG is a 2x Chromium render at 1250x608 CSS pixels. |
| `table-formats/images/parquet_sf1_codecs.{svg,png}` | keep | Two-panel Parquet-only codec chart for `table-formats` post #1 (`01-parquet-basics.md`): BenchBox 0.6.0 TPC-H SF 1 on-disk storage sizes in MiB (with conversion wall times) and DuckDB 2.0.1 22-query median runtimes across all four `benchbox convert` codecs (`none`, `snappy`, `zstd`, `gzip`). Values come from `table-formats/research/format-measurements-v060-2026-12-27.md`. The SVG is the editable source; the PNG is a 2x Chromium render at 1250x608 CSS pixels. |
| `platform-deep-dives/images/scd2_duckdb_scaling.{svg,png}` | keep | Data chart for `platform-deep-dives/drafts/apply-changes-into-vs-standard-sql.md`: BenchBox 0.6.0 Write Primitives median write times on DuckDB 2.0.1 across SF 0.01, SF 0.1, and SF 1.0 for the three 60-row customer SCD Type 2 operations (`merge_scd_type2_basic`, `merge_scd_type2_no_change`, `merge_scd_type2_new_keys_only`). Values come from `platform-deep-dives/research/apply-changes-into-vs-merge-verification-2026-06-27.md`. The SVG is the editable source; the PNG is a 2x Chromium render at 1250x608 CSS pixels. |
| `benchbox-in-action/images/multi_warehouse_patterns.{svg,png}` | keep | Two-panel data chart for `benchbox-in-action` post #7 (`06-platform-specific-optimization-patterns.md`): isolated SF 10 `catalog_sales` best wall times across Polars 2.1.0, DuckDB 2.0.0, DataFusion 55.0.0, and PySpark 4.3.0, and complete SF 1 TPC-DS Q16/Q94/Q95 median reductions from BenchBox 0.5.0 to 0.5.1. Values come from `benchbox-in-action/research/multi-warehouse-patterns-remeasured-2026-11-11.md`. The SVG is the editable source; the PNG is a 2x Chromium render at 1250x608 CSS pixels. |
| `building-benchbox/images/v060_*.{svg,png}` (8 paired diagrams/charts, 16 files; excludes the Explorer capture below) | keep | Hero diagrams and data charts for the v0.6.0 posts (release overview, `benchbox-datagen`, TPC-DI, query plans). `v060_query_plans_same_plan_slower` is the query plans hero chart: the change in each query's median time between published results `tpch-duckdb-sf0.1-20261206-b2a8a07f` and `tpch-duckdb-sf0.1-20261217-544f93f3`. `v060_query_plans_lifecycle` is unused. SVGs are editable sources (Martian Mono and Instrument Sans); PNGs are 2x Chromium renders at 1250x608 CSS pixels. The PNGs those posts use are byte-identical to their copies in `blog/images/`. |
| `building-benchbox/images/v060_query_plans_explorer_hero.png` | keep | Standalone live 2x Chromium capture (2432x1734 PNG, no SVG source) of the Results Explorer Execution plans panel (`tpch-duckdb-sf1.0-20261217-948e6362`) used as an inline visual in the v0.6.0 release overview and query plans posts. Byte-identical to `blog/images/v060_query_plans_explorer_hero.png`, which both posts use. |
| `generating-data-and-queries/images/v061_datagen_writer_speedup.{svg,png}` | keep | Paired horizontal bar chart for `generating-data-and-queries` draft #4 (`04-generating-sorted-and-split-parquet-delta-and-iceberg.md`): `benchbox-datagen` 0.4.10 vs 0.4.11 median plain Parquet generation times at SF 10 on hosted 4-core Linux across six datasets (ClickBench, H2ODB, AMPLab, Vector Search, synthetic NYC Taxi, synthetic FlightData). The SVG is the editable source (Martian Mono and Instrument Sans); the PNG is a 2x Chromium render at 1250x608 CSS pixels. Not copied to `blog/images/` until draft #30 publishes. |
| `benchbox-releases/images/v061_generation_disk_space.{svg,png}` | keep | Two-panel paired horizontal bar chart for `benchbox-releases` post #11 (`2027-01-01-v0-6-1-release-overview.md`): total generated dataset directory size in MiB for released BenchBox v0.6.0 (`benchbox-datagen` 0.4.11) vs v0.6.1 (`benchbox-datagen` 0.5.1) across TPC-H Parquet, TPC-H Delta Lake, and ClickBench Parquet (Zstandard) at SF 1 and SF 10. Values come from `benchbox-releases/research/generation-060-vs-061-2026-12-31.md`. The SVG is the editable source (Martian Mono and Instrument Sans); the PNG is a 2x Chromium render at 1250x608 CSS pixels and is byte-identical to its copy in `blog/images/`. |
| `benchbox-in-action/images/v060_where_extra_filters.{svg,png}` | keep | Data chart for `benchbox-in-action` post #9 (WHERE filter simplification). The SVG is the editable source; the PNG is a 2x Chromium render at 1250x608 CSS pixels and is byte-identical to its copy in `blog/images/`. |
| `benchbox-in-action/images/v060_cicd_platform_drift.{svg,png}` | keep | Hero chart for `benchbox-in-action` post #10 (CI/CD validation): single-panel TPC-DS SF 10 Q22 mean runtime across six DuckDB releases on Apple M4 from published 2026-08-29 runs. The SVG is the editable source (Martian Mono and Instrument Sans); the PNG is a 2x Chromium render at 1250x608 CSS pixels and is byte-identical to its copy in `blog/images/`. |
| `benchbox-in-action/images/vector_{hnsw_hero,recall_by_size,width_rows}.{svg,png}` | keep | Hero diagram, measured recall and latency chart, and SF 1 vector-count-by-width chart for `benchbox-in-action` draft #8 (vector search). Chart values come from the size and width tables in `docs/benchmarks/vector-search.md`. SVGs are the editable sources; PNGs are 2x Chromium renders at 1250x608 CSS pixels. |
| `benchbox-in-action/images/sampling_share_by_method.{svg,png}` | keep | Hero chart for `benchbox-in-action` draft #11 (sampling methods): the share of `N` rows in each measured sample of a date-sorted table. The SVG is the editable source; the PNG is a 2x Chromium render at 1250x608 CSS pixels. |
| `benchbox-in-action/images/topk_rows_read.{svg,png}` | keep | Hero chart for `benchbox-in-action` draft #12 (Top-K): rows DuckDB read for four queries. The SVG is the editable source; the PNG is a 2x Chromium render at 1250x560 CSS pixels. |
| `benchbox-in-action/images/layout_sorted_vs_plain.{svg,png}` | keep | Hero chart for `benchbox-in-action` draft #13 (file layout): time of all 22 TPC-H queries on sorted Parquet files against plain files at SF 10. Values come from `benchbox-in-action/research/file-layout-measurements-2027-01-01.md`. The SVG is the editable source; the PNG is a 2x Chromium render at 1250x898 CSS pixels. |
| `building-benchbox/research/tpch-benchbox-measurements-2026-03-02.json` | keep | Measurement data behind the DuckDB TPC-H extension comparison post; `tpch-extension-vs-benchbox-implementation.md` cites it. |
| `building-benchbox/research/tpch-extension-vs-benchbox-measurements-2026-03-02.json` | keep | Measurement data behind the same post; the validation note cites it. |
| `charts/charts.json`, `charts/data/*.json` | keep | Chart definitions and inputs for `scripts/render-blog-charts.mjs`, moved from core's chart scripts. |

## Not carried over

The seed dropped every Python and shell file, so these two research
scripts stayed in core `_blog/`. Both are benchmark harnesses that run
BenchBox itself; neither belongs in a Node site, and no current draft
needs them rerun. Core deletes them with the rest of `_blog/` when the
site paths are removed.

| Core path | Decision | Reason |
|---|---|---|
| `_blog/table-formats/research/format_benchmark.py` | delete from core | It generated the table-format series' measurements. New measurements for that series should come from the published `benchbox` CLI, not a bespoke script. |
| `_blog/benchbox-in-action/research/scripts/run_platform_optimization_matrix.sh` | delete from core | A one-off driver for the platform optimization matrix runs. The `benchbox` CLI covers the same runs. |

## Rendering charts

`npm run charts -- <name>` renders a chart from `charts/charts.json` by
running the published CLI as an external tool, pinned to the bundle's
`package_version` (`uvx --from benchbox==<version> ...`). It writes to
`building-benchbox/images/`; add `--publish` to copy the result into
`blog/images/`, or `--out-dir <dir>` to write elsewhere.

Regenerating `sf1_before_after` with BenchBox 0.4.2 reproduces the
published chart's text, numbers and layout. Two differences remain and
are expected: the image is cropped to its content (862 px wide instead of
the 1050 px window the published copy was captured at), and bar segments
are shaded slightly differently because a different ANSI-to-HTML
converter renders them. The published image was left unchanged.

## Capturing a Results Explorer version chart

The version chart on a platform page is drawn at a fixed 1120 by 560 CSS
pixels on desktop widths, with its title, labels and legend inside the
figure. `explorer/e2e/captures/version-chart.spec.ts` captures it at that
size at twice the pixel density (2240 by 1120 PNG). Build the Explorer
against the inputs that carry the runs, then run, from `explorer/`:

```sh
E2E_FIXTURE_DIR=<directory with results.duckdb and bundles/> \
VERSION_CHART_CAPTURE=<output directory> \
VERSION_CHART_ROUTES="/results/p/<platform>/?version_cohort=<benchmark>%2Fsf<scale>%2F<phase>" \
npx playwright test --project=chromium --workers=1 e2e/captures/version-chart.spec.ts
```

`VERSION_CHART_ROUTES` takes several routes separated by commas. The
capture fails if the page does not show the requested `version_cohort`
(a ranking with fewer than two versions has no version chart), if the figure
is not exactly the fixed size, if it draws no point, or if a chart that was given class labels renders an empty label group.
