---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: building-benchbox
post_number: 17
type: architecture-design
tags: [benchbox, results-explorer, benchmarking, comparability, validation]
meta_description: "How BenchBox's Results Explorer separates display, comparison, and ranking, suppresses unsupported winner claims, and exposes recorded run differences."
hold: "Publication withheld until Joe reviews the reworked draft and authorizes a publication date."
---

# How the Results Explorer qualifies comparisons

> The Results Explorer separates what may be displayed, compared, and ranked, suppresses winner claims when runs do not share a cohort, and keeps every recorded difference inspectable.

**TL;DR**: Displaying a timing, comparing two runs, and ranking a leaderboard are three separate decisions. BenchBox's [Results Explorer](https://benchbox.dev/results/) requires matching cohorts (same benchmark, scale factor, test phase, and stream count), shared measurement bases, and query overlap before naming a winner, and exposes every remaining difference under **Comparison checks**.

*(See [Post 16: Introducing the BenchBox Results Explorer](https://benchbox.dev/blog/2026-09-15-results-explorer-introduction.html) for the Explorer tour and PR submission workflow.)*

---

## Keep workload metadata attached to every timing

One published run reports 12 ms. Another reports 31 ms. On a naive results page, those two numbers land in the same bar chart whether or not they measured the same workload, scale factor, execution mode, or pass selection.

An honest comparison keeps workload and measurement metadata attached to every number: benchmark, scale factor, phase, stream count, primary metric, timing summary method (which passes count and how they are aggregated, such as warm-pass median), shared valid query coverage, validation state, and hardware.

On the live [Results Explorer](https://benchbox.dev/results/), DataFusion 55.0.0 in SQL mode and Polars 2.1.0 in DataFrame mode both ran TPC-H at scale factor 0.1 in the power phase on December 17, 2026, and both pass ranking eligibility.[^snapshot] They share a cohort, yet their execution modes, CPU models, and Azure runner regions differ.

---

## Separate comparison warnings from hard gates

Open that TPC-H SF 0.1 power pair on the Compare page using public short IDs `48148fd6` (DataFusion 55.0.0 SQL, run `0769aa36`) and `4f21aafa` (Polars 2.1.0 DataFrame, run `6e17e9fb`):[^compare-urls]

![Compare page for TPC-H SF 0.1 power: DataFusion 55.0.0 SQL vs Polars 2.1.0 DataFrame. Before you compare states the runs share benchmark, scale, and phase with 5 warnings. Comparison summary names Polars at 1.98x better power score with a hardware boundary note.](../images/compare_mixed_mode_guardrails.png)

**Before you compare** confirms matching benchmark, scale factor, and test phase, then flags five warning classes (`Platform version`, `Driver version`, `Execution mode`, `CPU model`, and `Locality`). **Comparison summary** names the leading run (Polars, 1.98x higher power score, winning 21 of 22 shared queries) and prints the hardware boundary beside it: `Hardware boundary: CPU model and locality differ. This compares recorded runs, not platforms in isolation.`

Scroll down to **Comparison checks** to inspect every checked dimension:

![Comparison checks panel for DataFusion SQL vs Polars DataFrame on TPC-H SF 0.1. Benchmark, scale factor, test phase, query scope, date window, tuning, and validation match; platform version, driver version, execution mode, CPU model, and locality differ; execution engine is Not recorded and stays outside the warning count.](../images/compare_mixed_mode_receipt.png)

The cards show the exact mismatches: `SQL` versus `DataFrame`, `AMD EPYC 7763` versus `AMD EPYC 9V74`, and `eastus` versus `eastus2`. Because neither run recorded `Execution engine`, that card reads `Not recorded` without inflating the warning count.

Execution mode is a warning. Scale factor is a hard gate. Compare the same engine and version, DuckDB 1.5.5, across two scale factors on TPC-DS power: SF 1 (`ae5b321a`, run `d9c5278f`) against SF 10 (`aab3af23`, run `0561288d`):[^compare-urls]

![Compare page for DuckDB 1.5.5 TPC-DS SF 1 vs SF 10. Before you compare states the summary does not rank these runs because runs differ in scale factor. Comparison summary displays No winner named and Not claimed.](../images/compare_scale_mismatch.png)

Raw per-query timings stay visible so you can inspect scaling behavior, while **Before you compare** and **Comparison summary** suppress winner language: `No winner named`, `Not claimed`, and `Percentiles unavailable`.

| Check | Explorer behavior |
| --- | --- |
| Cohort identity (canonical benchmark, scale factor, test phase, stream count) | Mismatch locks selection and suppresses winner claims |
| Primary metric and timing summary method | Picker locks selection to one metric and one pass/reduction basis |
| Shared valid query coverage | Fewer than 2 shared valid queries or < 50% per-run coverage suppresses claims |
| Rank safety of selected runs | If no selected run is rank-safe, winner claims are suppressed |
| Software and hardware differences (versions, mode, tuning, CPU, memory, locality, date) | Recorded differences appear as warnings under **Comparison checks** and feed the Hardware boundary note |
| Field omitted by every selected run | Shown as `Not recorded` without adding to the warning count |

---

## Split qualification into display, comparison, and ranking

A leaderboard built from one `ORDER BY` treats every row as equal evidence. In practice, a published run can serve as diagnostic or historical data without belonging in a cross-platform race. The Explorer splits qualification into four stages:

```text
result bundle -> admission -> published snapshot
                                |-> display: is this timing valid enough to show?
                                |-> comparison: do selected runs share cohort, basis, and query overlap?
                                `-> ranking: does this run satisfy leaderboard policy?
```

**Admission** runs before the site builds. Bundles must pass schema, integrity, and corpus checks to enter `results.duckdb`.

**Display** checks whether a timing is finite and strictly positive. Missing, zero, or non-finite values stay off charts (`zero_timing`, `invalid_timing`, `missing_timing`), while provenance and failure records remain inspectable.

**Comparison** enforces two layers of guardrails after normalizing benchmark slugs and phase names for aliases and letter case:

1. **Cohort and basis lock**:[^cohort] Selecting a first run in **Find runs** or a benchmark/platform table locks the picker to the same benchmark, scale factor, phase, stream count, primary metric, and timing summary method (for example, warm-pass median). Opening a direct Compare URL with mismatched cohort fields bypasses the picker lock, so the Compare page still suppresses winner claims.[^compare]
2. **Shared valid query coverage**:[^eligibility] Even inside one cohort, selected runs must each be comparable, share at least two valid query timings, and each cover at least half of the combined query IDs in the selection (with a minimum of two). If all selected runs are comparable but none is rank-safe, the summary still prints `No ranked winner` and limits the view to per-query geometric mean timing ratios.[^summary]

**Ranking** is the strictest gate. A displayable, comparable run stays off leaderboards for explicit, named reasons recorded in `ranking_exclusion_reason` or cohort eligibility labels:[^eligibility]

- **Data or methodology defects**: defective data (`known_defective_data`), retired readers (`retired_xml_reader`), or mismatched query sets (`mismatched_query_set`)
- **Validation and query completeness**: unclean validation (`validation_not_clean`), failed queries (`failed_queries`), partial coverage, or unapplied tuning
- **Throughput and combined-test integrity**: mismatched stream counts, incomplete throughput streams, or unclean refresh/throughput phases
- **Leaderboard version and cohort policy**: older engine releases kept visible for version trends (`not_leaderboard_version`), cohorts with fewer than two ranked engines (`below_cohort_minimum`), or runs outside leaderboard trust and visibility policy

On the December 25, 2026 published snapshot, those layers separate **654** admitted runs into **654** displayable, **652** comparable (2 runs lacked valid comparable timing coverage), and **423** rankable results.[^snapshot] The 231 non-ranked runs stay visible with explicit reasons, led by `known_defective_data` (176) and `validation_not_clean` (33); run the SQL query below to see the full breakdown on the current snapshot.

---

## Require proof of execution at admission

Eligibility gates are only as honest as the data admitted into the snapshot. Two corpus audits before our August 2026 preview taught us never to trust a green summary flag on its own.[^corpus]

First, we withdrew 60 legacy DataFrame bundles that reported `summary.validation=passed` after executing zero queries: the check passed only because nothing ran. Removing those bundles left ten benchmark-scale groups below our three-platform floor, so we withdrew 17 truthful SQL bundles alongside them rather than show thin groups as broad comparisons.

A day later, a second audit caught 52 retained bundles whose summaries claimed `passed` or `partial` validation while the validation phase itself was `NOT_RUN`. We reclassified all 52 to `not_run`, kept their timings as unranked runs showing which queries completed, and tightened admission so `passed` or `partial` requires a validation phase that actually executed.

---

## Query the same qualification rules in Find runs

Every Explorer page reads the same static `results.duckdb` file that **Find runs** (`/results/query`) exposes under **Advanced SQL**. Note that live counts in `results.duckdb` grow after December 25, 2026 as new runs publish.

Inspect the TPC-H SF 0.1 power cohort behind the mixed-mode comparison:

```sql
SELECT
  platform,
  platform_version,
  execution_mode,
  is_ranking_eligible,
  ranking_exclusion_reason,
  result_id
FROM bench.results
WHERE benchmark = 'tpch'
  AND scale_factor = 0.1
  AND test_type = 'power'
ORDER BY is_ranking_eligible DESC, execution_mode, run_date DESC;
```

Inspect how the full published snapshot splits across ranking eligibility and named exclusion reasons:

```sql
SELECT
  COALESCE(ranking_exclusion_reason, 'rankable') AS status,
  COUNT(*) AS results
FROM bench.results
GROUP BY 1
ORDER BY results DESC;
```

From **Find runs**, you can open any row's detail page, launch a comparison, or download the raw JSON bundle to audit the evidence outside the browser.

---

## Surface every difference instead of hiding runs

Separating display, comparison, and ranking keeps historical and imperfect runs inspectable without distorting headline leaderboards. Cohort and measurement-basis locks prevent accidental mismatches, direct URL checks suppress invalid winner claims, and **Comparison checks** surfaces every remaining difference beside the numbers.

---

## References

[^snapshot]: [Deployed Results Explorer DuckDB snapshot](https://benchbox.dev/results/data/results.duckdb), inspected December 25, 2026 (654 admitted runs: 654 displayable, 652 comparable, 423 rankable).
[^compare-urls]: Live Compare pages for the walkthrough pairs: [TPC-H SF 0.1 DataFusion SQL vs Polars DataFrame (`48148fd6,4f21aafa`)](https://benchbox.dev/results/compare?ids=48148fd6,4f21aafa) and [DuckDB 1.5.5 TPC-DS SF 1 vs SF 10 (`ae5b321a,aab3af23`)](https://benchbox.dev/results/compare?ids=ae5b321a,aab3af23).
[^compare]: Compare page cohort suppression (`severeCohortMismatchReason`), **Before you compare**, and Hardware boundary logic in [`explorer/src/pages/Compare.tsx`](https://github.com/BenchBox-dev/benchbox-site/blob/fa8111b65b2a84b8228a2090d62ec5b4ef10bc37/explorer/src/pages/Compare.tsx) and **Comparison checks** in [`explorer/src/components/ComparabilityReceipt.tsx`](https://github.com/BenchBox-dev/benchbox-site/blob/fa8111b65b2a84b8228a2090d62ec5b4ef10bc37/explorer/src/components/ComparabilityReceipt.tsx).
[^cohort]: Six-field cohort lock and measurement-basis locking (`compareCohortMismatches`, `lockCrossRunBasis`) in [`explorer/src/lib/compareCohort.ts`](https://github.com/BenchBox-dev/benchbox-site/blob/fa8111b65b2a84b8228a2090d62ec5b4ef10bc37/explorer/src/lib/compareCohort.ts).
[^eligibility]: Display, comparison, and ranking eligibility rules and `EXCLUSION_LABELS` in [`explorer/src/lib/displayEligibility.ts`](https://github.com/BenchBox-dev/benchbox-site/blob/fa8111b65b2a84b8228a2090d62ec5b4ef10bc37/explorer/src/lib/displayEligibility.ts) and [`explorer/src/lib/compareExclusionReasons.ts`](https://github.com/BenchBox-dev/benchbox-site/blob/fa8111b65b2a84b8228a2090d62ec5b4ef10bc37/explorer/src/lib/compareExclusionReasons.ts).
[^summary]: Decision summary and ranking-blocked claim suppression (`buildCompareDecisionSummary`) in [`explorer/src/lib/compareSummary.ts`](https://github.com/BenchBox-dev/benchbox-site/blob/fa8111b65b2a84b8228a2090d62ec5b4ef10bc37/explorer/src/lib/compareSummary.ts).
[^corpus]: Historical August 2026 corpus correction record at the BenchBox v0.4.0 tag commit: [`results-data/CORPUS_NOTES.md`](https://github.com/BenchBox-dev/BenchBox/blob/f841b85f1d40cc2396f16fb185d1dfbb371ac1a3/results-data/CORPUS_NOTES.md).

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or [start a discussion](https://github.com/BenchBox-dev/BenchBox/discussions).*
