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
  - cloud-cost-controls
  - benchmarking
meta_description: "BigQuery cost guardrails for benchmarks: maximum_bytes_billed via CLI and Python QueryJobConfig, daily custom quotas, BigQuery Editions, and Pub/Sub alerts."
hold: "Time-sensitive BigQuery pricing, Editions slot rates, and default quota rules must be verified against live Google Cloud documentation before 2027 publication."
---

# GCP cost controls for BigQuery benchmarking

*Part 2 of the Cloud Cost Controls for Benchmarking series*

> BigQuery Editions, daily custom quotas, and job-level byte caps for predictable benchmark costs on Google Cloud.

**TL;DR**: BigQuery on-demand pricing ($6.25/TB scanned in US multi-region list pricing) scales with bytes scanned rather than runtime. Job-level `maximum_bytes_billed`, project-level daily custom quotas (`QueryUsagePerDay`), and billing budgets provide layered protection. Unlike AWS Budget Actions, GCP billing budgets are informational by default and require Pub/Sub plus a Cloud Function to disable billing automatically.

*For series methodology, pricing scope, and cross-platform comparison, see the [series introduction](00-series-intro.md).*

---

## Why BigQuery benchmarks need cost controls

BigQuery's serverless architecture removes cluster management, but it also removes the obvious "off switch." On-demand list pricing of $6.25/TB scanned[^1] charges by data processed, not wall-clock time. A `SELECT *` over a 100 GB table costs about $0.63 whether the query finishes in 2 seconds or 20 seconds.

For benchmark development loops, scan costs multiply quickly:

| Scenario | Approx. data scanned | Cost per run | 50 debug runs |
| --- | --- | --- | --- |
| TPC-H SF1 | ~1 GB | ~$0.01 | ~$0.50 |
| TPC-H SF10 | ~10 GB | ~$0.06 | ~$3.00 |
| TPC-H SF100 | ~100 GB | ~$0.63 | ~$31.50 |
| TPC-H SF1000 | ~1 TB | ~$6.25 | ~$312.50 |

These planning estimates assume one full scan per run at on-demand list pricing (`TB scanned * $6.25`).

At SF1, costs are tiny. At SF100 and above, a 50-run debugging loop crosses $30 quickly. Adding `LIMIT` does not save money either: BigQuery still scans the referenced columns across the table and bills for the full scan.

The first 1 TB of query data per month is free[^1], which covers light SF1 development. Once you iterate at SF100 or higher, you need explicit caps.

**BigQuery vs. Athena pricing context**: BigQuery lists at $6.25/TB compared to Athena's $5/TB[^2]. BigQuery has no per-query minimum scan charge (Athena charges a 10 MB minimum per query), and BigQuery provides native daily aggregate byte quotas per project whereas Athena workgroup controls are per-query only.

---

## BigQuery pricing models

BigQuery offers two main compute pricing models.

### On-demand pricing

- **$6.25/TB scanned** (illustrative US multi-region list rate)[^1]
- First 1 TB/month free
- Billed on bytes scanned, not execution time
- No per-query minimum scan charge
- `LIMIT` does not reduce bytes scanned

On-demand is the default model and fits sporadic benchmark runs well, provided you pair it with byte caps and project quotas.

### BigQuery Editions (slot-based capacity pricing)

BigQuery Editions (Standard, Enterprise, Enterprise Plus) bill by slot-hour capacity rather than bytes scanned[^6]. Autoscaling slot reservations let you set a maximum slot ceiling, giving you a predictable compute budget when running sustained or repeated benchmarks. Capacity commitments start at 100 slots.

**For most ad-hoc benchmark development, on-demand with strict byte caps and quotas is simpler and cheaper.** BigQuery Editions make sense when you run high-volume benchmark suites frequently enough that fixed capacity beats per-TB billing.

---

## Layered cost controls

Following the series three-layer pattern:

- **Layer 1 (Job-level hard caps)**: `maximum_bytes_billed` rejects any query whose estimated scan exceeds your ceiling before execution begins, at $0 cost.
- **Layer 2 (Project-level daily quotas)**: `QueryUsagePerDay` and `QueryUsagePerUserPerDay` cap aggregate bytes scanned across a project or user each day.
- **Layer 3 (Billing budgets and automation)**: Cloud Billing budgets alert at spend thresholds and can publish to Pub/Sub for custom Cloud Function enforcement.

