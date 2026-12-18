---
blogpost: true
date: December 17, 2026
author: Joe Harris
series: benchbox-in-action
post_number: 9
requires_release: 0.6.0
type: technical-challenge
tags: benchmarking, benchbox, duckdb, read-primitives, query-optimization, sql, methodology
meta_description: "When a dashboard stacks WHERE filters, BenchBox 0.6.0's paired mode separates matching answers from the predicates left in the plan and the rows scanned."
---

# Did the database drop the weaker WHERE filter?

![Side-by-side paired WHERE diagnostic card on DuckDB 2.0.1 (TPC-H lineitem, SF 0.01, 60,175 rows): on the left, the redundant bound WHERE l_quantity > 25 AND l_quantity > 10 simplified to residual predicate (l_quantity > 25.00) and matched 30,085 rows but still scanned all 60,175 rows; on the right, the impossible range WHERE l_quantity > 30 AND l_quantity < 20 returned 0 rows and eliminated the table scan before execution.](../images/v060_where_simplification_hero.png)

A dashboard filters line items to quantities above 25. Someone adds a second filter for quantities above 10, and the query builder keeps both:

```sql
WHERE l_quantity > 25 AND l_quantity > 10
```

You can cross out the second condition. Does your database?

Phil Eaton asked [how well databases simplify WHERE filters](https://theconsensus.dev/p/2026/12/13/databases-dont-simplify-where-filters.html) in *The Consensus* and found engines diverged even on `x > 5 AND x > 3`. We built that check into BenchBox: run a generated query beside its hand-written simplification, then inspect what the engine did.

## Try two filters

We added 46 challenges and 10 shared reference queries to Read Primitives. Start with the dashboard filter and a second case where the controls contradict each other.

| Dashboard filter | Simpler reference |
|---|---|
| `l_quantity > 25 AND l_quantity > 10` | `l_quantity > 25` |
| `l_quantity > 30 AND l_quantity < 20` | `1 = 0` |

With BenchBox 0.6.0 and its `duckdb` extra installed, run:

```bash
benchbox run --platform duckdb --benchmark read_primitives \
  --scale 0.01 --seed 42 --iterations 2 --non-interactive \
  --queries optimizer_simplify_redundant_lower,optimizer_simplify_impossible_range \
  --benchmark-option paired=true --capture-plans --analyze-plans \
  --benchmark-option pair_widths=2,4,8,16,32
```

`paired=true` runs each query alongside its reference in the same session. The plan flags let you see which filters survived and how much work the scan did. The last option repeats the first experiment with progressively more bounds.

## What changed in the plan?

Open `execution.paired_diagnostics.cases` in the saved JSON. Start with the two cases without a `width`. Check that `correctness` is `match` and `submission` is `preserved`. Otherwise, the results disagree or we can't confirm that the distinct queries reached the engine.

**The redundant bound.** Both queries counted 30,085 line items. Under `challenge.plan.residual_predicates`, DuckDB showed only `(l_quantity > 25.00)`, just like the reference. But `challenge.plan.work.rows_scanned` was 60,175. DuckDB dropped a comparison and still read the whole table.

**The impossible range.** Both counts were zero. A query can read every row to find that none match, so we checked `plan_comparison`. DuckDB eliminated the scan before execution, and the runtime profile confirmed it was avoided. The scan counter was missing, not a measured zero.

## When would you use this?

Suppose a dashboard slows down as users stack filters. In our run, even 32 bounds collapsed to one predicate and every width scanned the same 60,175 rows, yet median runtime climbed from 0.216 ms at 2 bounds to 0.423 ms at 32. The runtime profile showed the extra time went into planning and optimization rather than scanning, pointing straight to query preparation before any scan tuning.

![Two-panel diagnostic chart comparing 2 stacked bounds (0.216 ms median) against 32 stacked bounds (0.423 ms median, +96%) on DuckDB 2.0.1 SF 0.01, paired with profile findings showing residual predicates stayed flat at 1 and rows scanned stayed flat at 60,175, isolating the slowdown to query planning and optimization overhead.](../images/v060_where_width_scaling.png)

Treat these as diagnostic samples, not a full benchmark: DuckDB 2.0.1, 8 threads, Apple M4, 16 GB RAM, warmed once then measured twice in `reference, challenge, challenge, reference` order without clearing caches, with plans collected afterward. Repeat at a scale matching your workload before drawing speed conclusions.

You can also save a baseline bundle before upgrading your database and replay it with the same data, settings, and seed afterward. If a table scan reappears on the impossible range, you have a minimal reproducer even though the dashboard still displays the right answer.

## Sources

- [Investigating WHERE clause simplification](../benchmarks/where-simplification.md)
- [Read Primitives benchmark guide](../benchmarks/read-primitives.md)
- [BenchBox PR #5062: compare equivalent filters through benchmark run options](https://github.com/BenchBox-dev/BenchBox/pull/5062)
- [BenchBox PR #5080: compare TPC-Havoc revenue filters and bounded predicate widths](https://github.com/BenchBox-dev/BenchBox/pull/5080)
- [Phil Eaton: Databases don't simplify WHERE filters (*The Consensus*)](https://theconsensus.dev/p/2026/12/13/databases-dont-simplify-where-filters.html)
