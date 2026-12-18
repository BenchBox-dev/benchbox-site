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

# BenchBox in action: did the database drop the weaker filter?

A dashboard shows line items with quantities above 25. Someone sets a second filter to show quantities above 10. The query builder keeps both:

```sql
WHERE l_quantity > 25 AND l_quantity > 10
```

You can cross out the second condition. Does your database?

Phil Eaton asked [how well databases simplify WHERE filters](https://theconsensus.dev/p/2026/12/13/databases-dont-simplify-where-filters.html) in *The Consensus*. He found that engines differed even on simple cases like `x > 5 AND x > 3`. That gave us an idea for BenchBox: put the query a dashboard generates next to the one you'd write by hand, then compare what the database actually did.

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

Suppose a dashboard gets slower as users add filters. In our run, even 32 bounds reduced to a single predicate. Every width scanned the same 60,175 rows. Yet the challenge took a median of 0.216 ms at two bounds and 0.423 ms at 32. The separately collected profile also showed more time in planning and optimization. That's a reason to investigate the cost of preparing a wider query before tuning the scan.

These are small samples. We ran DuckDB 2.0.1 with eight threads on an Apple M4 with 16 GB of memory. After warming both queries, BenchBox ran reference, challenge, challenge, reference twice without clearing caches. It collected plans afterward. Repeat at a scale that represents your workload before drawing conclusions about speed.

You can also save a run before upgrading your database. Repeat it with the same data, settings and seed afterward. If a scan reappears for the impossible range, you've got a small query that reproduces the change, even if your dashboard still shows the right answer.

## Sources

- [Investigating WHERE clause simplification](../benchmarks/where-simplification.md)
- [Read Primitives benchmark guide](../benchmarks/read-primitives.md)
- [BenchBox PR #5062: compare equivalent filters through benchmark run options](https://github.com/BenchBox-dev/BenchBox/pull/5062)
- [BenchBox PR #5080: compare TPC-Havoc revenue filters and bounded predicate widths](https://github.com/BenchBox-dev/BenchBox/pull/5080)
- [Phil Eaton: Databases don't simplify WHERE filters (*The Consensus*)](https://theconsensus.dev/p/2026/12/13/databases-dont-simplify-where-filters.html)
