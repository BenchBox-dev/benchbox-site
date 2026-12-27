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

> In February, two ways of writing one TPC-DS step had opposite winners on Polars and DataFusion, so we added a platform branch to BenchBox. A letter-case mismatch kept that branch dead through 0.5.0. Rerun on real TPC-DS data and current releases, the split vanished and a third `min != max` pattern won 39 of 40 tests.

**TL;DR**: A February test split Polars and DataFusion on a TPC-DS multi-warehouse step, so we added a platform branch to BenchBox. A case mismatch kept that branch dead on every release through 0.5.0. Rerun in November 2026 on real TPC-DS data and current releases, the split vanished and a third pattern (`min != max`) won 39 of 40 tests, cutting full Q16, Q94, and Q95 runtimes by 8-51% in BenchBox 0.5.1.

---

![Two-panel bar chart comparing multi-warehouse detection patterns on TPC-DS SF 10 catalog_sales (left: min/max is 2.7x to 4.7x faster than distinct count across Polars 2.1.0, DuckDB 2.0.0, DataFusion 55.0.0, and PySpark 4.3.0) and complete SF 1 TPC-DS Q16, Q94, and Q95 median wall-time reductions from BenchBox 0.5.0 to 0.5.1 (right: 8% to 51% faster across all three DataFrame engines).](../images/multi_warehouse_patterns.png)

BenchBox runs each benchmark query as SQL and, on DataFrame platforms, as shared DataFrame code. In February 2026, one step inside TPC-DS Q16 and Q95 ran several times faster as a distinct count on Polars and several times faster as a self-join on DataFusion, so we added a branch to pick the pattern by engine.

Nine months later, Polars 2.0 made its streaming engine (which processes data in chunks instead of loading whole tables into memory) the default for lazy queries[^polars2], DuckDB shipped 2.0.0[^duckdb2], DataFusion moved from 51 to 55, and PySpark moved from 4.1 to 4.3. Before publishing the finding, we reran it with three additions:

- February releases side by side with November 2026 releases on the same machine
- Real TPC-DS tables alongside the synthetic data from February
- DuckDB and a third way to write the step

---

## Rewrite correlated EXISTS in three DataFrame patterns

TPC-DS queries Q16 and Q95 keep only orders shipped from more than one warehouse. The SQL uses a correlated subquery (a subquery that references each row of the outer query)[^tpcds]:

```sql
EXISTS (
  SELECT * FROM catalog_sales cs2
  WHERE cs1.cs_order_number = cs2.cs_order_number
    AND cs1.cs_warehouse_sk <> cs2.cs_warehouse_sk
)
```

DataFrame APIs have no `EXISTS`, so the step must be rewritten. Here are the three patterns in Polars:

**Pattern A, self-join.** Pair each order's warehouses with themselves and keep rows where they differ.

```python
order_wh = df.select(["order_number", "warehouse_sk"]).unique()
multi_warehouse = (
    order_wh.join(order_wh.rename({"warehouse_sk": "wh2"}), on="order_number")
    .filter(col("warehouse_sk") != col("wh2"))
    .select("order_number")
    .unique()
)
```

**Pattern B, distinct count.** Count unique warehouses per order and keep counts above one.

```python
multi_warehouse = (
    df.group_by("order_number")
    .agg(col("warehouse_sk").n_unique().alias("n"))
    .filter(col("n") > 1)
    .select("order_number")
)
```

**Pattern C, minimum and maximum.** An order used multiple warehouses when its smallest and largest warehouse keys differ.

```python
multi_warehouse = (
    df.group_by("order_number")
    .agg(col("warehouse_sk").min().alias("lo"), col("warehouse_sk").max().alias("hi"))
    .filter(col("lo") != col("hi"))
    .select("order_number")
)
```

Pattern C tracks two numbers per order, whereas Pattern B builds a set per order and Pattern A materializes pairs.

---

## Verify that platform-specific branches actually execute

We spotted the February split by running TPC-DS on both engines and comparing per-query outliers with BenchBox's Model Context Protocol (MCP) analysis tools:

```bash
benchbox run --platform polars-df --benchmark tpcds --scale 0.1 --phases power
benchbox run --platform datafusion-df --benchmark tpcds --scale 0.1 --phases power
```

