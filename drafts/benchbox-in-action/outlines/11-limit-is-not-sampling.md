# Post outline: LIMIT Is Not Sampling: What You Save and What You Lose

- **Series:** `benchbox-in-action`, post 11 (`drafts/benchbox-in-action/drafts/11-limit-is-not-sampling.md`)
- **Audience:** Data engineers and analytics practitioners developing SQL against large or expensive datasets.
- **Type:** `technical-challenge`
- **Target length:** ~2,200-2,600 words
- **Release gate:** `requires_release: 0.6.1` (added in core PR #5152 after v0.6.0; lives in `drafts/` on `next` until the release containing it ships and Joe sets the publication date).
- **Title:** `LIMIT Is Not Sampling: What You Save and What You Lose` (54 chars, under 60-char target).
- **Central thesis:** Returning fewer rows, reading fewer bytes, spending less money, and getting a representative sample are four different outcomes. `LIMIT` gives you the first and often none of the other three.

## Narrative arc and section plan

1. **Hook & TL;DR (~200 words)**
   - Open with the everyday query-development habit: tacking `LIMIT 100` onto an exploratory analytical query on a large warehouse table, expecting a cheap, quick check.
   - Explain the origin: we started by looking at BigQuery's `TABLESAMPLE SYSTEM` to cut analytical development cost, then built a cross-platform Read Primitives benchmark to measure what each sampling pattern actually saves and loses.
   - State the four separate outcomes clearly.
   - Visual 1 (hero diagram, `sampling_four_outcomes.{svg,png}`): 4-outcome separation matrix across `LIMIT 100`, `WHERE RANDOM()`, `TABLESAMPLE BERNOULLI`, `TABLESAMPLE SYSTEM`, `ORDER BY RANDOM() LIMIT`, hybrid `SYSTEM + RAND + LIMIT`, and ClickHouse `SAMPLE BY`, clearly distinguishing measured local behavior vs documented cloud billing mechanics.

2. **Why `LIMIT` is neither random sampling nor a cost control (~280 words)**
   - Returning 100 rows stops output serialization, not necessarily storage scans.
   - Contrast local short-circuiting (SQLite's `LIMIT 100` ran 215.5x faster than a full scan on 60,175 rows because it stopped after 100 rows; PostgreSQL 75.6x) with documented cloud warehouse behavior (on non-clustered BigQuery tables under on-demand pricing, `LIMIT` bills for the full referenced column scan; Snowflake documents `LIMIT` as returning rows in the fastest way possible rather than sampling).
   - Emphasize: consistency across runs (`fraction_cv = 0.000`) is a trap when the same first 100 rows repeat every time.

3. **Six ways SQL engines sample data (and how hybrid queries fail silently) (~420 words)**
   - Walk cleanly through the six method families with concrete SQL:
     1. Unordered `LIMIT` (first N rows in scan order)
     2. Row-level random filter (`WHERE RANDOM() < 0.01`) vs `TABLESAMPLE BERNOULLI (1)`
     3. Block/page sampling (`TABLESAMPLE SYSTEM (10)`)
     4. Random top-N (`ORDER BY RANDOM() LIMIT 100`)
     5. Keyed deterministic sampling (ClickHouse `SAMPLE 1/10` with `SAMPLE BY`)
     6. Hybrids: `TABLESAMPLE SYSTEM (10) WHERE RANDOM() < 0.1 [ORDER BY RANDOM() LIMIT 100]`
   - Explain directly why combining `TABLESAMPLE SYSTEM`, `RAND()`, `ORDER BY RAND()`, and `LIMIT` helps shrink output and avoid sorting the whole table, yet **cannot restore representativeness**: block bias enters at stage 1 and downstream shuffling/capping can never put un-sampled blocks back in, while too few blocks can leave the whole query with zero rows.

4. **How BenchBox measures sample quality, timing, and scan metrics (~300 words)**
   - Describe the 9 Read Primitives `sampling` queries on `lineitem` returning one summary row (`sampled_rows`, `avg_price`, `flag_a`, `flag_n`, `flag_r`) compared offline against `sampling_full_scan` via `benchbox.core.analysis.sampling.analyze_sampling`.
   - Define the four core metrics concisely: actual sample fraction, fraction CV, median absolute relative price error (why absolute matters: -5%, 0%, +5% -> 5%, not 0%), and return-flag total variation distance (`0` identical, `1` disjoint).
   - Explain the analytical guardrails: empty draws withhold speedups and resource ratios; BigQuery/Snowflake require cache-off evidence (`cache_state_unknown` otherwise); resource ratios (`bytes_billed`, `bytes_scanned`, `rows_scanned`, `slot_ms`) appear only when reported on every draw; AST-signature translation checks fail closed rather than running a silently altered sample.

5. **What the DuckDB and cross-platform runs actually showed (~450 words)**
   - Present the verified DuckDB 2.0.1 table (60,175 rows, 3 draws, SF 0.01, Apple M4):
     - `sampling_limit`: 100, 100, 100 (`fraction_cv 0.000`, `2.34%` price error, `0.088` flag distance)
     - `sampling_system`: 8,192, 6,144, 2,048 (`fraction_cv 0.573`: 1 to 4 of ~30 vectors!)
     - `sampling_system_random_topn`: 0, 100, 100 (`empty=1 nonempty=2`, speedup withheld)
     - `sampling_bernoulli` (569, 610, 641) and `sampling_random_filter` (632, 645, 616) staying tight around 1%
   - Contrast DuckDB's 2,048-row vectors with PostgreSQL 16.2's 8 KB pages on the exact same 60,175 rows (`sampling_system` returned 5,653, 5,758, 6,868 rows, `fraction_cv 0.110`, zero empty draws in hybrid top-N).
   - Visual 2 (`sampling_duckdb_draws_and_layout.{svg,png}`): Two-panel data graphic: left panel showing per-draw row counts across DuckDB 2.0.1 (block swings 8,192/6,144/2,048 + empty hybrid draw 0/100/100) vs PostgreSQL 16.2 (5,653/5,758/6,868); right panel showing how physical layout flips `LIMIT 100` mean (1.5 -> 1.0) and `lineitem` `l_shipdate` sort flips flag distance (`0.088 -> 0.505` for `LIMIT`, `0.009 -> 0.199` median for `SYSTEM`, while `BERNOULLI` stays ~`0.02`).
   - Explicit caveat: 3 draws on 60,175 rows illustrate the mechanics and report interpretation, not a general accuracy or speed ranking.

6. **Physical layout, clustering, and table size change the answer (~320 words)**
   - Controlled layout experiment (`test_sampling_live.py`, 500 and 5,000 rows): interleaved vs clumped layout shifts `LIMIT 100` mean from `1.5` to `1.0` (100% `'A'`, 0% `'R'`) with zero change to the population or row count.
   - Real `lineitem` `ORDER BY l_shipdate` probe: `LIMIT 100` misses every `'N'` return flag (`64 A, 0 N, 36 R`, flag distance `0.505`), and `SYSTEM (10 PERCENT)` median flag distance jumps about 22x (`0.009` -> `0.199`, max `0.505`) across 19 non-empty draws of 20 while `BERNOULLI` stays unaffected (`0.023` and `0.020`).
   - Connect directly to cloud block granularity: BigQuery's ~1 GB block-split threshold, 10 MB per-table billing minimum, no caching on `TABLESAMPLE`, and Google's warning about bias on partitioned/clustered tables.

7. **Platform differences: six exercised locally, two validated offline (~350 words)**
   - Compact platform coverage and behavior matrix across DuckDB, PostgreSQL, SQLite, ClickHouse, pandas, Polars (all 6 exercised locally on 2026-12-20) and BigQuery, Snowflake (SQL translation and AST-signature preservation validated offline only: explicitly no measured cloud savings claimed).
   - Highlight the practical gotchas readers hit in real life:
     - DuckDB requires `PERCENT` (`SYSTEM (10 PERCENT)` vs `10` rows).
     - Snowflake's `RANDOM()` returns a 64-bit integer (BenchBox skips `WHERE RANDOM() < ...` rather than mis-sampling ~50% of rows); Snowflake `SYSTEM` samples micro-partitions and does not support fixed row counts.
     - SQLite's `RANDOM()` is also a 64-bit integer (BenchBox normalizes it to `[0, 1)`).
     - ClickHouse `SAMPLE` is deterministic and requires a `SAMPLE BY` key in the primary key.
     - Polars and pandas implement `sampling_random_filter` and `sampling_bernoulli` with the same row filter; at SF 0.01, random draw overhead can run slower than Polars's native full scan.

8. **Reproduce it locally and choose a method (~350 words)**
   - Exact `benchbox run` command on DuckDB + `uv run python examples/use_cases/sampling.py result.json` + Python `analyze_sampling` pointer (with clear note that these landed after 0.6.0, linking to commit SHA `c4f185a9` and `../benchmarks/sampling.md`).
   - Practical decision framework table: match your goal (schema/syntax smoke test, cheap rough exploration on huge unclustered tables, unbiased aggregate estimate, deterministic joinable sub-population, verifying cost savings before scaling) to the right method, what to watch out for, and what to measure.

9. **Test environment, limitations, and sources (~180 words)**
   - Hardware/versions for the 6 local runs (Apple M4, 10 cores, 16 GB RAM, Darwin 27.0.0; DuckDB 2.0.1, PostgreSQL 16.2, SQLite 3.53.1, ClickHouse Local 26.11.1.1, Polars 2.1.0, Pandas 3.0.5).
   - Clear limitations: SF 0.01 (60,175 rows) is too small for local timing comparisons; BigQuery and Snowflake were validated offline only (no measured cloud bytes billed or dollar savings).
   - Links to `../benchmarks/sampling.md`, `../benchmarks/read-primitives.md`, core PR #5152, `examples/use_cases/sampling.py` (pinned SHA), and official vendor documentation footnotes.

## Evidence sources

- `drafts/benchbox-in-action/research/sampling-methods-comparison-2026-12-21.md`
- `docs/benchmarks/sampling.md`
- `docs/benchmarks/read-primitives.md`
- `BenchBox-dev/BenchBox#5152` (`c4f185a9fd32237029ffdb6386dd9349d588acf9`)
- `BenchBox-dev/benchbox-site#444` (`60f8f4fb`)
