# Outline: publishing query plans with benchmark results

**Series / type**: building-benchbox, technical-challenge (matches post 23's front matter). Target 900-1,200 words.
**Audience**: people who read benchmark results and want to know why a number is what it is.

## Title options

1. Publishing Query Plans With Benchmark Results (chosen, 46 characters)
2. Every Benchmark Number Needs Its Query Plan
3. Query Plans Next to the Timings: How BenchBox Publishes Them

## Thesis

A timing says how fast a query ran; a published plan says what the engine did, so readers can compare engines, sanity-check a fast result and see whether two runs did the same work.

## Sections and evidence

1. **Where this came from** (inspiration first)
   - Until #4153, every published result had `has_plans` and `plans_published` false. #4153 added the first two bundles with a `.plans.json` companion: DuckDB 1.5.5 (22 estimated `EXPLAIN` operator trees with fingerprints) and Polars 1.44.2 (22 optimized lazy plans as text), TPC-H SF 0.1, Apple M4. Merged 2026-11-12.
   - Source: PR #4153 body.
2. **What a plan companion holds**
   - A `{run_id}.plans.json` next to each bundle, loaded by the Explorer plan viewer. Real example from the committed DuckDB bundle: top-level `version`, `run_id`, `plans_captured: 22`, `capture_failures: 0`, `truncated: false`; per query an entry with `fingerprint`, `iteration`, `capture_time_ms` and the operator tree.
   - Plans are estimated `EXPLAIN`, no `ANALYZE`, captured outside the timer. Plans are sanitized and anonymized before publication.
   - Sources: `results-data/bundles/tpch_sf01_duckdb_sql_20261111_213030_d24969ea.plans.json`, `results-data/SEED_CORPUS_SPEC.md` ("Query plans"), #4153.
3. **Why it helps readers** (short, concrete)
   - Compare engines: DuckDB tree with fingerprints vs Polars lazy plan text for the same query (Q1 in the bundles).
   - Check a fast result used a sensible plan: join types are recorded (76 join nodes: 56 inner, 5 right, 2 left, 7 semi, 4 anti, 2 mark in #4153).
   - See run-to-run stability: fingerprint identical means same plan.
   - Sources: #4153, committed companions.
4. **Official runs execute the power test twice**
   - #5060: both runs wrote `Q<n>#0:power`, intake refused it as ambiguous. Second run is now `Q<n>#0:power:2`; 44 entries (22 per run), 154,755 bytes for the SF 1 DuckDB cell. MCP `get_query_plan` selects a run with `test_type=power:2`; #5092 adds `available_variants` when a later run exists. Q1: 13.35 ms first run, 16.07 ms second run, matching result rows (#5060 verification).
   - Polars plan text carried random UUIDs for cache nodes and top-k predicates, so the same plan fingerprinted differently. #5060 replaces them with `<id:0>`, `<id:1>` placeholders before fingerprinting.
5. **Do the plans describe the measured run?**
   - They are estimates taken after the timed work; for TPC-H the refresh functions have run. #5060 check: one DuckDB SF 1 run without refresh vs an official run with the same seed: all 22 fingerprints match across unrefreshed, first and second power run.
   - Overhead: #5072 measures three paired capture-on/off samples; a report qualifies only if each sample is within the 2,000,000-byte viewer cap, viewable, complete and verified, and median added wall time is within 10%. The numbers "+1.6% TPC-H, +2.1% TPC-DS" were in the brief but I could not find them in #5072, the repo or its comments: mark as placeholder or drop.
6. **Trusting scores** (one short paragraph)
   - #5096: `power_at_size` returns no score if the final power iteration repeats a query ID, has an ID outside the benchmark set, or lists one query under integer and string IDs. Medians merge per normalized query ID. Five published TPC-H medians changed (table in PR); per-bundle scores of all 860 bundles unchanged.
7. **How seed data reaches the site**
   - Seed PRs open as drafts (#5090); handoff marks them ready after `results-data` passes (#5090, #5103 fixed a token permission). Review reads metadata, CI attests the data bytes.
   - Live proof of this path is pending (next seed dispatch), so say "the path is merged" not "it has run".
8. **Try it / limits**
   - Command: `benchbox run ... --capture-plans` (flag from #4153). Official SF 1 DuckDB cells capture power plans only; other official SF 1 cells capture none (spec on develop).
   - Placeholder: Explorer plan viewer screenshot and URL for the TPC-H SF 1 power plans (seed not merged).

## Unverified / open
- +1.6% / +2.1% overhead figures: not found in any source I read.
- Whether run-qualified keys survive the publish step (#4153 says publish rewrites keys to the bare query id; #5060 and the spec say the seed companion keeps `:power:2`). Needs owner confirmation before the draft says readers see both runs in the viewer.
- Live site claims, screenshots, URLs: placeholders.
- Local clone of BenchBox is 80 commits behind origin/develop; spec text for official cells was read from origin/develop.