Comparing query by query flagged Q16 and Q95 immediately, whereas a geometric mean (an average summarizing ratios across all 99 queries) hid both. On synthetic data (10,000 to 1,000,000 orders, 90% single-line and 10% with 2-4 warehouses) on an Apple M1, Polars 1.37.1 ran distinct count 2.4-3.9x faster, PySpark 4.1.1 ran distinct count 1.3-1.7x faster, and DataFusion 51.0.0 ran self-join 2.1-5.4x faster.

We added a branch in Q16 and Q95 to select self-join for DataFusion and distinct count elsewhere:

```python
if platform == "datafusion":  # never true: the DataFusion adapter reports "DataFusion"
    ...  # self-join
else:
    ...  # group_by + n_unique
```

Because DataFusion reports `"DataFusion"` with capital letters, that check evaluated to false in every BenchBox release from 0.1.1 through 0.5.0. DataFusion ran the distinct-count path on every release, so the February speedup never reached BenchBox's results.

---

## Pair old and new engine releases on real data shapes

We tested each engine at its February 2026 release and its November 20, 2026 release on an idle Apple M4 (10 cores, 16 GB RAM), plus the final 1.x releases of Polars (1.44.2) and DuckDB (1.5.6):

| Engine | February release | November 2026 release |
| --- | --- | --- |
| Polars | 1.37.1 | 2.1.0 |
| DuckDB | 1.4.4 | 2.0.0 |
| DataFusion (Python) | 51.0.0 | 55.0.0 |
| PySpark | 4.1.1 | 4.3.0 |

We tested two data shapes: the February synthetic generator (six sizes from 10K to 1M orders) and the order-number and warehouse columns of TPC-DS `catalog_sales` and `web_sales` at scale factors 1 and 10 (SF, about 1 GB and 10 GB of raw data).

| Dataset | Rows | Orders | Multi-warehouse orders |
| --- | ---: | ---: | ---: |
| Synthetic, 1M orders | 1,199,372 | 1,000,000 | 10% |
| TPC-DS SF 10 `web_sales` | 7,197,566 | 600,000 | 100% |
| TPC-DS SF 10 `catalog_sales` | 14,401,261 | 1,600,000 | 99.99% |

A synthetic order averages 1.2 lines. A TPC-DS order averages 9 to 12 lines across 4 to 7 warehouses, so nearly every order qualifies.

Each engine ran in its own Python process with data already in memory. Every iteration executed all patterns interleaved and materialized the result in memory as an Arrow table. We discarded two warm-up iterations, timed at least nine more across two full passes, and report the best wall time and same-version pattern ratios.

---

## Measure patterns across versions, shapes, and engines

### Reproduce the original baseline on old releases first

On February versions and synthetic data, the Apple M4 reproduced the M1 split at every size:

| Synthetic orders | Polars 1.37.1 | DataFusion 51.0.0 | PySpark 4.1.1 |
| --- | --- | --- | --- |
| 10K | distinct count 2.3x faster | self-join 2.3x faster | distinct count 1.2x faster |
| 100K | distinct count 2.7x faster | self-join 5.5x faster | distinct count 1.2x faster |
| 1M | distinct count 2.9x faster | self-join 6.7x faster | distinct count 1.5x faster |

### Test against real benchmark cardinality, not sparse fakes

On the same February releases with TPC-DS tables, self-join time divided by distinct-count time flips (values above 1 mean distinct count is faster):

| Dataset | Polars 1.37.1 | DataFusion 51.0.0 | PySpark 4.1.1 |
| --- | ---: | ---: | ---: |
| SF 1 `web_sales` | 4.0 | 0.7 | 1.3 |
| SF 1 `catalog_sales` | 5.1 | 0.9 | 1.3 |
| SF 10 `web_sales` | 12.8 | 1.8 | 1.4 |
| SF 10 `catalog_sales` | 13.8 | 1.8 | 1.7 |

On DataFusion 51.0.0, self-join shrinks to a 1.2-1.4x lead at SF 1 and loses by 1.8x at SF 10. With 10% multi-warehouse orders, a self-join emits half as many rows as the input table. On SF 10 `catalog_sales`, it expands 9.4 million order-warehouse pairs into 50 million intermediate rows before deduplicating them. The February test measured a real effect on a data shape TPC-DS never produces.

### Retest after engine upgrades remove the split

