# Companion Outline: Databricks cost controls for benchmarking (Post #4)

**Maintained draft:** [`../drafts/04-databricks-cost-controls.md`](../drafts/04-databricks-cost-controls.md)
**Status:** Held pending live Databricks DBU rate and serverless policy verification before 2027 publication.

**Scope and pre-publication gates:**

- Separate Serverless SQL Warehouse controls (warehouse size, max clusters, auto-stop; compute bundled in DBU rate) from classic Spark controls (creation-time cluster policies with JSON-encoded `definition`, `max_clusters_per_user`, `CAN_USE` + revoking unrestricted creation, zero-idle spot instance pools supporting `SPOT`/`ON_DEMAND`/`SPOT_WITH_FALLBACK`, and separate cloud VM billing alerts).
- Keep BenchBox CLI aligned with `release-pin/doc-contracts.json`: save `http_path` via `benchbox setup` and pass `--platform-option "compute_resource=$WAREHOUSE_ID"`.
- Verify live Databricks pricing and API payloads before lifting `hold:`.
