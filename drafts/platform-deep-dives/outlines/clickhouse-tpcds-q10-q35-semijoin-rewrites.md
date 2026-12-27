# Outline: Rewriting TPC-DS Q10 and Q35 for ClickHouse

**Post type:** Technical challenge (Style Guide post type 4), platform deep-dive series.
**Target length:** 1,600-2,000 words (7 sections) plus two SQL snippets (before/after) and one results table.
**Audience:** Data engineers running TPC-DS or writing dialect adapters for ClickHouse. They know SQL and `EXISTS`; they may not know how ClickHouse plans correlated subqueries or when a benchmark rewrite preserves exact answers.
**Status:** Plan only. Do not draft until experiments E1-E5 run and E3 multiset equivalence passes.

## Thesis

At TPC-DS SF 1 on ClickHouse 25.8 under a 5.25 GiB container cap, Q10 fails as written (ClickHouse memory-limit error Code 241 at 4.67 GiB), while Q35 shares the exact same three-`EXISTS` predicate shape. Rewriting those correlated `EXISTS` predicates into `IN` semi-joins brings memory under the cap while preserving exact answers, yet the same rewrite breaks on `NOT EXISTS` queries like Q69 because `NOT IN` fails on nullable keys.

## Planning-depth record (REVIEW-DEPTH-001)

