---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: building-benchbox
post_number: 27
type: technical-challenge
requires_release: 0.6.0
tags: benchbox, query-plans, tpc-h, duckdb, polars, results-explorer, mcp, methodology
meta_description: "BenchBox now publishes captured query plans next to benchmark results. How the plans are captured, keyed, checked and published, and what they let you verify."
---

# Publishing Query Plans With Benchmark Results

> A timing tells you how long a query took. A plan tells you what the engine did. BenchBox now publishes both.

**TL;DR**: Published BenchBox results can carry a plans companion file with one captured query plan per query. Readers can compare engines, check how a fast result was produced, and see whether two runs of the same query did the same work. Official TPC-H power runs execute the power test twice, so both runs' plans are now kept under separate keys. Capturing plans added a median of +1.62% wall time on TPC-H and +2.06% on TPC-DS at SF 1 on DuckDB.

---

## Where this started

Until November 2026, every published BenchBox result carried `has_plans: false` and `plans_published: false`. The Results Explorer showed timings and nothing else.

The first two `.plans.json` companions landed in November 2026[^4153]: a DuckDB 1.5.5 run with 22 estimated `EXPLAIN` operator trees, and a Polars 1.44.2 run with 22 optimized lazy plans as text, both from TPC-H SF 0.1 power runs on an Apple M4. A scale factor (SF) sets dataset size; the power run executes all 22 TPC-H queries once in sequence.

## What a plans companion holds

Each result bundle can sit beside a `{run_id}.plans.json` companion loaded by the Explorer's plan viewer[^spec]. In the committed DuckDB companion, the top level summarizes the capture:

```json
{
  "version": "2.4",
  "run_id": "d24969ea",
  "plans_captured": 22,
  "capture_failures": 0,
  "truncated": false,
  "queries": { "1": { "fingerprint": "b2193fe6...", "iteration": 3, "capture_time_ms": 1.0, "plan": { } } }
}
```

