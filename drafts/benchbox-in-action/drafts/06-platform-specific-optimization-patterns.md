---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: benchbox-in-action
post_number: 7
requires_release: 0.5.1
type: technical-challenge
tags: [benchmarking, benchbox, polars, duckdb, datafusion, pyspark, tpc-ds, dataframe]
meta_description: "Two DataFrame patterns split Polars and DataFusion in February. Rerun on current releases and TPC-DS data, a third min/max pattern won 39 of 40 tests."
---

# Why one min/max query replaced our platform branch

We added a platform-specific optimization that never ran. When we retested it on real TPC-DS data, one simpler `min != max` query won all 16 comparisons. It also won 23 of 24 synthetic tests.

**TL;DR**: A February test split Polars and DataFusion on a TPC-DS multi-warehouse step, so we added a platform branch to BenchBox. A letter-case bug kept that branch dead through 0.5.0. Retested in November 2026 on current releases (with Polars on its default streaming engine), `min != max` won all 16 real TPC-DS comparisons and 23 of 24 synthetic tests (39 of 40 combined), cutting complete Q16, Q94, and Q95 runtimes by 8-51% in BenchBox 0.5.1.

---

![Two-panel bar chart comparing multi-warehouse detection patterns on TPC-DS SF 10 catalog_sales and complete SF 1 TPC-DS Q16, Q94, and Q95 median wall-time reductions from BenchBox 0.5.0 to 0.5.1.](../images/multi_warehouse_patterns.png)

## Rewrite correlated EXISTS in three DataFrame patterns

TPC-DS queries Q16 and Q95 keep only orders shipped from more than one warehouse using a correlated SQL subquery (a subquery referencing each row of the outer query)[^tpcds]:

```sql
EXISTS (
  SELECT * FROM catalog_sales cs2
  WHERE cs1.cs_order_number = cs2.cs_order_number
    AND cs1.cs_warehouse_sk <> cs2.cs_warehouse_sk
)
```

DataFrame APIs have no `EXISTS`, so the step must be rewritten:

- **Pattern A, self-join**: deduplicate `(order_number, warehouse_sk)`, join the table to itself on `order_number`, keep rows where `warehouse_sk != wh2`, and deduplicate again.
- **Pattern B, distinct count**: group by `order_number`, compute `warehouse_sk.n_unique()`, and keep counts above 1.
- **Pattern C, minimum and maximum**: group by `order_number`, compute `min` and `max` of `warehouse_sk`, and keep orders where `lo != hi`.

```python
multi_warehouse = (
    df.group_by("order_number")
    .agg(col("warehouse_sk").min().alias("lo"), col("warehouse_sk").max().alias("hi"))
    .filter(col("lo") != col("hi"))
    .select("order_number")
)
```

Pattern C tracks two scalars per order, whereas Pattern B builds a per-order set and Pattern A materializes pairs.

---

## Verify that platform-specific branches actually execute

In February 2026, per-query TPC-DS comparisons flagged Q16 and Q95 immediately while a 99-query geometric mean hid both. On synthetic data (10K to 1M orders, 90% single-line and 10% with 2-4 warehouses) on an Apple M1, Polars 1.37.1 ran distinct count 2.4-3.9x faster, PySpark 4.1.1 ran distinct count 1.3-2.2x faster, and DataFusion 51.0.0 ran self-join 2.1-5.4x faster.

We added a branch in Q16 and Q95 to select self-join for DataFusion and distinct count elsewhere:

```python
if platform == "datafusion":  # never true: DataFusion reports "DataFusion"
    ...  # self-join
else:
    ...  # group_by + n_unique
```

Because DataFusion reports `"DataFusion"` with capital letters, that check evaluated to false in every release from 0.1.1 through 0.5.0. DataFusion ran distinct count on every release, so the February speedup never reached BenchBox's results.

---

## Pair old and new releases on real TPC-DS data shapes

Before publishing, we reran February 2026 releases beside November 20, 2026 releases on an idle Apple M4 (10 cores, 16 GB RAM), testing both the February synthetic generator (10K to 1M orders) and real TPC-DS `catalog_sales` and `web_sales` at SF 1 and SF 10 (~1 GB and ~10 GB raw):

| Dataset | Rows | Orders | Multi-warehouse orders |
| --- | ---: | ---: | ---: |
| Synthetic, 1M orders | 1,199,372 | 1,000,000 | 10% |
| TPC-DS SF 10 `web_sales` | 7,197,566 | 600,000 | 100% |
| TPC-DS SF 10 `catalog_sales` | 14,401,261 | 1,600,000 | 99.99% |

A synthetic order averages 1.2 lines. A TPC-DS order averages 9 to 12 lines across 4 to 7 distinct warehouses, so nearly every order qualifies.