---

## Job-level controls

### `maximum_bytes_billed`

`maximum_bytes_billed` sets a hard per-query byte ceiling. If BigQuery's query estimator predicts a scan above that limit, the job fails before execution and incurs no charge[^5].

**Important**: `maximum_bytes_billed` is a **query job configuration option**, not a SQL `OPTIONS (...)` clause on a `SELECT` statement. Set it through the `bq` CLI flag, the BigQuery Console query settings, or the client library's `QueryJobConfig`.

**`bq` CLI syntax**:

```bash
bq query --use_legacy_sql=false --maximum_bytes_billed=53687091200 \
  "SELECT c_name, SUM(o_totalprice) AS revenue
   FROM orders JOIN customer ON o_custkey = c_custkey
   GROUP BY c_name"
```

**Python client (`google-cloud-bigquery`) syntax**:

```python
from google.cloud import bigquery

client = bigquery.Client()
job_config = bigquery.QueryJobConfig(
    maximum_bytes_billed=53_687_091_200  # 50 GiB cap
)
job = client.query(
    "SELECT c_name, SUM(o_totalprice) AS revenue "
    "FROM orders JOIN customer ON o_custkey = c_custkey "
    "GROUP BY c_name",
    job_config=job_config,
)
rows = job.result()
```

**Behavior**: If estimated bytes exceed `maximum_bytes_billed`, BigQuery rejects the job immediately with `bytesBilledLimitExceeded` and bills $0[^5].

**Common byte caps**:

| Cap | Bytes | Max on-demand cost (@ $6.25/TB) |
| --- | --- | --- |
| 10 GiB | `10737418240` | ~$0.06 |
| 50 GiB | `53687091200` | ~$0.31 |
| 100 GiB | `107374182400` | ~$0.63 |
| 1 TiB | `1099511627776` | ~$6.25 |

**Trade-off for benchmarking**: Because `maximum_bytes_billed` must be supplied on every job, ad-hoc console runs can easily omit it. Wrap CLI runs in a helper script or pair job caps with a Layer 2 project quota. For TPC-H SF100 (~100 GB), a 200 GiB per-query cap gives headroom for multi-table joins while blocking accidental full-dataset loops.

### Job timeout

You can also bound query wall-clock runtime:

```bash
bq query --use_legacy_sql=false --job_timeout_ms=300000 "SELECT ..."
```

Timeout does not directly reduce on-demand scan billing, but it stops hung queries during benchmark harnesses.

### Dry run for cost estimation

Before executing an unfamiliar query, estimate its scan size at $0 cost:

```bash
bq query --use_legacy_sql=false --dry_run "SELECT * FROM bigdata.orders"
```

BigQuery validates the SQL and returns the estimated bytes processed without running the query.

---

## Project-level quotas

Project quotas catch aggregate spend even when someone forgets `maximum_bytes_billed` on an individual query.

### Custom quotas via Cloud Quotas API

BigQuery supports daily byte-scan quotas[^3]:

- **`QueryUsagePerDay`**: Total bytes scanned across the project per day.
- **`QueryUsagePerUserPerDay`**: Per-user daily limit within the project.

```bash
gcloud alpha services quota update \
  --service=bigquery.googleapis.com \
  --consumer=projects/benchmark-project \
  --quota-id=QueryUsagePerDay \
  --value=1099511627776
```

**Behavior**: Once the daily quota is reached, new queries fail with `usageQuotaExceeded`. Quotas reset at midnight Pacific Time.

**Permissions required**: Owner, Editor, Quota Administrator, or Service Usage Admin.

**Default daily quota note**: Starting in September 2025, Google Cloud began applying a default 200 TiB/day `QueryUsagePerDay` limit to new projects[^4]. While better than unlimited, 200 TiB/day is still far above a typical benchmark budget (~$1,250/day on-demand), so lower it explicitly for benchmark projects.

