---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: cloud-cost-controls
post_number: 2
type: tutorial
tags:
  - bigquery
  - gcp
  - google-cloud
  - cloud-cost-controls
  - benchmarking
  - sql
meta_description: "BigQuery cost guardrails for benchmarks: maximum_bytes_billed via CLI and Python QueryJobConfig, daily custom quotas, BigQuery Editions, and Pub/Sub alerts."
hold: "Time-sensitive BigQuery pricing, Editions slot rates, and default quota rules must be verified against live Google Cloud documentation before 2027 publication."
---

# GCP cost controls for BigQuery benchmarking

*Part 2 of the Cloud Cost Controls for Benchmarking series*

> BigQuery job-level byte caps, daily Cloud Quotas, and Editions slot ceilings for predictable benchmark costs on Google Cloud.

**TL;DR**: BigQuery on-demand pricing ($6.25/TiB scanned in US multi-region list pricing, with a 10 MB minimum per table referenced) scales with bytes scanned rather than wall-clock runtime. Combine per-job `maximum_bytes_billed`, a project-level daily `QueryUsagePerDay` quota (configured in MiB, not bytes), and Cloud Billing budgets for a $50/month benchmark ceiling.

*For the three-layer model and cross-cloud matrix, see the [series introduction](00-series-intro.md).*

**Permissions split**:
- **Solo developer (Layer 1)**: Can set `maximum_bytes_billed`, `--job_timeout_ms`, and `--dry_run` on every query.
- **Project / Billing admin (Layers 2-3)**: Needs `Quota Administrator` or `Service Usage Admin` for daily quotas, and `Billing Account Administrator` (`roles/billing.projectManager` for automated shutoff) for budgets.

---

## Estimate scan costs before running BigQuery benchmarks

BigQuery on-demand bills by bytes scanned ($6.25/TiB in US multi-region list pricing, first 1 TiB/month free, **10 MB minimum per table referenced and per query**)[^1], not wall-clock time. There is no cluster to stop, and `LIMIT` does not cut your bill: BigQuery still scans every referenced column across the full table (or scanned partitions).

A full 22-query TPC-H power run touches `lineitem` and `orders` across ~15+ queries. Actual bytes billed vary with columnar compression and partitioning, so treat these as planning bands (`TiB scanned * $6.25`):

| Workload (22-query TPC-H power run) | Est. compressed/pruned scan | Est. uncompressed ceiling | Est. cost per run |
| --- | --- | --- | --- |
| TPC-H SF 1 (~1 GiB raw) | ~0.005 to 0.015 TiB | ~0.02 TiB | ~$0.03 to $0.13 (free tier) |
| TPC-H SF 10 (~10 GiB raw) | ~0.05 to 0.15 TiB | ~0.2 TiB | ~$0.31 to $1.25 |
| TPC-H SF 100 (~100 GiB raw) | ~0.3 to 0.8 TiB | ~2 TiB | ~$1.90 to $12.50 |

At SF 1, the 1 TiB/month free allowance covers light iteration. At SF 100, a 10-run debugging loop can cross $20 to $125 without caps.

### Switch to BigQuery Editions for recurring suites

BigQuery Editions (Standard, Enterprise, Enterprise Plus) bill by **slot-hours** (BigQuery slots are virtual CPUs dedicated to query execution) rather than bytes scanned[^6]. Autoscaling reservations scale in 50-slot increments on a pay-as-you-go basis (illustrative list rates around $0.04/slot-hour Standard and $0.06/slot-hour Enterprise; confirm live regional rates[^6]), while capacity commitments start at 100 slots on 1- or 3-year terms. Use on-demand with strict byte caps for sporadic runs; evaluate Editions only when recurring suites make slot caps cheaper than per-TiB scans.

---

## Cap every query before execution

### Enforce `maximum_bytes_billed` on every job

`maximum_bytes_billed` rejects any job whose estimated scan exceeds your ceiling before execution begins, at $0 cost (`bytesBilledLimitExceeded`)[^5]. It is a **query job configuration option**, not a SQL `OPTIONS (...)` clause.

For a $50/month benchmark project, a **100 GiB** per-query cap (`107,374,182,400` bytes, ~$0.61 max on-demand) stops runaway cross-joins while letting normal SF 10 queries run:

```bash
# --use_legacy_sql=false enforces Standard SQL
bq query --use_legacy_sql=false --maximum_bytes_billed=107374182400 \
  "SELECT l_returnflag, SUM(l_quantity) FROM lineitem GROUP BY l_returnflag"
```

In Python (`google-cloud-bigquery`):

```python
from google.cloud import bigquery

client = bigquery.Client()
job_config = bigquery.QueryJobConfig(maximum_bytes_billed=107_374_182_400)  # 100 GiB
rows = client.query("SELECT l_returnflag, SUM(l_quantity) FROM lineitem GROUP BY 1", job_config=job_config).result()
```

| Per-query cap | Bytes | Max on-demand cost (@ $6.25/TiB) |
| --- | --- | --- |
| 10 GiB | `10737418240` | ~$0.06 |
| 50 GiB | `53687091200` | ~$0.31 |
| 100 GiB | `107374182400` | ~$0.61 |
| 1 TiB | `1099511627776` | ~$6.25 |

### Abort hung queries and dry-run at $0 cost

Pair byte caps with a wall-clock timeout (`--job_timeout_ms=300000`, 5 minutes) and estimate unfamiliar queries at $0 with `--dry_run`:

```bash
bq query --use_legacy_sql=false --dry_run --job_timeout_ms=300000 "SELECT * FROM bigdata.orders"
```

---

## Lower the default 200 TiB daily project quota

Because ad-hoc console runs can omit `maximum_bytes_billed`, cap daily project scan volume with BigQuery's `QueryUsagePerDay` custom quota (or `QueryUsagePerUserPerDay`)[^3]. Starting in September 2025, Google Cloud applied a default 200 TiB/day limit to new projects (~$1,250/day on-demand)[^4], which is still far too high for a benchmark project.

### Size your daily quota in MiB, not bytes

For a $50/month budget (`$50 / $6.25 per TiB = 8 TiB/month`, ~270 GiB/day average), a **500 GiB/day** cap allows bursty test days while stopping a loop from burning the whole month in one afternoon.

**Critical unit check**: BigQuery's `QueryUsagePerDay` quota metric (`bigquery.googleapis.com/quota/query/usage`) is configured in **MiB**, not bytes (`500 GiB = 512,000 MiB`). Passing raw bytes sets a petabyte-scale ceiling. Set it in **Cloud Console > IAM & Admin > Quotas & System Limits** (filter `Query usage per day`) or via Google Cloud Quotas CLI:

```bash
gcloud beta quotas preferences create \
  --preferred-value=512000 \
  --quota-id=QueryUsagePerDay \
  --service=bigquery.googleapis.com \
  --project=benchmark-project \
  --preference-id=benchmark-daily-500gib
```

Once reached, new queries fail with `usageQuotaExceeded` until midnight Pacific Time. Because quota enforcement is approximate under concurrent bursts, set your daily limit 10% to 20% below your hard ceiling.

---

## Add a Cloud Billing budget and optional shutoff

Create monthly alerts at 50%, 80%, and 100% spend:

```bash
gcloud billing budgets create \
  --billing-account="$BILLING_ACCOUNT_ID" \
  --display-name="Benchmark Budget" \
  --budget-amount=50USD \
  --threshold-rule=percent=50,basis=current-spend \
  --threshold-rule=percent=80,basis=current-spend \
  --threshold-rule=percent=100,basis=current-spend
```

GCP Cloud Billing budgets send alerts only. Automated shutoff requires wiring a Cloud Pub/Sub messaging topic to a Gen 2 Cloud Run function (`@functions_framework.cloud_event`) granted `roles/billing.projectManager` to unlink the project's billing account when `costAmount >= budgetAmount`. Run automated billing-unlink only in a dedicated benchmark project (it halts storage and networking too); follow Google Cloud's official [Cap billing to stop usage](https://cloud.google.com/billing/docs/how-to/notify#cap_billing_to_stop_usage) sample if you need it. For most benchmark workflows, `maximum_bytes_billed` plus `QueryUsagePerDay` gives strong preventive control without custom functions.

---

## Run BenchBox against your guarded BigQuery project

Preview locally at $0, then execute against your quota-capped project passing `--platform-option maximum_bytes_billed` (or setting it in your BigQuery project configuration):

```bash
benchbox run --platform bigquery --benchmark tpch --scale 1 --dry-run ./preview

benchbox run --platform bigquery --benchmark tpch --scale 1 \
  --platform-option maximum_bytes_billed=107374182400 \
  --phases load,power --non-interactive --acknowledge-billable-platform
```

---

## Budget separately for storage, streaming, and egress

- **Table storage, high-throughput streaming ingest (Storage Write API), BI Engine (BigQuery's in-memory cache), and cross-region egress** fall outside query-byte quotas.
- **BigQuery Editions commitments** bill committed baseline slots continuously whether idle or busy; autoscaling slots bill per second with a 1-minute minimum.

---

## Follow this BigQuery pre-flight checklist

- Dry-run unfamiliar queries with `bq query --dry_run` before scaling past SF 1.
- Lower `QueryUsagePerDay` from 200 TiB to `512000` MiB (500 GiB) in your dedicated benchmark project.
- Pass `maximum_bytes_billed` on every job and preview with `--dry-run ./preview`.

**Next in series**: [Snowflake credit controls for testing](03-snowflake-credit-controls.md) covers 60-second auto-suspend, warehouse and account resource monitors, and Snowflake Budgets.

---

## References

[^1]: [BigQuery Pricing](https://cloud.google.com/bigquery/pricing), Google Cloud. Illustrative US multi-region on-demand rate ($6.25/TiB scanned), first 1 TiB/month free, 10 MB minimum per table referenced and per query.
[^3]: [Create custom query quotas](https://cloud.google.com/bigquery/docs/custom-quotas), Google Cloud. `QueryUsagePerDay` and `QueryUsagePerUserPerDay` quotas (measured in MiB).
[^4]: [Manage BigQuery costs with custom quotas](https://cloud.google.com/blog/products/data-analytics/manage-bigquery-costs-with-custom-quotas), Google Cloud Blog. September 2025 default 200 TiB daily project quota.
[^5]: [Estimate and control costs](https://cloud.google.com/bigquery/docs/best-practices-costs), Google Cloud. `maximum_bytes_billed` job configuration option.
[^6]: [BigQuery Pricing (Editions)](https://cloud.google.com/bigquery/pricing#editions_pricing), Google Cloud. Autoscaling slot reservations and capacity commitments.

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