Each engine ran in its own process with data in memory and all patterns interleaved. Each of two passes used two warm-ups and at least nine timed iterations. For the best-time ratios shown here, 87% agreed within 5% between passes and all agreed within 21%.

---

## Test with the benchmark's actual data distribution

On February releases and synthetic data, the Apple M4 reproduced the M1 split: Polars 1.37.1 ran distinct count 2.3-3.2x faster, PySpark 4.1.1 ran distinct count 1.2-1.5x faster, and DataFusion 51.0.0 ran self-join 2.3-6.7x faster.

Switch the same February releases to real TPC-DS tables, and self-join time divided by distinct-count time flips (values above 1 mean distinct count is faster):

| Dataset | Polars 1.37.1 | DataFusion 51.0.0 | PySpark 4.1.1 |
| --- | ---: | ---: | ---: |
| SF 1 `web_sales` | 4.0 | 0.7 | 1.3 |
| SF 1 `catalog_sales` | 5.1 | 0.9 | 1.3 |
| SF 10 `web_sales` | 12.8 | 1.8 | 1.4 |
| SF 10 `catalog_sales` | 13.8 | 1.8 | 1.7 |

On DataFusion 51.0.0, self-join shrinks to a 1.2-1.4x lead at SF 1 and loses by 1.8x at SF 10. With 4 to 7 distinct warehouses per order, self-join pair count grows quadratically with distinct warehouses per order: on SF 10 `catalog_sales`, it expands 9.4 million `(order, warehouse)` pairs into 50 million intermediate rows before deduplicating them.

---

## Retest both patterns after an engine upgrade

Best times in milliseconds on November 2026 releases (Polars on its default streaming engine[^polars2]):

| Dataset | Engine | Self-join | Distinct count | Min/max |
| --- | --- | ---: | ---: | ---: |
| Synthetic 1M | Polars 2.1.0 | 20.0 | 9.2 | 7.2 |
| Synthetic 1M | DuckDB 2.0.0 | 21.2 | 14.1 | 10.5 |
| Synthetic 1M | DataFusion 55.0.0 | 31.1 | 19.8 | 10.2 |
| Synthetic 1M | PySpark 4.3.0 | 753 | 521 | 343 |
| SF 10 `catalog_sales` | Polars 2.1.0 | 392 | 69.0 | 26.0 |
| SF 10 `catalog_sales` | DuckDB 2.0.0 | 378 | 108 | 30.3 |
| SF 10 `catalog_sales` | DataFusion 55.0.0 | 455 | 148 | 32.1 |
| SF 10 `catalog_sales` | PySpark 4.3.0 | 2,827 | 1,864 | 393 |

Upgrading DataFusion from 51.0.0 to 55.0.0 flipped distinct count ahead of self-join on all ten datasets: on synthetic 1M, distinct count dropped from 227 ms to 19.8 ms while self-join stayed at 31-34 ms.

### Use min/max to beat both original patterns

Pattern C (`min != max`) won all 16 real TPC-DS comparisons and 23 of 24 synthetic tests (39 of 40 combined across current releases, with Polars using its default streaming engine; the lone exception was DuckDB 2.0.0 at 100K synthetic orders, where distinct count led by 16%, or 0.6 ms). On SF 10 data, min/max beat distinct count by 2.7-2.8x on Polars 2.1.0, 3.6x on DuckDB 2.0.0, 3.6-4.6x on DataFusion 55.0.0, and 4.1-4.7x on PySpark 4.3.0.

### Judge regressions on complete queries, not isolated steps

On isolated SQL `EXISTS` over SF 10 `catalog_sales`, DuckDB slowed 5.2x from 104 ms on 1.5.6 (semi join) to 540 ms on 2.0.0 (inner join building pairs first)[^duckdb2]. On complete queries, the 5.2x slowdown did not carry over: SF 10 Q16 rose slightly from 6.9 to 7.6 ms, while Q95 fell from 332 to 60 ms because selective date, address, and site filters shrank the input before `EXISTS` ran.

---

## Check query plans and NULL semantics before choosing a pattern

- **Self-join** emits rows growing quadratically with distinct warehouses per order; PySpark shuffles[^shuffle] four times for self-join, versus two for distinct count and one for min/max.
- **Min/max** makes one pass keeping two values per order and skips `NULL` on all four engines, matching SQL's `<>` semantics without extra filters.
- **Distinct count NULL trap**: Polars `n_unique()` counts `NULL` as a distinct value[^nunique], so an order with one real warehouse and one `NULL` wrongly passed on SF 10 `catalog_sales` (1,599,816 orders vs 1,599,778 on every other engine and pattern).

---

## Remove dead branches and measure complete-query gains