Best times in milliseconds on November 2026 releases (Polars on its default streaming engine):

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

On DataFusion 55.0.0, distinct count beats self-join on all ten datasets: 1.3-1.6x faster on synthetic data and 2.6-3.5x faster on TPC-DS. On synthetic 1M, distinct count dropped from 227 ms on DataFusion 51.0.0 to 19.8 ms on 55.0.0 while self-join stayed at 31-34 ms.

Polars shifted too. On SF 10 data, self-join is 13-15x slower than distinct count on Polars' in-memory engine across all releases we tested, but 5.5x slower on Polars 2.1.0's default streaming engine[^polars2]. Upgrading changes pattern costs without touching query code.

### Use min/max to beat both original patterns

Pattern C (`min != max`) won 39 of 40 combinations of current release and dataset (the lone exception was DuckDB 2.0.0 at 100K synthetic orders, where distinct count led by 16%, or 0.6 ms). On SF 10 data, min/max beat distinct count by 2.7-2.8x on Polars 2.1.0, 3.6x on DuckDB 2.0.0, 3.6-4.6x on DataFusion 55.0.0, and 4.1-4.7x on PySpark 4.3.0.

On February releases the margin differed: Polars 1.37.1 distinct count beat min/max by 1.3-2.1x on synthetic data and tied on TPC-DS, while on DataFusion 51.0.0 min/max beat both self-join (2.5-18x) and distinct count (6-18x). The faster answer sat outside our original two-pattern comparison.

### Judge regressions on complete queries, not isolated steps

DuckDB runs SQL `EXISTS` directly, so we timed the isolated statement across DuckDB 1.4.4, 1.5.6, and 2.0.0. On SF 10 `catalog_sales`, isolated `EXISTS` slowed 5.2x from 104 ms on DuckDB 1.5.6 (which runs a semi join, checking only whether a match exists) to 540 ms on DuckDB 2.0.0 (which builds matching pairs via an inner join first).

When we ran the complete Q16, Q94, and Q95 queries on the same DuckDB releases, that regression vanished: SF 10 Q16 ran in 7 to 8 ms on all three versions, and SF 10 Q95 sped up from 332 ms on 1.5.6 to 60 ms on 2.0.0. Selective date, address, and site filters in the full queries shrank the input before the `EXISTS` step ran.

---

## Check query plans and NULL semantics before choosing a pattern

- **Self-join** deduplicates pairs, joins them, and deduplicates again. Output grows with the square of warehouses per order. PySpark shuffles (moves rows across partitions so equal keys meet)[^shuffle] four times for self-join, versus two for distinct count and one for min/max.
- **Distinct count** maintains a per-order set of warehouses. DataFusion 51.0.0 and 55.0.0 both plan two-stage aggregation (partial counts per partition combined into a final count), yet 55.0.0 ran 11x faster on synthetic 1M.
- **Min/max** makes one pass keeping two values per order: one grouped aggregate followed by a filter on every engine.

SQL's `<>` is never true for `NULL`, so an order with one real warehouse and one `NULL` is not multi-warehouse. Polars `n_unique()` counts `NULL` as a distinct value[^nunique] and included those orders: on SF 10 `catalog_sales`, it returned 1,599,816 orders where every other engine and pattern returned 1,599,778. `min` and `max` skip `NULL` on all four engines, matching SQL without extra filtering.

---

## Remove dead branches and measure complete-query gains

In BenchBox 0.5.0, Q94 ran the self-join on every expression-API platform because its query code passed `optimized=False`, forcing the self-join. Meanwhile, Polars Q95 and pandas Q94/Q95 carried the `NULL` counting defect (and pandas Q94 kept sales rows whose own warehouse was `NULL`).