Each query entry stores the operator tree and a fingerprint (a hash of the plan's shape), so matching fingerprints mean matching plans. Capture runs `EXPLAIN` without `ANALYZE` outside the query timer, leaving measured runtimes untouched. Before publishing, BenchBox strips raw `EXPLAIN` text and local file paths[^4153].

Add `--capture-plans` to collect plans on your own run:

```bash
$ benchbox run --platform duckdb --benchmark tpch --scale 0.1 --capture-plans
```

## What readers can do with a plan

- **Compare engines.** On Q1 in the SF 0.1 bundles, you can read DuckDB's operator tree beside Polars's optimized lazy plan and see how each engine structured the same query.
- **Verify how a fast run worked.** DuckDB's companion records join types explicitly (76 join nodes across the 22 queries: 56 inner, 5 right, 2 left, 7 semi, 4 anti, and 2 mark[^4153]). When a query runs faster than expected, the plan shows the join strategy behind the time.
- **Check whether two runs did the same work.** When a timing shifts while the fingerprint stays constant, the plan did not change (Polars plans carry stable fingerprints after the normalization fix below).

[PLACEHOLDER: screenshot of the Explorer plan viewer for one query, with the live URL, once BenchBox #5124 publishes the TPC-H SF 1 power-plan seed.]

## Official runs execute the power test twice

An official TPC-H run executes the power test twice. Initially, both runs wrote the same plan key (`Q<n>#0:power`), mapping two executions onto one entry until seed intake rejected the file as ambiguous[^5060].

BenchBox now keys the second run as `Q<n>#0:power:2`, leaving single-run keys unchanged[^5060]. In the committed DuckDB SF 1 official seed bundle (`ad90e6eb`[^5120]), the plans companion stores 44 entries (22 per run) in 153,633 bytes, and both the loader and intake checks look up each execution by run.

The MCP `get_query_plan` tool uses the same keys: `test_type=power` returns the first run and `test_type=power:2` returns the second with its runtime. In seed bundle `ad90e6eb`, Q1 took 43.42 ms in the first power run and 40.58 ms in the second, matching the result rows[^5120]. When you omit the run variant on a multi-run bundle, `get_query_plan` returns the first run and lists `available_variants` (for example, `["0:power", "0:power:2"]`)[^5092].

[PLACEHOLDER: confirm in the live Explorer viewer that both power runs display once BenchBox #5124 deploys; until then, two-run keys are verified in the companion file and MCP tool only.]

Polars plans hit a different snag: its `EXPLAIN` output embeds random UUIDs for cache nodes and top-k dynamic predicates, so identical plans hashed to different fingerprints on every iteration. BenchBox now replaces those UUIDs with deterministic placeholders (`<id:0>`, `<id:1>`) before fingerprinting, restoring stable plan hashes[^5060].

## Do the plans describe the measured run?

Official power plans are `EXPLAIN` estimates captured after the timed work; for TPC-H, the refresh functions have already run by then[^spec].

To test whether refresh shifts the plans, we compared an unrefreshed DuckDB TPC-H SF 1 run against both power runs of a refreshed official run using the same seed: 0 of 22 fingerprints differed. That rehearsal check covers one engine and scale, not every workload[^5060].

Capture overhead is measured separately across three paired capture-on and capture-off samples. A run passes only when every capture-on companion stays under the 2,000,000-byte viewer cap, parses cleanly, and keeps median added wall time within 10%[^5072]. On DuckDB at SF 1 (BenchBox commit `191d85ebc1`[^run]):

| Benchmark | Median added wall time | Samples | Plans file | Entries | Capture failures |
| --- | --- | --- | --- | --- | --- |
| TPC-H | +1.62% | 14.75%, 1.62%, 0.86% | about 155 KB | 44 | 0 |
| TPC-DS | +2.06% | 13.35%, 0.17%, 2.06% | about 800 KB | 103 | 0 |

All 103 TPC-DS entries verified cleanly. The first sample in each benchmark ran capture-on first on a cold runner, which drove the high initial reading; medians reflect steady capture cost.

## What is still open

Official SF 1 DuckDB cells capture power plans only, because saving plans for every throughput stream would push companion files past the viewer's size cap[^spec]. Other official SF 1 cells do not yet capture plans.

[PLACEHOLDER: link to the live TPC-H SF 1 power plans on benchbox.dev once BenchBox #5124 deploys.]

Run `--capture-plans` on your own benchmark, compare your plans against ours, and [open an issue](https://github.com/BenchBox-dev/BenchBox/issues) if a plan looks wrong.

[^4153]: [PR #4153: publish the first TPC-H bundles with captured query plans](https://github.com/BenchBox-dev/BenchBox/pull/4153), merged 2026-11-12.
[^5060]: [PR #5060: key second-run power plans and keep Polars plan text stable](https://github.com/BenchBox-dev/BenchBox/pull/5060), merged 2026-12-16.
[^5072]: [PR #5072: check every capture-on sample in the plan capture measurement](https://github.com/BenchBox-dev/BenchBox/pull/5072), merged 2026-12-16.
[^5092]: [PR #5092: report later run variants from get_query_plan](https://github.com/BenchBox-dev/BenchBox/pull/5092), merged 2026-12-16.
[^5120]: [PR #5120: add seed corpus bundles from run 3120](https://github.com/BenchBox-dev/BenchBox/pull/5120), merged 2026-12-17 (DuckDB TPC-H SF 1 bundle `ad90e6eb` and `.plans.json` companion).
[^run]: GitHub Actions run 49769999407 (Seed Corpus, plan capture measurement), 2026-12-16, at BenchBox commit `191d85ebc1`; the per-sample report is in the run's artifacts.
[^spec]: `results-data/SEED_CORPUS_SPEC.md`, "Query plans" section, in the BenchBox repository.