BenchBox 0.5.1 ([PR #4169](https://github.com/BenchBox-dev/BenchBox/pull/4169)) removed the dead branch, replaced Q94's forced self-join, fixed Polars/pandas `NULL` counting, and switched Q16, Q94, and Q95 to `min != max`. BenchBox 0.6.0 ([PR #4264](https://github.com/BenchBox-dev/BenchBox/pull/4264)) applied the same pattern to TPC-H Q21.

Complete SF 1 DataFrame median runtimes in milliseconds via `benchbox run` (15 timed runs per side across three alternating rounds):

| Query | Engine | 0.5.0 | 0.5.1 | Ratio (0.5.1 / 0.5.0) |
| --- | --- | ---: | ---: | ---: |
| Q16 | Polars 2.1.0 | 30.2 | 25.3 | 0.84 |
| Q94 | Polars 2.1.0 | 27.2 | 19.1 | 0.70 |
| Q95 | Polars 2.1.0 | 20.7 | 19.0 | 0.92 |
| Q16 | DataFusion 55.0.0 | 76.1 | 57.2 | 0.75 |
| Q94 | DataFusion 55.0.0 | 63.2 | 32.5 | 0.51 |
| Q95 | DataFusion 55.0.0 | 48.3 | 31.4 | 0.65 |
| Q16 | PySpark 4.3.0 | 1,508 | 748 | 0.50 |
| Q94 | PySpark 4.3.0 | 1,094 | 532 | 0.49 |
| Q95 | PySpark 4.3.0 | 1,148 | 680 | 0.59 |

(On DataFusion, the first timed Q16 pass in each set ran roughly twice as fast as the four after it on both releases, so medians are reported.)

---

## Keep a platform branch only if complete queries improve

1. **Pin versions and data shapes beside every tuning** and retest after major engine upgrades.
2. **Match synthetic cardinality to real queries**: self-join work scales quadratically with distinct warehouses per order (4 to 7 in TPC-DS vs about 1.2 distinct warehouses per order on average in our sparse generator).
3. **Look outside the initial two candidates**: framing the test as self-join vs distinct count hid `min != max`.
4. **Verify complete queries and unit-test branch selection**: a single test asserting DataFusion hit its intended branch would have caught the case bug on day one.

---

## Reproduce the benchmark and check limitations

- **Hardware and versions**: Apple M4 (10 cores, 16 GB RAM, macOS 27.0.1, idle host), Python 3.12, OpenJDK 21; Polars 1.37.1 / 1.44.2 / 2.1.0, DuckDB 1.4.4 / 1.5.6 / 2.0.0, DataFusion 51.0.0 / 55.0.0, PySpark 4.1.1 / 4.3.0 (`local[*]`); BenchBox 0.5.0 and 0.5.1. Full tables and harness protocol live in the [measurement notes](../research/multi-warehouse-patterns-remeasured-2026-11-11.md).
- **Reproduce a single-round release check**: the table above ran three alternating rounds of five timed iterations each with pinned engine versions (`polars==2.1.0`, `datafusion==55.0.0`, `pyspark==4.3.0`) after a shared `--phases generate` step (see the full alternating loop in the measurement notes above). To run a single-round Polars comparison locally:

```bash
uv run --no-project --python 3.12 --with 'benchbox[polars]==0.5.1' --with polars==2.1.0 \
  benchbox run --platform polars-df --benchmark tpcds --scale 1 --queries Q16 \
  --phases generate --non-interactive

for v in 0.5.0 0.5.1; do
  uv run --no-project --python 3.12 --with "benchbox[polars]==$v" --with polars==2.1.0 \
    benchbox run --platform polars-df --benchmark tpcds --scale 1 --queries Q16,Q94,Q95 \
    --phases load,power --iterations 5 --non-interactive --output "./runs/v${v}"
done
```

- **Limitations**: derived from TPC-DS data (not an official TPC result); complete DataFrame queries ran at SF 1 because BenchBox's memory guard refused SF 10 on 16 GB RAM; complete-query comparisons checked row counts (1 row each); single-node `local[*]` Spark omits cluster network shuffle cost.

---

## References

[^tpcds]: [TPC-DS Standard Specification v3.2.0](https://www.tpc.org/tpc_documents_current_versions/pdf/tpc-ds_v3.2.0.pdf), query templates for Q16 and Q95.
[^polars2]: [Polars upgrade guide, version 2.0](https://docs.pola.rs/releases/upgrade/2/), section "The Lazy API defaults to the streaming engine", accessed November 11, 2026.
[^duckdb2]: [Announcing DuckDB 2.0.0](https://duckdb.org/2026/10/21/announcing-duckdb-200.html), DuckDB, October 21, 2026.
[^shuffle]: [Spark RDD Programming Guide](https://spark.apache.org/docs/latest/rdd-programming-guide.html#shuffle-operations), section "Shuffle operations".
[^nunique]: [polars.Expr.n_unique](https://docs.pola.rs/api/python/stable/reference/expressions/api/polars.Expr.n_unique.html): "`null` is considered to be a unique value for the purposes of this operation."
