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

Two runs can share a benchmark, scale, and test phase and still deserve five warnings. Change the scale instead, and the Explorer stops naming a winner.

**TL;DR**: Displaying a timing, comparing two runs, and ranking a leaderboard are three separate decisions. BenchBox's [Results Explorer](https://benchbox.dev/results/) requires matching cohorts, shared measurement bases, and query overlap before naming a leader, and exposes every remaining difference under **Comparison checks**.

*(See [Post 16: Introducing the BenchBox Results Explorer](https://benchbox.dev/blog/2026-09-15-results-explorer-introduction.html) for the Explorer tour and submission workflow.)*

---

## Separate comparison warnings from hard gates

On the live [Results Explorer](https://benchbox.dev/results/), DataFusion 55.0.0 in SQL mode (`48148fd6`) and Polars 2.1.0 in DataFrame mode (`4f21aafa`) both ran TPC-H SF 0.1 power on December 17, 2026, and both pass ranking eligibility.[^snapshot][^compare-urls]

![Compare page for TPC-H SF 0.1 power: DataFusion 55.0.0 SQL vs Polars 2.1.0 DataFrame. Before you compare states the runs share benchmark, scale, and phase with 5 warnings. Comparison summary names Polars at 1.98x better power score with a hardware boundary note.](../images/compare_mixed_mode_guardrails.png)

**Before you compare** confirms matching benchmark, scale factor, and test phase, then flags five warning classes (`Platform version`, `Driver version`, `Execution mode`, `CPU model`, and `Locality`). **Comparison summary** names Polars at 1.98x higher power score (winning 21 of 22 shared queries) beside the hardware boundary note: `Hardware boundary: CPU model and locality differ. This compares recorded runs, not platforms in isolation.`

Scroll down to **Comparison checks** to inspect every checked dimension:

![Comparison checks panel for DataFusion SQL vs Polars DataFrame on TPC-H SF 0.1. Benchmark, scale factor, test phase, query scope, date window, tuning, and validation match; platform version, driver version, execution mode, CPU model, and locality differ; execution engine is Not recorded and stays outside the warning count.](../images/compare_mixed_mode_receipt.png)

The cards show `SQL` vs `DataFrame`, `AMD EPYC 7763` vs `AMD EPYC 9V74`, and `eastus` vs `eastus2`. Because neither run recorded `Execution engine`, that card reads `Not recorded` without adding a warning (a field missing from *only some* selected runs can still raise a warning).

Execution mode is a warning. Scale factor is a hard gate. Compare DuckDB 1.5.5 across two TPC-DS power scale factors, SF 1 (`ae5b321a`) against SF 10 (`aab3af23`):[^compare-urls]

![Compare page for DuckDB 1.5.5 TPC-DS SF 1 vs SF 10. Before you compare states the summary does not rank these runs because runs differ in scale factor. Comparison summary displays No winner named and Not claimed.](../images/compare_scale_mismatch.png)

Per-query timings stay visible for scaling inspection, while **Comparison summary** suppresses winner language (`No winner named`, `Not claimed`, `Percentiles unavailable`).

| Check | Explorer behavior |
| --- | --- |
| Cohort identity (benchmark, scale factor, test phase, stream count) | Picker locks all four; direct-URL mismatch suppresses winner claims |
| Primary metric and timing summary method | Picker locks selection to one metric and one pass/reduction basis |
| Shared valid query coverage | Runs must share at least 2 valid query timings, and each run individually needs valid timings for at least 50% of all query IDs in the comparison |
| Rank safety of selected runs | The Explorer chooses a leader from rank-eligible runs only. If none qualifies, it shows the measurements without naming a winner |
| Software and hardware differences (versions, mode, tuning, CPU, memory, locality, date) | Recorded differences warn under **Comparison checks** and feed the Hardware boundary note |
| Missing metadata | Absent from every run = `Not recorded` (no warning); missing from only some runs can warn |

---

## Check whether a run can be shown, compared, or ranked

A single `ORDER BY` treats every stored run as equal evidence. The Explorer separates qualification into four stages:

```text
result bundle -> admission -> published snapshot
                                |-> display: is this timing valid enough to show?
                                |-> comparison: do selected runs share cohort, basis, and query overlap?
                                `-> ranking: does this run satisfy leaderboard policy?
```

- **Admission** runs before site build: bundles must pass schema, integrity, and corpus checks to enter `results.duckdb`.
- **Display** keeps finite, strictly positive timings on charts while hiding missing, zero, or non-finite timings (`zero_timing`, `invalid_timing`, `missing_timing`).
- **Comparison** enforces the cohort locks, measurement-basis locks, shared-query floor (at least 2 shared valid timings, plus each run covering at least half of all query IDs represented in the comparison), and rank-eligible leader rules above.[^cohort][^compare][^eligibility][^summary] The picker locks more fields than a direct Compare URL's severe-mismatch check tests; if no selected run is rank-eligible, the summary prints `No ranked winner` and shows per-query geometric mean timing ratios only.
- **Ranking** excludes displayable, comparable runs for explicit reasons in `ranking_exclusion_reason` (defective data like `known_defective_data`, unclean validation `validation_not_clean`, incomplete queries/streams, older releases `not_leaderboard_version`, or cohorts below minimum engine count).[^eligibility]

On the December 25, 2026 published snapshot, those layers separate **654** admitted runs into **654** displayable, **652** comparable, and **423** rankable results.[^snapshot] The 231 non-ranked runs stay visible with named reasons, led by `known_defective_data` (176) and `validation_not_clean` (33).

---

## Reject a passing result that ran no queries

Two corpus audits before our August 2026 preview taught us never to trust a green summary flag on its own.[^corpus]

First, we withdrew 60 legacy DataFrame bundles that reported `summary.validation=passed` after executing zero queries. Removing them left ten benchmark-scale groups below our three-platform floor, so we withdrew 17 truthful SQL bundles alongside them rather than present thin groups as broad comparisons.

A day later, a second audit caught 52 retained bundles whose summaries claimed `passed` or `partial` validation while the validation phase itself was `NOT_RUN`. We reclassified all 52 to `not_run`, kept their timings as unranked runs, and tightened admission so `passed` or `partial` requires a validation phase that actually executed.

---

## Find out why a run cannot be ranked

Every Explorer page reads the same static `results.duckdb` file that **Find runs** (`/results/query`) exposes under **Advanced SQL** (live counts grow after December 25, 2026 as new runs publish):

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

Inspect the full snapshot's ranking exclusion breakdown:

```sql
SELECT
  COALESCE(ranking_exclusion_reason, 'rankable') AS status,
  COUNT(*) AS results
FROM bench.results
GROUP BY 1
ORDER BY results DESC;
```

From **Find runs**, open any row's detail page, launch a comparison, or download the raw JSON bundle to audit the evidence outside the browser.

---

## References

[^snapshot]: [Deployed Results Explorer DuckDB snapshot](https://benchbox.dev/results/data/results.duckdb), inspected December 25, 2026 (654 admitted runs: 654 displayable, 652 comparable, 423 rankable).
[^compare-urls]: Live Compare pages: [TPC-H SF 0.1 DataFusion SQL vs Polars DataFrame (`48148fd6,4f21aafa`)](https://benchbox.dev/results/compare?ids=48148fd6,4f21aafa) and [DuckDB 1.5.5 TPC-DS SF 1 vs SF 10 (`ae5b321a,aab3af23`)](https://benchbox.dev/results/compare?ids=ae5b321a,aab3af23).
[^compare]: Compare page cohort suppression (`severeCohortMismatchReason`), **Before you compare**, and Hardware boundary logic in [`explorer/src/pages/Compare.tsx`](https://github.com/BenchBox-dev/benchbox-site/blob/fa8111b65b2a84b8228a2090d62ec5b4ef10bc37/explorer/src/pages/Compare.tsx) and **Comparison checks** in [`explorer/src/components/ComparabilityReceipt.tsx`](https://github.com/BenchBox-dev/benchbox-site/blob/fa8111b65b2a84b8228a2090d62ec5b4ef10bc37/explorer/src/components/ComparabilityReceipt.tsx).
[^cohort]: Six-field cohort lock and measurement-basis locking (`compareCohortMismatches`, `lockCrossRunBasis`) in [`explorer/src/lib/compareCohort.ts`](https://github.com/BenchBox-dev/benchbox-site/blob/fa8111b65b2a84b8228a2090d62ec5b4ef10bc37/explorer/src/lib/compareCohort.ts).
[^eligibility]: Display, comparison, and ranking eligibility rules and `EXCLUSION_LABELS` in [`explorer/src/lib/displayEligibility.ts`](https://github.com/BenchBox-dev/benchbox-site/blob/fa8111b65b2a84b8228a2090d62ec5b4ef10bc37/explorer/src/lib/displayEligibility.ts) and [`explorer/src/lib/compareExclusionReasons.ts`](https://github.com/BenchBox-dev/benchbox-site/blob/fa8111b65b2a84b8228a2090d62ec5b4ef10bc37/explorer/src/lib/compareExclusionReasons.ts).
[^summary]: Decision summary and ranking-blocked claim suppression (`buildCompareDecisionSummary`) in [`explorer/src/lib/compareSummary.ts`](https://github.com/BenchBox-dev/benchbox-site/blob/fa8111b65b2a84b8228a2090d62ec5b4ef10bc37/explorer/src/lib/compareSummary.ts).
[^corpus]: Historical August 2026 corpus correction record at the BenchBox v0.4.0 tag commit: [`results-data/CORPUS_NOTES.md`](https://github.com/BenchBox-dev/BenchBox/blob/f841b85f1d40cc2396f16fb185d1dfbb371ac1a3/results-data/CORPUS_NOTES.md).
