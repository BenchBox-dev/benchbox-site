# Post outline: BenchBox in action, when the same query needs different code

**Series**: BenchBox in Action | **Post #7**
**Draft**: [06-platform-specific-optimization-patterns.md](../drafts/06-platform-specific-optimization-patterns.md)
**Target length**: 2,400-2,800 words
**Status**: Remeasured and revised November 2026; synced with BenchBox v0.6.0 PR history

---

## Thesis

> A platform-specific code path is true for the engine versions and data shape it was measured on. Rerun nine months later on both synthetic and real TPC-DS data, the split between Polars and DataFusion disappeared, and a third pattern (`min` and `max` per order) was fastest in 39 of 40 tests across Polars, DuckDB, DataFusion, and PySpark.

---

## Structure

1. **Introduction**: February 2026 finding (self-join vs distinct count on Polars 1.37 and DataFusion 51), why we added a platform branch, and why the branch never executed (case mismatch `"datafusion"` vs `"DataFusion"`).
2. **The problem**: Multi-warehouse detection in TPC-DS Q16, Q94, and Q95 (`EXISTS` correlated subquery rewritten as Pattern A self-join, Pattern B `n_unique`, Pattern C `min != max`).
3. **February baseline & November 2026 rerun setup**: Old vs newer engine versions (Polars 1.37.1 -> 2.1.0, DuckDB 1.4.4 -> 2.0.0, DataFusion 51.0.0 -> 55.0.0, PySpark 4.1.1 -> 4.3.0), synthetic vs TPC-DS SF 1 / SF 10 data shapes, idle Apple M4 methodology.
4. **Results & chart (`../images/multi_warehouse_patterns.png`)**:
   - February result reproduces on synthetic data with February engine versions.
   - Reverses on TPC-DS data for DataFusion 51.0.0 because real orders have 4 to 7 warehouses.
   - Split vanishes on DataFusion 55.0.0; Pattern C (`min`/`max`) wins 39 of 40 current-release tests.
   - Isolated `EXISTS` slows on DuckDB 2.0.0, while complete Q16/Q94/Q95 do not.
5. **Query plans & NULL correctness**: Why each plan costs what it does, and why Polars `n_unique()` counting NULL required dropping NULLs whereas `min`/`max` naturally matched SQL `<>`.
6. **What changed in BenchBox**:
   - Core [PR #4169](https://github.com/BenchBox-dev/BenchBox/pull/4169) (shipped in `v0.5.1`): removed dead branches, fixed NULL handling, moved Q16/Q94/Q95 to `min`/`max` (8% to 51% faster on SF 1 complete queries across Polars, DataFusion, PySpark).
   - TPC-H Q21 follow-up: [PR #4196](https://github.com/BenchBox-dev/BenchBox/pull/4196) was reverted before `v0.5.1` in [PR #4200](https://github.com/BenchBox-dev/BenchBox/pull/4200) due to a PySpark plan regression, then replaced by Spark-safe [PR #4264](https://github.com/BenchBox-dev/BenchBox/pull/4264) in `v0.6.0`.
7. **Methodology takeaways & limitations**: Version/data-shape attachment, testing benchmark data shape, checking outside two candidates, complete-query timing over isolated steps, and testing platform branches.

---

## Evidence sources

- [multi-warehouse-patterns-remeasured-2026-11-11.md](../research/multi-warehouse-patterns-remeasured-2026-11-11.md) (2026-11-19/20 idle-machine rerun, plans, and complete-query timings)
- [platform-optimization-patterns.md](../research/platform-optimization-patterns.md) (historical February 2026 M1 investigation)