### Sizing a project quota

For a $50/month on-demand benchmark budget:

- `$50 / $6.25 per TB` = 8 TB/month
- `8 TB / 30 days` = ~267 GB/day average

Setting a 500 GiB daily quota gives burst headroom for active test days while preventing a runaway loop from draining the whole month in one afternoon:

```bash
gcloud alpha services quota update \
  --service=bigquery.googleapis.com \
  --consumer=projects/benchmark-project \
  --quota-id=QueryUsagePerDay \
  --value=536870912000
```

**Trade-off**: Custom quotas are enforced approximately, so concurrent queries can occasionally overshoot the limit slightly before enforcement kicks in. Set the quota 10% to 20% below your hard ceiling.

---

## Billing budgets and alerts

### Creating a budget

```bash
gcloud billing budgets create \
  --billing-account=BILLING_ACCOUNT_ID \
  --display-name="Benchmark Budget" \
  --budget-amount=50USD \
  --threshold-rule=percent=50,basis=current-spend \
  --threshold-rule=percent=80,basis=current-spend \
  --threshold-rule=percent=100,basis=current-spend
```

### Automated response (unlike AWS)

GCP Cloud Billing budgets are **informational by default**. Unlike AWS Budget Actions, there is no native switch to attach an IAM deny policy when spend crosses a threshold.

Automated shutoff requires wiring up three components:

1. Attach a Pub/Sub topic to the billing budget.
2. Trigger a Cloud Function from that Pub/Sub topic.
3. Have the function unlink the project's billing account (or revoke query permissions) when `costAmount >= budgetAmount`.

```python
import base64
import json
import os
from google.cloud import billing_v1

PROJECT_ID = os.environ["PROJECT_ID"]

def budget_alert_handler(event, context):
    budget_data = json.loads(base64.b64decode(event["data"]).decode())
    if budget_data["costAmount"] >= budget_data["budgetAmount"]:
        client = billing_v1.CloudBillingClient()
        client.update_project_billing_info(
            name=f"projects/{PROJECT_ID}",
            project_billing_info={"billing_account_name": ""},
        )
```

Unlinking billing halts all paid services in the project, including storage and networking, so use it only in dedicated benchmark projects. See Google Cloud's [Cap billing to stop usage](https://cloud.google.com/billing/docs/how-to/notify#cap_billing_to_stop_usage) guide for full error handling and IAM setup.

For most benchmark workflows, Layer 1 (`maximum_bytes_billed`) plus Layer 2 (`QueryUsagePerDay`) gives strong preventive control without maintaining custom billing functions.

---

## How BigQuery compares to AWS Athena

For the full five-platform comparison matrix, see the [series introduction](00-series-intro.md). Four BigQuery-versus-Athena differences matter most for benchmarks:

1. **Per-query caps**: Athena enforces `BytesScannedCutoffPerQuery` centrally on the workgroup; BigQuery enforces `maximum_bytes_billed` per job, so callers must pass it consistently.
2. **Daily aggregate limits**: BigQuery supports project-level and user-level daily scan quotas (`QueryUsagePerDay`) via Cloud Quotas; Athena workgroups have no native daily aggregate limit.
3. **Capacity pricing**: BigQuery Editions provide slot-based capacity caps; Athena is pay-per-scan (or provisioned capacity at a separate commitment level).
4. **Budget enforcement**: AWS offers native Budget Actions (IAM deny policies); GCP requires Pub/Sub plus a Cloud Function.

---

## Complete setup example

Putting all three layers together for a $50/month BigQuery benchmark budget:

```bash
# Layer 1: Wrapper script enforcing a 100 GiB per-query cap (~$0.63 max)
bq query --use_legacy_sql=false --maximum_bytes_billed=107374182400 \
  "SELECT l_returnflag, SUM(l_quantity) FROM lineitem GROUP BY l_returnflag"

# Layer 2: Project daily scan quota (500 GiB/day)
gcloud alpha services quota update \
  --service=bigquery.googleapis.com \
  --consumer=projects/benchmark-project \
  --quota-id=QueryUsagePerDay \
  --value=536870912000

# Layer 3: Monthly billing budget alerts at 50% and 80%
gcloud billing budgets create \
  --billing-account=BILLING_ACCOUNT_ID \
  --display-name="Benchmark Budget" \
  --budget-amount=50USD \
  --threshold-rule=percent=50,basis=current-spend \
  --threshold-rule=percent=80,basis=current-spend
```

