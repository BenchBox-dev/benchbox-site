---
title: "How the Results Explorer qualifies comparisons"
series: building-benchbox
post_number: 17
type: architecture-design
tags: [benchbox, results-explorer, benchmarking, comparability, validation]
status: DRAFTED
---

# Outline: How the Results Explorer qualifies comparisons

## Purpose

Explain how the live BenchBox Results Explorer separates display, comparison,
and ranking, suppresses unsupported winner claims, and exposes recorded run
differences under **Comparison checks**. Companion to published Post 16
(`2026-09-15-results-explorer-introduction.html`), which covers the Explorer
tour, DuckDB-WASM architecture, and PR submission workflow.

## Audience

- Data engineers reading public benchmark comparisons.
- Maintainers designing transparent results sites.
- BenchBox users who want to audit the published DuckDB snapshot.

## Thesis

Displaying a timing, comparing two runs, and ranking a leaderboard are separate
decisions. The Results Explorer enforces matching cohorts, shared timing bases,
and query overlap before naming a winner, and surfaces every remaining
difference beside the numbers.

## Evidence boundary

- UI and eligibility logic: `benchbox-site` commit `fa8111b65b2a84b8228a2090d62ec5b4ef10bc37`
  (`Compare.tsx`, `ComparabilityReceipt.tsx`, `compareCohort.ts`,
  `displayEligibility.ts`, `compareExclusionReasons.ts`, `compareSummary.ts`).
- Corpus corrections: historical August 2026 audit in BenchBox `v0.4.0`
  `results-data/CORPUS_NOTES.md`.
- Snapshot figures: deployed `results.duckdb` inspected December 25, 2026
  (654 admitted, 654 displayable, 652 comparable, 423 rankable). Note that live
  counts grow after December 25, 2026.
- Live Compare pairs: `48148fd6,4f21aafa` (TPC-H SF 0.1 power, DataFusion
  55.0.0 SQL vs Polars 2.1.0 DataFrame) and `ae5b321a,aab3af23` (DuckDB 1.5.5
  TPC-DS SF 1 vs SF 10).
- Keep warnings distinct from hard gates: benchmark, scale factor, phase,
  stream count, shared valid query coverage, and rank safety suppress winner
  claims; versions, execution mode, tuning, validation, and hardware differences
  appear as visible warnings.

## Structure and word budget

Target: 1,300-1,500 body words. Every section header is an imperative
instruction to the reader.

### 1. Keep workload metadata attached to every timing (~160 words)

- Open with two bare timings (12 ms vs 31 ms) and why metadata must stay
  attached.
- Introduce the live TPC-H SF 0.1 pair (DataFusion 55.0.0 SQL vs Polars 2.1.0
  DataFrame, December 17, 2026).

### 2. Separate comparison warnings from hard gates (~320 words)

- Walk through the mixed-mode pair (`48148fd6,4f21aafa`) with screenshots of
  **Before you compare**, Hardware boundary, and **Comparison checks**
  (including `Not recorded` staying outside the warning count).
- Contrast with the DuckDB 1.5.5 TPC-DS SF 1 vs SF 10 scale-mismatch pair
  (`ae5b321a,aab3af23`) where winner claims are suppressed.
- Summarize rules in a compact 6-row table.

### 3. Split qualification into display, comparison, and ranking (~360 words)

- Four-stage ASCII flow: admission -> display / comparison / ranking.
- Explain six-field cohort and timing-basis locking plus shared valid query
  coverage (>= 2 shared valid queries and >= 50% per-run coverage) in plain
  English without dumping 16 internal enum keys or incomplete TypeScript.
- Report December 25, 2026 layer counts (654 / 654 / 652 / 423) and top
  ranking-exclusion causes.

### 4. Require proof of execution at admission (~160 words)

- Concise two-paragraph postmortem of the August 2026 corpus corrections (60
  zero-query DataFrame bundles + 17 SQL bundles withdrawn for the 3-platform
  floor; 52 `NOT_RUN` validation summaries reclassified).

### 5. Query the same qualification rules in Find runs (~180 words)

- Two executable SQL queries for `/results/query` (TPC-H SF 0.1 cohort split
  and snapshot-wide `ranking_exclusion_reason` counts), noting that live counts
  grow after December 25, 2026.

### 6. Surface every difference instead of hiding runs (~60 words)

- Short two-sentence wrap-up tying cohort locks and visible warnings back to
  transparent comparisons.

## Editorial risks

- Verify live Compare URLs (`48148fd6,4f21aafa`, `ae5b321a,aab3af23`) still
  resolve cleanly right before lifting `hold:`.
- Do not turn receipt warnings into hard eligibility gates.
- Do not claim the 17 cohort-floor SQL withdrawals were invalid.
- Avoid redundant `"X is Y, not Z"` denials and internal raw enum dumps.
