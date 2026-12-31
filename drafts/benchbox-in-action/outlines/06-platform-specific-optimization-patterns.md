# Companion Outline: Why one min/max query replaced our platform branch (Post #7)

**Maintained draft:** [`../drafts/06-platform-specific-optimization-patterns.md`](../drafts/06-platform-specific-optimization-patterns.md)
**Measurement notes:** [`../research/multi-warehouse-patterns-remeasured-2026-11-11.md`](../research/multi-warehouse-patterns-remeasured-2026-11-11.md)
**Chart:** [`../images/multi_warehouse_patterns.png`](../images/multi_warehouse_patterns.png)
**Release floor:** `requires_release: 0.5.1` (BenchBox PR #4169; TPC-H Q21 follow-up in 0.6.0 via PR #4264).

**Thesis and evidence boundary:**

- A letter-case bug (`platform == "datafusion"` vs `"DataFusion"`) kept a platform branch dead through BenchBox 0.5.0.
- Retested on an idle Apple M4 across February and November 2026 releases (two passes, 2 warm-ups + >=9 timed iterations per pass; 87% of best-time ratios agreed within 5%, all within 21%) on real TPC-DS data (`4-7` distinct warehouses/order) and sparse synthetic data (~1.2 distinct warehouses/order), `min != max` won all 16 real TPC-DS comparisons and 23 of 24 synthetic tests (39 of 40 combined, with Polars on its default streaming engine) and cut complete SF 1 Q16/Q94/Q95 times by 8-51%.
- Keep DuckDB 2.0.0 isolated `EXISTS` slowdown (5.2x) accurately contrasted with complete queries (`SF 10 Q16: 6.9 -> 7.6 ms`, `Q95: 332 -> 60 ms`).