Preview your BenchBox benchmark plan locally before running against BigQuery, then pass `--acknowledge-billable-platform` for the live run:

```bash
benchbox run --platform bigquery --benchmark tpch --scale 1 --dry-run ./preview

benchbox run --platform bigquery --benchmark tpch --scale 1 \
    --phases load,power --non-interactive --acknowledge-billable-platform
```

### Resulting protection

| Control | Limit | Enforcement |
| --- | --- | --- |
| Per-query (`maximum_bytes_billed`) | 100 GiB | Job fails before execution ($0) |
| Per-day aggregate (`QueryUsagePerDay`) | 500 GiB | `usageQuotaExceeded` error |
| Monthly budget | $50 | Email alerts at 50% and 80% |

---

## Limitations

**What query quotas do not cover**:

- **Storage costs**: Active and long-term table storage accrue separately with no query-quota cap.
- **Streaming inserts / Storage Write API**: Ingest charges fall outside query-byte quotas.
- **BI Engine**: Billed separately when enabled.
- **Cross-region transfer**: Egress charges are billed outside BigQuery scan quotas.

**Custom quota caveats**:

- Enforcement is approximate; concurrent bursts can overshoot slightly before rejection.
- Quotas reset at midnight Pacific Time (not configurable).
- Updating quotas requires Quota Administrator or Service Usage Admin permissions.

**BigQuery Editions caveats**:

- Capacity commitments start at 100 slots.
- Committed baseline slots bill whether idle or busy; autoscaling slots bill per second with a 1-minute minimum.

---

## Conclusions

BigQuery's per-TB on-demand pricing can add up quickly across iterative benchmark runs because there is no cluster to stop.

**Key takeaways**:

1. Set **`maximum_bytes_billed`** via `bq query` or `QueryJobConfig` (not SQL `OPTIONS`) so oversized queries fail at $0 before execution.
2. Lower **`QueryUsagePerDay`** from the 200 TiB project default to match your benchmark budget.
3. Evaluate **BigQuery Editions** when recurring suites make slot caps cheaper than per-TB scans.
4. Remember that **GCP billing budgets are alerts only** unless you wire Pub/Sub and a Cloud Function.

**Next steps**:

- Run `bq query --dry_run` against your benchmark queries to measure baseline scan sizes.
- Set `QueryUsagePerDay` on your dedicated benchmark project.
- Preview with `benchbox run --platform bigquery --dry-run ./preview` before running live phases.

**Next in series**: [Snowflake credit controls for testing](03-snowflake-credit-controls.md) covers resource monitors, warehouse auto-suspend, and Snowflake Budgets for predictable credit spend.

---

## References

[^1]: [BigQuery Pricing](https://cloud.google.com/bigquery/pricing), Google Cloud. Illustrative US multi-region on-demand rate ($6.25/TB scanned), first 1 TB/month free.

[^2]: [Amazon Athena Pricing](https://aws.amazon.com/athena/pricing/), AWS. $5/TB scanned and 10 MB per-query minimum for comparison.

[^3]: [Create custom query quotas](https://cloud.google.com/bigquery/docs/custom-quotas), Google Cloud. `QueryUsagePerDay` and `QueryUsagePerUserPerDay` quotas.

[^4]: [Manage BigQuery costs with custom quotas](https://cloud.google.com/blog/products/data-analytics/manage-bigquery-costs-with-custom-quotas), Google Cloud Blog. September 2025 default 200 TiB daily project quota.

[^5]: [Estimate and control costs](https://cloud.google.com/bigquery/docs/best-practices-costs), Google Cloud. `maximum_bytes_billed` job configuration option.

[^6]: [BigQuery Pricing (Editions)](https://cloud.google.com/bigquery/pricing#editions_pricing), Google Cloud. BigQuery Editions slot-based capacity pricing.

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
