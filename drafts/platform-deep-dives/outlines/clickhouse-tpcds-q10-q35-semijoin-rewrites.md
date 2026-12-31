# Outline: Rewriting TPC-DS Q10 and Q35 for ClickHouse

**Post type:** Technical challenge (`platform-deep-dives` or `generating-data-and-queries`).
**Target length:** 1,500-1,900 words (7 sections).
**Title (43 chars):** `Rewriting TPC-DS Q10 and Q35 for ClickHouse`
**Tags:** `[tpc-ds, clickhouse, query-rewrite, semi-join, memory, dialect-translation, benchmarking, methodology]`
**Status:** Plan only. Do not draft until experiments E1-E5 run and E3 multiset equivalence passes.

**Hypotheses to test (not established until E1-E5 complete):**
- At TPC-DS SF 1 (seed 42, measured October 2026) on ClickHouse 25.8 (`docs/operations/uat-framework.md:961-965`), Q10 needed more than 7.1 GiB usable memory (`OvercommitTracker` Code 241 kills at 4.67 GiB and 7.10 GiB usable limits under smaller container caps) and passed under a 12 GiB container cap; Q69 needed 4.7 to 7.1 GiB usable, and Q35 shares Q10's three-`EXISTS` predicate shape.
- *Hypothesis 1 (memory):* Rewriting correlated `EXISTS` into `IN` semi-joins reduces peak memory below a 5.25 GiB container cap (~4.67 GiB usable) on ClickHouse 25.8 (and possibly 26.8).
- *Hypothesis 2 (equivalence):* The positive `WHERE` rewrite preserves exact multiset answers across seeds 1-3 (both unlimited and with `LIMIT 100`), whereas `NOT EXISTS -> NOT IN` (Q69) changes answers on nullable keys depending on ClickHouse's `transform_null_in` setting.

## Verify ClickHouse memory and NULL behavior before drafting

Run fixed SF 1 data and identical seeded SQL forms on ClickHouse 25.8 and 26.8 (`26.8.46.6`) using a research-only direct-execution harness wrapped with `tests/uat/clickhouse_memory.py` (never cite commit-message timings):

| ID | Question | Method | Required output |
| --- | --- | --- | --- |
| E1 | Does each form fit each cap? | Q10 and Q35, original vs rewritten, container caps 4, 5.25, 8, 12 GiB (recording both container cap and effective usable limit) | Pass/fail, peak GiB, median ms |
| E2 | What changes in the plan? | `EXPLAIN PLAN`, `EXPLAIN PIPELINE`, `system.query_log` rows read | Trimmed plans + 1-sentence summary |
| E3 | Are answers identical? | Original at 12 GiB container cap vs rewritten at 5.25 GiB container cap; compare **both** unlimited result multisets (dropping `LIMIT 100`) and the actual limited queries across seeds 1-3 | Pass/fail per seed (unlimited + limited) + diff log |
| E4 | Still needed on ClickHouse 26.8+? | Repeat E1 at 5.25 GiB container cap on ClickHouse 26.8 | Version comparison row |
| E5 | How does ClickHouse treat NULLs in `IN` / `NOT IN`? | Q69 (run at >= 8 GiB / 12 GiB container cap so it clears its 4.7-7.1 GiB memory floor) and synthetic NULL probes with NULLs on **both** left and right sides under `transform_null_in = 0` and `transform_null_in = 1` | Concrete NULL truth table + Q69 result |

**Contingencies (keep all drafted conclusions conditional on E1-E5 outcomes):**
- If E1 shows Q35 passes un-rewritten at 5.25 GiB, frame Q35 as a consistency rewrite and Q10 as the memory case.
- If E4 shows ClickHouse 26.8 already runs Q10 un-rewritten inside 5.25 GiB, pivot the post to version-retirement auditing for dialect rewrites.

**Proposed article sections:**

## 1. Reproduce the ClickHouse memory failure on Q10 (~180 words)
Open directly on the ClickHouse 25.8 Code 241 kills at 4.67 and 7.10 GiB usable memory (passing under a 12 GiB container cap), gloss correlated subquery and semi-join inline, and state what E1-E5 establish.

## 2. Spot the shared correlated EXISTS pattern in Q10 and Q35 (~220 words)
Compare Q10 and Q35 side by side (same `store AND (web OR catalog)` `EXISTS` shape and `date_dim` join) in one compact table without printing full 70-line SQL files.

## 3. Measure the memory floor and inspect the ClickHouse plan (~300 words)
Show the E1/E4 cap-sweep table (ClickHouse 25.8 and 26.8, distinguishing container cap from usable limit) and summarize what E2's `EXPLAIN` plans and rows-read counters show.

## 4. Rewrite correlated EXISTS into IN semi-joins safely (~240 words)
Show one concise before/after SQL snippet and explain BenchBox's fail-closed `benchbox-sqlglot` syntax-tree rewrite (`correlated_exists_to_in`, `expected: 3`) concisely.

## 5. Test multiset equivalence, TPC-DS labeling, and NULL semantics (~340 words)
Report E3 unlimited and limited multiset equivalence across seeds 1-3, explain how BenchBox labels dialect rewrites against `_sources/tpc-ds/specification/specification_4.0.0.pdf`, and show E5's ClickHouse `IN`/`NOT IN` behavior with NULLs on both sides under `transform_null_in = 0` and `1` (explaining why BenchBox leaves `NOT EXISTS` queries like Q69 untouched).

## 6. Audit all 99 templates by predicate shape (~180 words)
Use the six-week gap between Q35 (#1906) and Q10 (#2879) to show why dialect rewrites should audit predicate shapes across the whole benchmark.

## 7. Reproduce the runs and verify the limits (~220 words)
Record hardware, ClickHouse builds, container caps, seeds, SF 1 limits, BenchBox CLI command for rewritten Q10/Q35, research harness note for original SQL, and ClickHouse `IN` / `transform_null_in` citations.

**Pre-draft gate:** Run E1-E5, record evidence in `../research/clickhouse-tpcds-q10-q35-verification-<date>.md`, choose final series placement (`platform-deep-dives` vs `generating-data-and-queries`), then draft.
