# Companion Outline: GCP cost controls for BigQuery benchmarking (Post #2)

**Maintained draft:** [`../drafts/02-gcp-bigquery-cost-controls.md`](../drafts/02-gcp-bigquery-cost-controls.md)
**Status:** Held pending live Google Cloud pricing, Editions, and quota verification before 2027 publication.

**Scope and pre-publication gates:**

- Cover BigQuery on-demand billing (logical bytes scanned, 10 MB min per referenced table and per query, BenchBox's 4-pass default), `maximum_bytes_billed` via `bq`/Python `BigQueryAdapter` (not a CLI `--platform-option`), daily `QueryUsagePerDay` quota (Cloud Console **TiB** vs `gcloud beta quotas` `--allow-high-percentage-quota-decrease`, `quotaExceeded` error), BigQuery Editions slot-hours, and project-scoped `--filter-projects` billing budgets with fractional `percent=0.50/0.80/1.00`.
- Verify live Google Cloud rates, default project quota, and irreversible billing-unlink warning before lifting `hold:`.
