---
tags: [intermediate, guide, read-primitives, tpc-havoc, performance]
---

# Investigating WHERE clause simplification

A data model keeps only quantities above 10. A report built on it asks for quantities above 25, and the reporting tool puts both conditions in the query it generates. Does the database discard the weaker condition, or check both on every row? A count tells you whether the answers agree. To find out what the engine did, compare the filters left in the plans and the work recorded by the scans.

[Read Primitives](read-primitives.md) runs 46 challenges and 10 shared references by default. Add `--benchmark-option paired=true` to run each selected challenge alongside its reference in the same session. These extra executions do not change the benchmark score.

## Start with two filters

[Install BenchBox](../usage/installation.md) with the `duckdb` extra. Use the `dataframe-polars` extra for the Polars comparison below. The examples use a small local dataset to inspect behavior, not to rank engines.

With BenchBox 0.6.0, use the individual `benchbox run` commands in this guide. The optional [script that runs all four examples](https://github.com/BenchBox-dev/benchbox/blob/4e85df70010f13b4ae1ebf9ce555cbcb36745323/examples/use_cases/where_simplification.sh) was added **after 0.6.0**. To use it, run this command from a checkout that includes the script, with Bash and `jq` installed:

```bash
uv run --extra duckdb --extra dataframe-polars -- bash examples/use_cases/where_simplification.sh
```

The script prints the results directory. It stops if a comparison is missing, a query has the wrong width, the values disagree, or the report lacks the requested DuckDB plans or revenue inputs.

Start with DuckDB. Save the result JSON so you can inspect the plans and compare later runs.

```bash
benchbox run --platform duckdb --benchmark read_primitives \
  --scale 0.01 --seed 42 --iterations 2 --non-interactive \
  --queries optimizer_simplify_redundant_lower,optimizer_simplify_impossible_range \
  --benchmark-option paired=true --capture-plans --analyze-plans \
  --benchmark-option pair_widths=2,4,8,16,32
```

Both queries count matching rows in `lineitem`. BenchBox selects the simpler references automatically. The last option adds five variations of the first query. Omit it to run just the two comparisons.

| Question | Challenge | Reference |
|---|---|---|
| Did the optimizer remove a weaker bound? | `l_quantity > 25 AND l_quantity > 10` | `l_quantity > 25` |
| Did it recognize a contradiction before reading data? | `l_quantity > 30 AND l_quantity < 20` | `1 = 0` |

Select at least one challenge, not just a `ref_` query. Paired runs require a power or standard phase and 1 to 20 iterations. Each side runs once to warm up. Each iteration then runs reference, challenge, challenge, reference. BenchBox collects requested plans after timing. `--analyze-plans` runs the queries again to measure work.

## Read the evidence

Open the result JSON saved by the run. With `jq`, replace `result.json` with that file's path:

```bash
jq '.execution.paired_diagnostics.cases[] | select(.width == null) |
  {query_id, correctness, warm_values, submission, median_ratio,
   reference: .reference.plan.residual_predicates,
   challenge: .challenge.plan.residual_predicates, residual_comparison,
   rows_scanned: .challenge.plan.work.rows_scanned, plan_comparison}' result.json
```

Here are selected fields from the redundant-bound case on DuckDB 2.0.1 with eight threads:

```json
{
  "query_id": "optimizer_simplify_redundant_lower",
  "correctness": "match",
  "warm_values": [30085, 30085],
  "submission": "preserved",
  "reference": ["(l_quantity > 25.00)"],
  "challenge": ["(l_quantity > 25.00)"],
  "residual_comparison": {
    "status": "compared", "matched": 1, "reference_total": 1, "challenge_only": []
  },
  "rows_scanned": 60175
}
```

Both plans kept only the stricter bound. Both scanned 60,175 rows to return a count of 30,085. The weaker bound disappeared, but the scan did not.

For the impossible range, both counts were zero. The plan comparison explained why:

```text
no residual baseline: reference plan shows no residual predicates to match; static_elimination reference=eliminated challenge=eliminated; runtime_avoidance reference=avoided challenge=avoided; rows_scanned unavailable for comparison
```

DuckDB eliminated the scan in both forms. The scan counter was unavailable, not a measured zero.

### Interpret another run

1. **Check the values.** `warm_values` lists the reference first. `match` means the scalar results agreed on this input, including timed samples. Equal counts do not prove the same rows matched. Stop on `mismatch` or `missing_reference`. A saved benchmark can still have failed diagnostics. For `unsupported`, read `reason` rather than counting a failure or a success.
2. **Check what reached the engine.** Compare `reference.submitted` and `challenge.submitted`. If `submission` is `rewritten_or_reformatted`, BenchBox could not verify that the distinct forms survived translation. Do not credit the optimizer.
3. **Inspect remaining filters.** In `residual_comparison`, `matched` counts predicates from the reference that also appear in the challenge. Here `retained` means the stricter bound survived. Check `challenge_only` for extra expressions. If `reference_total` is zero, inspect the scan instead. An absent comparison or `status: unknown` is not evidence of elimination.
4. **Check the work.** `static_elimination` describes the plan before execution. `runtime_avoidance` and `work.rows_scanned` describe execution. Returning zero rows is not the same as scanning zero rows. Compare `settings.layout` and `scan_control` under `execution.paired_diagnostics`: an index or Parquet pruning can reduce work without removing a predicate. Missing metrics are unknown, not zeros.
5. **Interpret timings last.** `median_ratio` is the median of paired challenge times divided by reference times. Above 1 means the challenge took longer. Check the individual `samples` and repeat noisy runs. A missing ratio is not a tie. Similar times alone do not show that the plans are equivalent.

## Compare SQL and DataFrames

Run the same filters through SQLite and the native Polars DataFrame API:

```bash
for platform in sqlite polars-df; do
  benchbox run --platform "$platform" --benchmark read_primitives \
    --scale 0.01 --seed 42 --iterations 2 --non-interactive \
    --queries optimizer_simplify_redundant_lower,optimizer_simplify_impossible_range \
    --benchmark-option paired=true
done
```

SQLite 3.53.1 and Polars 2.1.0 (ten threads) both returned 30,085 for the redundant bound and zero for the contradiction, matching their references. Both reported `plan_comparison: unknown`.

On SQLite the constant-false reference took a median of 0.008 ms and the impossible range took 2.176 ms. Before attributing the gap to an optimizer rule, look at `settings.layout.indexes`. This table had three indexes, with `l_quantity` among the indexed columns. That tells us an index was available, not whether SQLite used it. Polars reported no native plan metrics. Neither run establishes that the engine avoided a scan.

Paired plan comparisons are available for DuckDB and PostgreSQL. SQLite, DataFusion SQL, ClickHouse Local, Polars and pandas can supply paired results without that plan evidence. For NULL-sensitive cases check dialect semantics before comparing engines. In particular, [ClickHouse treats NULL in IN lists differently](https://clickhouse.com/docs/sql-reference/operators/in#null-processing). BenchBox skips `optimizer_simplify_null_not_in` there.

## Find the width where behavior changes

In the first run, inspect `cases` with a `width`. DuckDB kept just `(l_quantity > 25.00)` at all five widths, even with 32 bounds. Compare each challenge with its own reference, not just with the previous width. If the residual filters change at width 16, repeat widths 8 and 16 with the same data and settings. Use an ascending list without duplicates drawn from `2,4,8,16,32`.

| Select with `--queries` | What grows with width |
|---|---|
| `optimizer_simplify_redundant_lower` | Lower bounds on one column |
| `optimizer_simplify_double_negation` | Nested Boolean expressions |
| `optimizer_simplify_union` | Overlapping ranges joined by OR |
| `optimizer_simplify_factoring` | Branches with a shared condition |
| `optimizer_simplify_nested` | Layers of redundant AND and OR conditions |

The selected query enables a family of diagnostic expressions. The generated queries have their own IDs and do not add scored queries. Omitting `--queries` runs the full catalog and enables all five families when widths are requested.

### Separate planning from scanning

In the DuckDB run above, each side scanned 60,175 rows at every width. The table shows the challenge median from the timed samples and the planner and optimizer times from the separate analyzed plan, in milliseconds.

| Bounds | Challenge median | Paired ratio | Planner | Optimizer |
|---:|---:|---:|---:|---:|
| 2 | 0.216 | 1.07 | 0.024 | 0.040 |
| 4 | 0.183 | 1.19 | 0.028 | 0.046 |
| 8 | 0.212 | 1.43 | 0.051 | 0.078 |
| 16 | 0.284 | 1.90 | 0.051 | 0.091 |
| 32 | 0.423 | 2.80 | 0.081 | 0.149 |

At width 32 the plan was still simple, but processing the wider expression took more time in the profile. Inspect `challenge.plan.work.planner_ms` and `optimizer_ms`. Do not subtract these from `challenge.median_ms`: they came from a different execution. With two rounds and sub-millisecond samples, treat the difference as a reason to repeat the experiment, not a performance ranking.

Repeat the first DuckDB command with `--scale 0.02`. Both forms returned 60,277 and scanned 120,515 rows at every width. The width-32 ratio was 2.53. Both runs used native tables without indexes, but `settings.layout.columns.l_quantity.nullable` was false at 0.01 and true at 0.02. These runs show the same simplification at two sizes, not the effect of scale alone.

## Run the same comparison on revenue queries

```bash
benchbox run --platform duckdb --benchmark tpchavoc \
  --scale 0.01 --seed 42 --iterations 2 --non-interactive \
  --queries 6_v1,19_v1 --benchmark-option paired=true
```

[TPC-Havoc](tpc-havoc.md) tests whether the same pattern matters to an aggregate. Compare **revenue**, not row counts:

- **Q6:** With seed 42, the query kept 1997 shipments with discounts from 0.05 through 0.07 and quantities below 25. The reporting tool added a wider date range and a quantity limit of 50. Neither condition should change revenue.
- **Q19:** Compare three branches that repeat join and shipping conditions with one join and a shared shipping filter. DataFrames use `Q6v1,Q19v1` and join explicitly in both forms, so only the placement of the shipping conditions varies.

DuckDB returned `1272913.9338` for both Q6 forms and `60053.7630` for both Q19 forms. Repeat with `--seed 43`: Q6 used 1993 and a quantity limit of 24, returning `550624.6896`. Both Q19 forms returned `NULL`, not zero. A matching empty result is weak evidence; keep a nonempty case too. Neither command requested plans, so the values alone do not show which conditions DuckDB removed.

Inspect `execution.paired_diagnostics.parameters["6"]` and `["19"]` for the actual inputs. The numbered queries select the diagnostic families, not a replay of the selected variant's SQL. The scored variants and diagnostic pairs share the same inputs. Without a seed they use the default TPC-H parameters. The extra comparisons do not contribute to a TPC-H score.

## Check for a regression after an upgrade

Save each bundle separately. Repeat the same command after upgrading only the engine. Keep the data, scale, seed, threads, storage layout, tuning and iteration count fixed. Record engine versions from `execution.paired_diagnostics.settings`. Match cases by `query_id`, `reference_id` and width, and report missing or skipped cases separately. Compare only shared query IDs when the catalog changes.

For TPC-Havoc Q6 and Q19, older scored SQL runs could use fixed inputs even when a seed was supplied. Check `benchmark.query_revisions` before comparing SQL timings. If the revisions differ, rerun the baseline with the same inputs rather than treating the change as an engine regression.

Start with a changed result, a new residual filter or a scan that used to be absent. If only the timing changed, repeat at a representative scale and inspect the control scan before attributing the difference to the optimizer.