- **L1 (obvious angle):** "ClickHouse fails Q10 and Q35; here are the rewrites."
- **L2 (blind spots to guard against):**
  - *Cap-conditional:* Q10 passes un-rewritten at 12 GiB on ClickHouse 25.8 and fails at 4.67 and 7.10 GiB. State the memory envelope in the TL;DR.
  - *Equivalence unproven until E3:* Existing tests check SQL shape across 3 seeds, not result equivalence. Do not claim identical answers until E3 passes.
  - *TPC-DS labeling:* State plainly how BenchBox labels dialect rewrites against `_sources/tpc-ds/specification/specification_4.0.0.pdf`.
  - *NULL boundary:* Fact keys (`ss_customer_sk`, etc.) are nullable. `EXISTS -> IN` is safe in positive `WHERE` predicates (check ClickHouse's `transform_null_in` behavior), while `NOT EXISTS -> NOT IN` (Q69) returns empty sets on NULLs. Include E5 to make this teachable boundary concrete.
  - *Version drift (E4 contingency):* ClickHouse 26.8 (`26.8.46.6`, current core CI) improves correlated-subquery execution. **If E4 shows ClickHouse 26.8 already runs Q10 un-rewritten inside 5.25 GiB, pivot the thesis to "why dialect rewrites need version-retirement checks" rather than framing the rewrite as permanently required.**
- **L3 (reframe):** Q35 was fixed in August (#1906) and Q10 six weeks later (#2879) despite sharing the identical predicate shape. Frame the post around auditing predicate shapes across all 99 templates rather than patching crashes one by one.

## Evidence ledger

| Claim | Source |
| --- | --- |
| Three correlated `EXISTS` per query (store, web, catalog sales joined to `date_dim`) | `_sources/tpc-ds/query_templates/query10.tpl`, `query35.tpl` |
| `benchbox-sqlglot` syntax-tree rewrite `correlated_exists_to_in` (`expected: 3`, migrated from regex in PR #3295) applies to base ClickHouse queries only and fails closed on shape drift | `benchbox/core/tpcds/benchmark/runner.py` |
| Q35 rewrite landed 2026-08-25; Q10 on 2026-10-10 | commits `0f915fd5e`, `3c1862f57` |
| Q10 failed with Code 241 (`maximum: 4.67 GiB`) across all iterations; needs >7.1 GiB, passes at 12 GiB; Q69 needs 4.7-7.1 GiB (ClickHouse 25.8, SF 1, seed 42) | `docs/development/tuning-adr-003-baseline-and-single-renderer.md`, `docs/operations/uat-framework.md` |

Not yet supported (must run before drafting): `EXPLAIN` output for original vs rewritten plans, Q35 before/after numbers, E3 multiset equivalence across seeds 1-3, E4 ClickHouse 26.8 check, and TPC-DS spec citation.

## Experiments (run before drafting)

Run fixed SF 1 data and identical seeded SQL forms on ClickHouse 25.8 and 26.8 (`26.8.46.6`) using a research-only direct-execution harness wrapped with `tests/uat/clickhouse_memory.py` (do not cite commit-message timings):

| ID | Question | Method | Output |
| --- | --- | --- | --- |
| E1 | Does each form fit each cap? | Q10 and Q35, original vs rewritten, caps 4, 5.25, 8, 12 GiB | Pass/fail, peak GiB, median ms |
| E2 | What changes in the plan? | `EXPLAIN PLAN`, `EXPLAIN PIPELINE`, `system.query_log` rows read | Trimmed plans + 1-sentence summary |
| E3 | Identical answers? | Original at 12 GiB vs rewritten at 5.25 GiB, multiset comparison (exact rows and duplicate counts ignoring sort order) across seeds 1-3 | Pass/fail per seed + diff log |
| E4 | Still needed on ClickHouse 26.8+? | Repeat E1 at 5.25 GiB on ClickHouse 26.8 | Version comparison row |
| E5 | Where does it break? | Q69 un-rewritten at 5.25/8 GiB + hand-written `NOT IN` against nullable fact key | Concrete NULL result paragraph |

*Contingencies:* If E1 shows Q35 passes un-rewritten at 5.25 GiB, frame Q35 as a consistency rewrite and Q10 as the memory case. If E4 shows ClickHouse 26.8 passes Q10 un-rewritten at 5.25 GiB, pivot the post to version-retirement auditing for dialect rewrites.

## Post outline (7 sections, 1,600-2,000 words)

- **Title (43 chars):** `Rewriting TPC-DS Q10 and Q35 for ClickHouse`
- **Tags:** `[tpc-ds, clickhouse, query-rewrite, semi-join, memory, dialect-translation, benchmarking, methodology]`
- **Terms to gloss on first use:** ClickHouse's memory-limit error (Code 241), correlated subquery, semi-join, syntax-tree rewrite, fail closed (stops with an error instead of emitting unverified SQL), TPC-DS query generator (`dsqgen`) parameter, multiset comparison, `transform_null_in`.

### 1. Reproduce the 4.67 GiB ClickHouse failure on Q10 (~180 words)

Open directly on the concrete crash (Q10, Code 241, 4.67 GiB cap, ClickHouse 25.8, SF 1), define correlated subquery and semi-join inline, and state what the post proves (memory envelope, equivalence, and the `NOT EXISTS` boundary).

### 2. Spot the shared correlated EXISTS pattern in Q10 and Q35 (~220 words)

Compare Q10 and Q35 side by side (same `store AND (web OR catalog)` `EXISTS` shape and `date_dim` join; different outer filters and aggregates) in one compact table without printing full 70-line SQL files.

### 3. Measure the memory floor and inspect the ClickHouse plan (~300 words)

Show the E1 cap-sweep table (original vs rewritten, plus E4 ClickHouse 26.8 results) and explain what E2's `EXPLAIN` output and rows-read counters actually show. Keep framing neutral (note Q10 passes un-rewritten at 12 GiB).

### 4. Rewrite correlated EXISTS into IN semi-joins safely (~240 words)

Show one concise before/after SQL predicate snippet and describe the other two substitutions in prose. Summarize BenchBox's fail-closed `benchbox-sqlglot` syntax-tree rewrite (`expected: 3`, migrated from regex) in two crisp sentences without turning it into PR archaeology.

### 5. Verify result equivalence, TPC-DS labeling, and the NOT EXISTS boundary (~340 words)

Explain why `EXISTS -> IN` preserves results in positive `WHERE` clauses (referencing `transform_null_in`), report E3 multiset results across seeds 1-3, state how BenchBox labels dialect rewrites under TPC-DS 4.0.0 rules, and demonstrate the E5 `NOT IN` NULL failure on Q69 showing why BenchBox leaves `NOT EXISTS` queries untouched.

### 6. Audit all 99 templates by predicate shape (~180 words)

Tell the Q35-to-Q10 six-week gap story and summarize which of the 99 TPC-DS templates share correlated `EXISTS` shapes (using existing inventory only).

### 7. Reproduce the runs and verify the limits (~250 words)

Combine hardware, ClickHouse builds, container caps, seeds, SF 1 limits, the BenchBox command for rewritten Q10/Q35, the research harness note for original SQL, and citations (TPC-DS 4.0.0, ClickHouse `IN` / `transform_null_in` / correlated-subquery docs with access dates).

## Open decisions

1. **Series placement:** Keep in `platform-deep-dives` (ClickHouse plan focus) or move to `building-benchbox` (dialect-override architecture and shape-audit focus, moving Section 6 earlier).
2. **E5 inclusion:** Committed to including the Q69 `NOT IN` NULL demonstration as the core SQL craft takeaway.
3. **Gate:** Hold drafting until E1-E5 complete and E3 equivalence passes.

## Next step

Run E1-E5, record evidence in `../research/clickhouse-tpcds-q10-q35-verification-<date>.md`, then draft.
