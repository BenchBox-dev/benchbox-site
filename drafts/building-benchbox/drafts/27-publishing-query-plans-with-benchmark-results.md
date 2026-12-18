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

Until November 2026, every result BenchBox published had its plan flags (`has_plans`, `plans_published`) set to false. The Results Explorer showed timings and nothing else.

PR #4153 changed that[^4153]. It added the first two bundles with a `.plans.json` companion: DuckDB 1.5.5 with 22 estimated `EXPLAIN` operator trees, and Polars 1.44.2 with 22 optimized lazy plans as text. Both are TPC-H SF 0.1 power runs on an Apple M4. A local Explorer build from those bundles marked both as having published plans.

SF means scale factor: how a benchmark sizes its data. The power run executes each of the 22 TPC-H queries once, one after another.

## What a plans companion holds

Each result bundle can have a `{run_id}.plans.json` file next to it. The Explorer's plan viewer loads it[^spec]. In the committed DuckDB companion the top level records how the capture went:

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

Each query entry has the operator tree and a fingerprint, a hash of the plan's shape. Two queries with the same fingerprint ran the same plan.

The plans are estimates from `EXPLAIN`, without `ANALYZE`. Capture runs outside the timer, so it does not change measured times. Publishing removes raw `EXPLAIN` text and local paths first[^4153].

To capture plans in your own run, add `--capture-plans`:

```bash
$ benchbox run --platform duckdb --benchmark tpch --scale 0.1 --capture-plans
```

## What readers can do with a plan

**Compare engines.** In the SF 0.1 bundles, Q1 is a DuckDB operator tree with a fingerprint and a Polars lazy plan as text. You can read how each engine chose to run the same query.

**Check how a fast result was produced.** DuckDB's companion records join types. Its 76 join nodes break down as 56 inner, 5 right, 2 left, 7 semi, 4 anti and 2 mark[^4153]. If a query is faster than you expected, the plan shows which join the engine chose.

**See whether two runs did the same work.** Same fingerprint, same plan. If a timing moved but the fingerprint did not, the plan did not change. Polars plans carry fingerprints only after the fix described below.

[PLACEHOLDER: screenshot of the Explorer plan viewer for one query, with the live URL. Confirm once the TPC-H SF 1 power-plan seed has merged.]

## Official runs execute the power test twice

An official TPC-H run executes the power test twice. In a recent seed run, both runs wrote the same plan key, `Q<n>#0:power`, so one entry mapped to two executions and seed intake refused the file as ambiguous[^5060].

PR #5060 keys the second run as `Q<n>#0:power:2`[^5060]. In the committed DuckDB SF 1 official seed bundle (`ad90e6eb`[^5120]), the plans companion holds 44 entries, 22 per run, in 153,633 bytes. The loader and the seed intake check look each execution up by run. Single-run files keep their keys.

The MCP plan tool follows the same keys. `test_type=power` returns the first run. `test_type=power:2` returns the second run, with that run's runtime. In seed bundle `ad90e6eb` (`BenchBox#5120`), Q1 ran in 43.42 ms for the first power run and 40.58 ms for the second, matching the result rows[^5120]. When a later run exists and you do not name one, `get_query_plan` returns the first run and lists `available_variants`, for example `["0:power", "0:power:2"]`[^5092].