BenchBox 0.5.1 ([PR #4169](https://github.com/BenchBox-dev/BenchBox/pull/4169)) removed the dead branch, fixed `NULL` handling, and switched Q16, Q94, and Q95 to min/max on every platform. BenchBox 0.6.0 ([PR #4264](https://github.com/BenchBox-dev/BenchBox/pull/4264)) applied the same pattern to TPC-H Q21.

We timed complete DataFrame Q16, Q94, and Q95 through `benchbox run` on BenchBox 0.5.0 versus 0.5.1 at TPC-DS SF 1 with identical engine releases (15 timed runs per side across three alternating rounds). Median times in milliseconds:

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

Every query ran faster on 0.5.1: 8-30% faster on Polars, 25-49% faster on DataFusion, and 41-51% faster on PySpark. (On DataFusion, the first timed Q16 pass in each set ran roughly twice as fast as the four after it on both releases, so medians are reported.)

---

## Apply five rules before keeping platform-specific code

1. **Attach engine versions and data shapes to every tuning.** Four DataFusion releases invalidated our February result. Record the versions and data shape beside any platform-specific code, and schedule a retest after major upgrades.
2. **Match synthetic test data to real cardinality.** Our synthetic orders averaged 1.2 lines; TPC-DS orders average 10. Self-join cost scales with the square of that number.
3. **Look outside the initial two candidates.** Framing the test as self-join versus distinct count hid the faster `min != max` pattern.
4. **Judge changes on complete queries, not isolated steps.** Isolated `EXISTS` slowed 5.2x on DuckDB 2.0.0 while complete Q16 stayed flat and Q95 ran 5.5x faster.
5. **Test that every platform branch actually executes.** A unit test asserting that DataFusion took its intended branch would have caught the case mismatch on day one.

---

## Reproduce the benchmark environment

- **Hardware**: Apple M4, 10 cores, 16 GB RAM, macOS 27.0.1, idle host.
- **Software**: Python 3.12; Polars 1.37.1, 1.44.2, 2.1.0; DuckDB 1.4.4, 1.5.6, 2.0.0; DataFusion 51.0.0, 55.0.0; PySpark 4.1.1, 4.3.0 on OpenJDK 21; BenchBox 0.5.0 and 0.5.1. Default settings and thread counts; Spark in `local[*]` mode.
- **Data**: Synthetic generator at six sizes (10K to 1M orders) plus TPC-DS `catalog_sales` and `web_sales` at SF 1 and SF 10 from DuckDB's `tpcds` extension (derived from TPC-DS data, not an official TPC benchmark result).
- **Protocol**: Isolated step ran in memory with 2 warm-ups and at least 9 timed interleaved iterations across two full passes (per-pass median ratios agreed within 5% for 9 of 10 datasets and within 11% for all). Complete queries ran 2 warm-ups and 9 timed runs on DuckDB SQL, and 3 alternating rounds of 1 warm-up and 5 timed passes per BenchBox release on DataFrame engines.

## Account for scale, cluster, and validation limits

- Complete DataFrame queries ran at SF 1 only because BenchBox's memory guard refused SF 10 on 16 GB RAM, and complete-query comparisons checked row counts (1 row each) rather than answer values between releases.
- Single machine, single node: a distributed Spark cluster pays higher network shuffle overhead than `local[*]`.
- Findings apply to this multi-warehouse step; other query patterns can still differ across engines.

---

## Re-evaluate engine-specific code after major upgrades

Testing old releases beside new ones separated three causes: the February measurement was accurate, the synthetic data shape was unrepresentative, and the engines moved on. Nine months after adding a platform branch, one simpler `min != max` query beat both original patterns in 39 of 40 tests and cut complete query times by 8-51%.

Run the BenchBox 0.5.1+ TPC-DS DataFrame suite on your own hardware with `benchbox run --platform polars-df --benchmark tpcds --scale 1 --queries Q16,Q94,Q95` to verify the timings locally.

---

## References

[^tpcds]: [TPC-DS Standard Specification v3.2.0](https://www.tpc.org/tpc_documents_current_versions/pdf/tpc-ds_v3.2.0.pdf), query templates for Q16 and Q95.

[^polars2]: [Polars upgrade guide, version 2.0](https://docs.pola.rs/releases/upgrade/2/), section "The Lazy API defaults to the streaming engine", accessed November 11, 2026.

[^duckdb2]: [Announcing DuckDB 2.0.0](https://duckdb.org/2026/10/21/announcing-duckdb-200.html), DuckDB, October 21, 2026.

[^shuffle]: [Spark RDD Programming Guide](https://spark.apache.org/docs/latest/rdd-programming-guide.html#shuffle-operations), section "Shuffle operations".

[^nunique]: [polars.Expr.n_unique](https://docs.pola.rs/api/python/stable/reference/expressions/api/polars.Expr.n_unique.html): "`null` is considered to be a unique value for the purposes of this operation."

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
