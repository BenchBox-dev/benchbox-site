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

**TL;DR**: Displaying a benchmark timing, comparing two runs side by side, and placing a run on a ranked leaderboard are three different decisions. BenchBox's [Results Explorer](https://benchbox.dev/results/) gates winner claims on canonical benchmark, scale factor, test phase, stream count, shared valid query coverage, and rank safety, locks cross-run selections to one measurement basis, and lists every other recorded difference under **Comparison checks** so readers can judge the evidence for themselves.

*(For the Explorer tour, browser-side DuckDB-WASM architecture, and pull-request submission workflow, see [Post 16: Introducing the BenchBox Results Explorer](https://benchbox.dev/blog/2026-09-15-results-explorer-introduction.html).)*

---

## Which numbers belong together

One published run reports 12 ms. Another reports 31 ms. On a naive results page, those two numbers land in the same bar chart whether or not they measured the same workload, scale factor, execution mode, or pass selection.

To make a comparison honest, the site has to keep the workload and measurement metadata attached to every number: benchmark, scale factor, phase, stream count, primary metric, measurement basis, how many valid query timings the runs share, whether validation passed, and what hardware ran them.

The live [Results Explorer](https://benchbox.dev/results/) makes those rules concrete. On TPC-H at scale factor 0.1 in the power phase, DataFusion 55.0.0 in SQL mode and Polars 2.1.0 in DataFrame mode both ran on December 17, 2026 and both pass ranking eligibility.[^snapshot] They share a workload and scale, yet their execution modes, CPU models, and Azure runner regions differ.

---

## Winner language with warnings, then a suppressed claim

Here is that TPC-H SF 0.1 power pair on the Compare page, using the live public short IDs `48148fd6` (DataFusion 55.0.0 SQL, run `0769aa36`) and `4f21aafa` (Polars 2.1.0 DataFrame, run `6e17e9fb`):[^compare-urls]

![Compare page for TPC-H SF 0.1 power: DataFusion 55.0.0 SQL vs Polars 2.1.0 DataFrame. Before you compare states the runs share benchmark, scale, and phase with 5 warnings. Comparison summary names Polars at 1.98x better power score with a hardware boundary note.](../images/compare_mixed_mode_guardrails.png)

**Before you compare** confirms that the runs share a benchmark, scale factor, and test phase, then flags five warning classes (`Platform version`, `Driver version`, `Execution mode`, `CPU model`, and `Locality`). **Comparison summary** still names the leading run (Polars, 1.98x higher power score, winning 21 of 22 shared queries), and immediately prints the hardware boundary beside it: `Hardware boundary: CPU model and locality differ. This compares recorded runs, not platforms in isolation.`

Scrolling down opens **Comparison checks**, which lays out every checked dimension:

![Comparison checks panel for DataFusion SQL vs Polars DataFrame on TPC-H SF 0.1. Benchmark, scale factor, test phase, query scope, date window, tuning, and validation match; platform version, driver version, execution mode, CPU model, and locality differ; execution engine is Not recorded and stays outside the warning count.](../images/compare_mixed_mode_receipt.png)

Benchmark, scale factor, test phase, query scope, date window, tuning, and validation all show `Match`. Execution mode (`SQL` versus `DataFrame`), versions, CPU model (`AMD EPYC 7763` versus `AMD EPYC 9V74`), and locality (`eastus` versus `eastus2`) show `Differs`. Both runs omit `Execution engine`, so that card reads `Not recorded` without inflating the warning count.

Execution mode is a warning. Scale factor is a hard gate. Consider the same engine and version, DuckDB 1.5.5, on the same benchmark and phase (TPC-DS power), comparing SF 1 (`ae5b321a`, run `d9c5278f`) against SF 10 (`aab3af23`, run `0561288d`):[^compare-urls]

![Compare page for DuckDB 1.5.5 TPC-DS SF 1 vs SF 10. Before you compare states the summary does not rank these runs because runs differ in scale factor. Comparison summary displays No winner named and Not claimed.](../images/compare_scale_mismatch.png)

Raw per-query measurements remain on the page so you can still inspect scaling behavior, while **Before you compare** and **Comparison summary** suppress winner language: `No winner named`, `Not claimed`, and `Percentiles unavailable`.

| Check | Explorer behavior |
| --- | --- |
| Canonical benchmark | Mismatch locks selection and suppresses winner claims |
| Scale factor | Mismatch locks selection and suppresses winner claims |
| Test phase | Mismatch locks selection and suppresses winner claims |
| Stream count | Mismatch locks selection and suppresses winner claims |
| Primary metric | Mismatch locks selection in the cohort picker |
| Measurement basis | Cross-run comparisons lock all runs to one shared pass/reduction basis |
| Shared valid query coverage | Fewer than 2 shared valid queries or < 50% per-run coverage suppresses claims |
| Rank safety of selected runs | If no selected run is rank-safe, winner claims are suppressed |
| Platform, driver, execution mode, gateway, tuning, validation | Recorded differences appear as warnings under **Comparison checks** |
| Architecture, CPU family/model/count, memory, locality, date window | Recorded differences appear as warnings and feed the Hardware boundary note |
| Field omitted by every selected run | Shown as `Not recorded` without adding to the warning count |

Before comparing, the Explorer normalizes benchmark slugs and phase names so aliases and letter case still match.[^compare] A recorded difference such as execution mode or CPU model stays visible beside a winner headline rather than emptying the page, while cohort mismatches suppress the claim outright.

---

## Display, comparison, and ranking are separate decisions

A leaderboard built from one `ORDER BY` treats every row as equal evidence. In practice, a published run can be useful as diagnostic or historical data without belonging in a cross-platform race. The Explorer splits qualification into four stages:

```text
result bundle -> admission -> published snapshot
                                |-> display: is this timing valid enough to show?
                                |-> comparison: do selected runs share cohort, basis, and query overlap?
                                `-> ranking: does this run satisfy leaderboard policy?
```

**Admission** runs before the site builds. Bundles must pass schema, integrity, and corpus checks to enter `results.duckdb`. That decides what gets published, not what gets ranked.

**Display** checks whether a timing is finite and strictly positive. Missing, zero, or non-finite values stay off charts (`zero_timing`, `invalid_timing`, `missing_timing`), while provenance and failure records remain inspectable.

**Comparison** enforces two layers of guardrails:

1. **Cohort and basis lock** (`compareCohort.ts`):[^cohort] Selecting a first run in **Find runs** or a benchmark/platform table locks the selection signature to six fields: `benchmark`, `scaleFactor`, `phase`, `streamCount`, `primaryMetric`, and `basis` (measurement basis). `lockCrossRunBasis` requires every run in a comparison to be read through the same pass selection and reduction (for example, all warm passes reduced by median), because comparing one run's basis against another's measures the basis rather than the platform. Opening a direct Compare URL with mismatched `benchmark`, `scale_factor`, `phase`, or `stream_count` bypasses the picker lock but still hits `severeCohortMismatchReason`, which suppresses winner claims.[^compare]
2. **Shared valid query coverage** (`displayEligibility.ts`):[^eligibility] Even inside one cohort, selected runs must each be comparable, share at least two valid query timings, and each cover at least half of the combined query IDs in the selection (with a floor of two):

```typescript
const queryIds = [...new Set(results.flatMap(
  (result) => result.display_timings.map((timing) => timing.query_id),
))];
const requiredValidQueriesPerResult = Math.max(2, Math.ceil(queryIds.length * 0.5));
const commonValidQueries = countCommonValidQueries(results, queryIds);

if (commonValidQueries < 2) {
  return {
    comparable: false,
    reason: EXCLUSION_LABELS.insufficient_common_valid_timings ??
      "Selected runs do not share enough valid timings.",
    totalQueries: queryIds.length,
    commonValidQueries,
    requiredValidQueriesPerResult,
  };
}
```

If all selected runs are comparable but none is rank-safe, `buildCompareDecisionSummary` also suppresses winner claims (`No ranked winner`) and limits the view to descriptive geomean spreads.[^summary]

**Ranking** is the strictest gate. A displayable, comparable run can stay out of leaderboards for explicit, named reasons recorded in `ranking_exclusion_reason` or cohort eligibility labels:[^eligibility]

- **Data or methodology defects**: `known_defective_data`, retired ingestion or execution methods (such as `retired_xml_reader`), or `mismatched_query_set`
- **Validation and query completeness**: `validation_not_clean`, `failed_queries`, `insufficient_valid_queries`, `partial_query_coverage`, `tuning_not_applied`
- **Throughput and combined-test integrity**: `stream_count_mismatch`, `incomplete_throughput_streams`, `combined_refresh_not_clean`, `combined_throughput_not_clean`
- **Leaderboard version and cohort policy**: `not_leaderboard_version` (only the newest released version per engine setting is ranked on the leaderboard while older versions stay visible for version trends), `below_cohort_minimum` (fewer than two ranked engine settings in a cohort), `trust_not_rankable`, and `visibility_not_rankable`

On the December 25, 2026 published snapshot, those layers separate **654** admitted runs into **654** displayable, **652** comparable, and **423** rankable results.[^snapshot] The 231 non-ranked runs remain visible with explicit reasons: 176 under `known_defective_data`, 33 under `validation_not_clean`, 8 under `retired_xml_reader`, 7 under `mismatched_query_set`, 6 under `failed_queries`, and 1 under `insufficient_valid_queries`.

---

## Why admission requires proof of execution

Eligibility gates are only as honest as the data admitted into the snapshot. Two corpus corrections before the initial August 2026 launch taught us why a green summary flag cannot be trusted on its own.[^corpus]

First, we withdrew 60 legacy DataFrame bundles that reported `summary.validation=passed` after executing zero queries: the check passed only because nothing ran. Because each published group required three platforms, removing those 60 bundles dropped ten groups below the floor, so we withdrew 17 truthful SQL bundles alongside them rather than leave thin groups masquerading as broad comparison coverage.

A day later, a second audit caught 52 retained bundles whose summaries claimed `passed` or `partial` validation while the validation phase itself was `NOT_RUN`. We reclassified all 52 to `not_run`, keeping their timings as non-ranked capability evidence, and tightened admission so a `passed` or `partial` summary requires a validation phase that actually executed.

Those incidents set the pattern the current Explorer still enforces: when a defect, retired reader, or missing validation check is discovered later, we record an explicit exclusion reason rather than quietly leaving a questionable run on a leaderboard.

---

## Query the same qualification rules in Find runs

Every Explorer page reads the same static `results.duckdb` file that **Find runs** (`/results/query`) exposes under **Advanced SQL**.

To inspect the TPC-H SF 0.1 power cohort behind the mixed-mode comparison above:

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

To see how the full published snapshot splits across ranking eligibility and named exclusion reasons:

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

## Conclusions

Treating display, comparison, and ranking as separate gates keeps imperfect or historical runs useful without letting them distort a headline winner claim. Cohort and measurement-basis locks prevent accidental apples-to-oranges selections, `severeCohortMismatchReason` suppresses claims when mismatched URLs are opened directly, and **Comparison checks** puts every remaining difference in front of the reader.

An explicit `Not recorded` card or a named exclusion reason is always more useful than a clean-looking leaderboard built on hidden assumptions.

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