[PLACEHOLDER: confirm in the live viewer that both runs' plans are shown. Until then, the two-run keys are verified for the companion file and the MCP tool only.]

Polars had a different problem. Its `EXPLAIN` text embeds a random UUID for each cache node and each top-k dynamic predicate, so the same plan fingerprinted differently on every iteration. BenchBox now replaces those identifiers with stable placeholders (`<id:0>`, `<id:1>`) before fingerprinting[^5060]. The same plan has the same fingerprint again.

## Do the plans describe the measured run?

They are estimates, and the spec says so. Official power plans are `EXPLAIN` estimates taken after the timed work. For TPC-H, the refresh functions have already run by then[^spec].

We tested whether that matters. With a fixed seed on DuckDB TPC-H SF 1, we compared an unrefreshed run with the first and second power runs of a refreshed official run. 0 of 22 plan fingerprints differ. We ran this as rehearsal evidence for #5060, so it is one check on one engine and scale.

Capture cost is measured separately. The plan capture measurement runs three paired samples with capture on and off. A report counts only if every capture-on sample is within the 2,000,000-byte viewer cap, viewable, complete and verified, and the median added wall time is within 10%[^5072]. The measurement run at BenchBox commit `191d85ebc1` used DuckDB at SF 1[^run]:

| Benchmark | Median added wall time | Samples | Plans file | Entries | Capture failures |
| --- | --- | --- | --- | --- | --- |
| TPC-H | +1.62% | 14.75%, 1.62%, 0.86% | about 155 KB | 44 | 0 |
| TPC-DS | +2.06% | 13.35%, 0.17%, 2.06% | about 800 KB | 103 | 0 |

All 103 TPC-DS entries were verified. The first sample of each benchmark ran capture-on first on a cold runner, which explains the large first value, so we report medians.

## A related fix for scores

`power_at_size` now returns no score when the final power iteration repeats a query ID, includes an ID outside the benchmark, or lists the same query under an integer and a string ID. Before, it only counted distinct IDs[^5096].

Median results also merged rows by stream number as well as query ID, which produced two rows per query for some runs. They now merge per query ID. Five published TPC-H medians changed, for example DuckDB 1.5.5 at SF 1 (power only) from 92260.08 to 89514.41. Per-bundle scores of all 860 committed bundles did not change[^5096].

## How the data reaches the site

Seed data PRs carry large bundle files that CI produces. They now open as drafts and are marked ready once the results-data check passes, so review reads the metadata while CI attests the data bytes[^5090]. A follow-up fix gave the handoff job the permission GitHub requires to mark a PR ready[^5103]. We have exercised this path on a real seed PR: it opened as a draft, seed intake and results-data passed, the handoff marked it ready, and the hosted review reported the data as attested by results-data and not read.

## What is still open

Official SF 1 DuckDB cells capture power plans only. A plan for every throughput stream would make the companions larger than the plan viewer loads[^spec]. The other official SF 1 cells capture no plans.

[PLACEHOLDER: link to the TPC-H SF 1 power plans on benchbox.dev once the seed run has merged.]

Run `--capture-plans` on your own benchmark and compare your plans against ours. Open an issue if a plan looks wrong.

[^4153]: [PR #4153: publish the first TPC-H bundles with captured query plans](https://github.com/BenchBox-dev/BenchBox/pull/4153), merged 2026-11-12.
[^5060]: [PR #5060: key second-run power plans and keep Polars plan text stable](https://github.com/BenchBox-dev/BenchBox/pull/5060), merged 2026-12-16.
[^5072]: [PR #5072: check every capture-on sample in the plan capture measurement](https://github.com/BenchBox-dev/BenchBox/pull/5072), merged 2026-12-16.
[^5092]: [PR #5092: report later run variants from get_query_plan](https://github.com/BenchBox-dev/BenchBox/pull/5092), merged 2026-12-16.
[^5096]: [PR #5096: reject duplicate power query rows and merge median rows per query](https://github.com/BenchBox-dev/BenchBox/pull/5096), merged 2026-12-17.
[^5090]: [PR #5090: open seed PRs as drafts until results-data passes](https://github.com/BenchBox-dev/BenchBox/pull/5090), merged 2026-12-16.
[^5103]: [PR #5103: let the intake handoff mark seed PRs ready](https://github.com/BenchBox-dev/BenchBox/pull/5103), merged 2026-12-17.
[^5120]: [PR #5120: add seed corpus bundles from run 3120](https://github.com/BenchBox-dev/BenchBox/pull/5120), merged 2026-12-17 (DuckDB TPC-H SF 1 bundle `ad90e6eb` and `.plans.json` companion).
[^run]: GitHub Actions run 49769999407 (Seed Corpus, plan capture measurement), 2026-12-16, at BenchBox commit `191d85ebc1`; the per-sample report is in the run's artifacts.
[^spec]: `results-data/SEED_CORPUS_SPEC.md`, "Query plans" section, in the BenchBox repository.
