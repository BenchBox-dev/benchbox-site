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
meta_description: "BigQuery cost guardrails for benchmarks: maximum_bytes_billed via bq CLI and Python, daily custom quotas, BigQuery Editions, and scoped billing alerts."
hold: "Time-sensitive BigQuery pricing, Editions slot rates, and default quota rules must be verified against live Google Cloud documentation before 2027 publication."
---

# GCP cost controls for BigQuery benchmarking

*Part 2 of the Cloud Cost Controls for Benchmarking series*

Set a per-job byte limit on the queries you control. Lower the project's daily quota to catch other queries. Treat both as safeguards, then measure actual billed bytes. A budget notification is a warning, not a spending cap.

**TL;DR**: BigQuery on-demand pricing ($6.25/TiB scanned in US multi-region list pricing, 10 MB minimum per referenced table and per query) bills logical data processed rather than runtime. Pair per-job `maximum_bytes_billed`, a lowered daily `QueryUsagePerDay` quota, and a project-scoped billing budget.

*For the three-layer model and cross-cloud table, see the [series introduction](00-series-intro.md).*

**Permissions split**:
- **Solo developer (Layer 1)**: Can set `maximum_bytes_billed`, `--job_timeout_ms`, and `--dry_run` on every query.
- **Project / Billing admin (Layers 2-3)**: Needs `Quota Administrator` or `Service Usage Admin` for daily quotas, and `Billing Account Administrator` (plus `roles/billing.projectManager` if automating shutoff) for budgets.

---

## Measure billed bytes across all four default passes

BigQuery on-demand charges $6.25/TiB in US multi-region list pricing (first 1 TiB/month free, **10 MB minimum per referenced table and per query**)[^1]. On-demand charges depend on the logical bytes processed in referenced columns and partition pruning, not wall-clock time or source Parquet compression ratio. `LIMIT` does not reduce bytes billed on an unclustered table.

BenchBox runs **one warm-up and three measured passes by default**. For 22-query TPC-H, that means up to 88 query executions (passing `--iterations 1` still runs two passes). Measure billed bytes across the entire run at SF 1 before projecting the cost of SF 10 or SF 100.

### Compare slot-hours with billed TiB

BigQuery Editions (Standard, Enterprise, Enterprise Plus) bill by **slot-hours** rather than bytes scanned[^6]. Use on-demand with strict byte caps for sporadic runs; evaluate autoscaling Editions reservations only when recurring suites make slot ceilings cheaper than per-TiB scans.

---

## Enforce `maximum_bytes_billed` on every job

`maximum_bytes_billed` rejects any job whose estimated scan exceeds your ceiling before execution begins, at $0 cost (`bytesBilledLimitExceeded`)[^5]. It is a **query job configuration option**, not a SQL `OPTIONS (...)` clause. Size a per-query cap with `GiB * 1,073,741,824` bytes (for example, 100 GiB = `107,374,182,400` bytes, about $0.61 max at $6.25/TiB):

```bash
# Always qualify dataset.table (or set a default dataset)
bq query --use_legacy_sql=false --maximum_bytes_billed=107374182400 \
  "SELECT l_returnflag, SUM(l_quantity) FROM your_dataset.lineitem GROUP BY l_returnflag"
```

In Python (`google-cloud-bigquery`):

```python
from google.cloud import bigquery

client = bigquery.Client()
job_config = bigquery.QueryJobConfig(maximum_bytes_billed=107_374_182_400)
rows = client.query(
    "SELECT l_returnflag, SUM(l_quantity) FROM your_dataset.lineitem GROUP BY 1",
    job_config=job_config,
).result()
```

### Abort hung queries and dry-run at $0 cost

Pair byte caps with a wall-clock timeout (`--job_timeout_ms=300000`, 5 minutes) and estimate unfamiliar queries at $0 with `--dry_run`:

```bash
bq query --use_legacy_sql=false --dry_run --job_timeout_ms=300000 \
  "SELECT * FROM your_dataset.orders"
```

---

## Lower the default 200 TiB daily project quota

Ad-hoc console runs can omit `maximum_bytes_billed`. Starting in September 2025, Google Cloud applied a default 200 TiB/day project limit (~$1,250/day on-demand)[^4], which is far above a typical benchmark budget. Lower `QueryUsagePerDay` (or `QueryUsagePerUserPerDay`) in a dedicated benchmark project[^3].

**Unit warning**: the Cloud Console and the Cloud Quotas CLI do **not** use the same unit.

- **Cloud Console** (**IAM & Admin > Quotas & System Limits**, filter `Query usage per day`): enter **TiB** (for 500 GiB, enter `0.48828125`, NOT `512000`)[^3].
- **Cloud Quotas CLI**: inspect the metric's API unit with `gcloud beta quotas info describe QueryUsagePerDay --service=bigquery.googleapis.com --project="$PROJECT_ID"` first, and pass `--allow-high-percentage-quota-decrease` because dropping from 200 TiB exceeds the 10% safety threshold:

```bash
gcloud beta quotas preferences create \
  --preferred-value=512000 \
  --quota-id=QueryUsagePerDay \
  --service=bigquery.googleapis.com \
  --project="$PROJECT_ID" \
  --preference-id=benchmark-daily-500gib \
  --allow-high-percentage-quota-decrease
```

Note the monthly ceiling math: 500 GiB/day permits **$91.55 gross over 30 days** at $6.25/TiB, not $50. Once reached, new queries fail with `quotaExceeded` until midnight Pacific Time. Neither custom quotas nor billing alerts are exact real-time spending caps under concurrent bursts, so leave 10% to 20% headroom below your hard limit.

---

## Add a project-scoped billing budget and optional shutoff

Create monthly alerts scoped to your benchmark project (`--threshold-rule` takes decimal fractions `0.50`, `0.80`, `1.00`, not whole percentages `50`, `80`, `100`)[^7]:

```bash
gcloud billing budgets create \
  --billing-account="$BILLING_ACCOUNT_ID" \
  --display-name="Benchmark Budget" \
  --filter-projects="projects/$PROJECT_NUMBER" \
  --budget-amount=50USD \
  --threshold-rule=percent=0.50,basis=current-spend \
  --threshold-rule=percent=0.80,basis=current-spend \
  --threshold-rule=percent=1.00,basis=current-spend
```

Cloud Billing budgets alert only. Automated shutoff requires routing budget notifications through Pub/Sub to a Cloud Run function granted `roles/billing.projectManager` to unlink the project's billing account. Always scope the triggering budget with `--filter-projects` so another project cannot trigger shutdown. **Disabling billing can cause irreversible resource deletion**, not merely paused compute; isolate it to a disposable benchmark project and follow Google Cloud's [disable billing guidance](https://cloud.google.com/billing/docs/how-to/disable-billing-with-notifications)[^8].

---

## Run BenchBox with project quotas or Python per-job caps

`maximum_bytes_billed` is **not** a BenchBox CLI `--platform-option` key. Choose the execution path that matches the protection you need:

- **BenchBox CLI** relies on the project's `QueryUsagePerDay` quota as its guardrail:

```bash
benchbox run --platform bigquery --benchmark tpch --scale 1 --dry-run ./preview

benchbox run --platform bigquery --benchmark tpch --scale 1 \
  --phases load,power --non-interactive --acknowledge-billable-platform
```

- **Python adapter** enforces per-job `maximum_bytes_billed` directly on every query. Call `benchmark.generate_data()` before `run_with_platform(adapter)` (without it, tables are created empty) and configure Application Default Credentials (or `credentials_path`) plus a GCS staging bucket in the matching `location`:

```python
from benchbox import TPCH
from benchbox.platforms.bigquery import BigQueryAdapter

adapter = BigQueryAdapter(
    project_id="your-project-id",
    dataset_id="benchbox_tpch",
    location="US",
    staging_root="gs://your-staging-bucket/benchbox-data",
    query_cache=False,
    maximum_bytes_billed=107_374_182_400,
)
benchmark = TPCH(scale_factor=1.0)
benchmark.generate_data()
results = benchmark.run_with_platform(adapter)
```

---

## Budget separately for storage, streaming, and egress

- **Table storage, Storage Write API streaming ingest, BI Engine (in-memory cache), and cross-region egress** fall outside query-byte quotas.
- **BigQuery Editions commitments** bill baseline slots continuously whether idle or busy; autoscaling slots bill per second with a 1-minute minimum.

**Next in series**: [Snowflake credit controls for testing](03-snowflake-credit-controls.md) covers 60-second auto-suspend, warehouse and account resource monitors, and Snowflake Budgets.

---

## References

[^1]: [BigQuery Pricing](https://cloud.google.com/bigquery/pricing), Google Cloud. Illustrative US multi-region on-demand rate ($6.25/TiB scanned), first 1 TiB/month free, 10 MB minimum per referenced table and per query.
[^3]: [Create custom query quotas](https://cloud.google.com/bigquery/docs/custom-quotas), Google Cloud. Console TiB entry and `QueryUsagePerDay` / `QueryUsagePerUserPerDay` quotas.
[^4]: [Manage BigQuery costs with custom quotas](https://cloud.google.com/blog/products/data-analytics/manage-bigquery-costs-with-custom-quotas), Google Cloud Blog. September 2025 default 200 TiB daily project quota.
[^5]: [Estimate and control costs](https://cloud.google.com/bigquery/docs/best-practices-costs), Google Cloud. `maximum_bytes_billed` job configuration option.
[^6]: [BigQuery Pricing (Editions)](https://cloud.google.com/bigquery/pricing#editions_pricing), Google Cloud. Autoscaling slot reservations and capacity commitments.
[^7]: [gcloud billing budgets create](https://cloud.google.com/sdk/gcloud/reference/billing/budgets/create), Google Cloud CLI Reference. Decimal `--threshold-rule=percent=0.50` and `--filter-projects`.
[^8]: [Disable billing with notifications](https://cloud.google.com/billing/docs/how-to/disable-billing-with-notifications), Google Cloud. Irreversible deletion warning when unlinking billing.
