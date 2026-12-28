# Companion Outline: SCD Type 2 declarative CDC vs portable SQL

**Maintained draft:** [`../drafts/apply-changes-into-vs-standard-sql.md`](../drafts/apply-changes-into-vs-standard-sql.md)
**Verification log:** [`../research/apply-changes-into-vs-merge-verification-2026-06-27.md`](../research/apply-changes-into-vs-merge-verification-2026-06-27.md)
**Chart:** [`../images/scd2_duckdb_scaling.png`](../images/scd2_duckdb_scaling.png)

**Thesis and evidence boundary:**

- A basic SCD Type 2 close-and-insert takes 20 non-comment lines of standard SQL once incoming changes are staged and classified, whereas `AUTO CDC` consumes a raw streaming change feed in ~8 lines on Databricks pipelines (serverless, Pro, or Advanced) and Apache Spark 4.3 declarative targets (`SPARK-58321`, `SPARK-58261`).
- Measured DuckDB 2.0.1 scaling covers the three 60-row customer SCD Type 2 operations only (`merge_scd_type2_basic`, `merge_scd_type2_no_change`, `merge_scd_type2_new_keys_only`: `2.890` to `4.440 ms` across 100x dimension growth). Do **not** compare against `merge_simple_upsert_small`, which runs a 10-key `orders` upsert rather than the 60-row `customer` batch.
- Keep measured execution claims scoped to DuckDB 2.0.1 until other SQL warehouses are timed directly.
