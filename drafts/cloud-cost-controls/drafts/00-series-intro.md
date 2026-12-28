---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: cloud-cost-controls
post_number: 0
type: guide
tags:
  - cloud-cost-controls
  - benchmarking
  - aws
  - bigquery
  - snowflake
  - databricks
  - azure
meta_description: "Practical cost guardrails for cloud analytics benchmarks on AWS, BigQuery, Snowflake, Databricks, and Azure with layered limits and verified CLI workflows."
hold: "Time-sensitive cross-cloud pricing units, minimum billing rules, and vendor enforcement claims must be verified against live vendor documentation before 2027 publication."
---

# Cloud cost controls for benchmarking

A budget email can arrive after the benchmark finishes. Find out what stops the current query, what prevents the next one, and what keeps billing afterward.

**TL;DR**: Cloud analytics services bill by Redshift Processing Units (RPU-hours), TiB scanned, credits, Databricks Units (DBUs), Data Warehouse Units (DWUs), or Fabric Capacity Units (CUs). Apply hard service limits first, aggregate quotas and alerts second, and account backstops third before running live benchmarks.

---

## Apply the three-layer guardrail pattern

Every runbook in this series follows one sequence in BenchBox (`v0.6.0+`):

1. Configure service-level caps before starting compute.
2. Preview queries locally at $0 with `--dry-run ./preview`:

```bash
benchbox run --platform redshift --benchmark tpch --scale 1 --dry-run ./preview
```

3. Run live with `--non-interactive --acknowledge-billable-platform` only after caps are active. Remember that BenchBox's default power phase runs **one warm-up pass plus three measured iterations** (up to 88 query executions for 22-query TPC-H).

![Cloud cost control guide comparing what bills, what stops new work, and what keeps billing across AWS, BigQuery, Snowflake, Databricks, and Azure](../images/layered_cost_controls.png)

Cost examples across the series use illustrative US list rates from cited vendor docs; confirm your regional rates before running.

---

## Pick your platform runbook and compare hard stops

Start with [Post 6 (The AWS Free Tier trap)](06-aws-free-tier-trap.md) if you are opening a new AWS account, or jump to your platform runbook:

| # | Runbook | Pricing unit | Service cap (Layer 1) | Can a budget stop spend? | Minimum billing |
| --- | --- | --- | --- | --- | --- |
| 1 | [AWS: Redshift, Athena, EMR](01-aws-cost-controls-analytics-benchmarks.md) | RPU-hr / TB scanned / vCPU+GB-hr | Redshift `deactivate` cap / Athena byte cutoff / EMR max capacity | Yes (Budget Actions IAM deny on listed actions) | 60s (Redshift, EMR) / 10 MB (Athena)[^aws] |
| 2 | [GCP BigQuery](02-gcp-bigquery-cost-controls.md) | TiB scanned / slot-hours | Per-job `maximum_bytes_billed` + daily `QueryUsagePerDay` quota | No natively (Pub/Sub + Cloud Run unlink) | 10 MB per table and per query[^bq] |
| 3 | [Snowflake](03-snowflake-credit-controls.md) | Credits | 60s auto-suspend + warehouse and account resource monitors | Yes (account resource monitor; Budgets alert only) | 60s per resume[^sf] |
| 4 | [Databricks](04-databricks-cost-controls.md) | DBUs (+ cloud VMs on classic) | Warehouse auto-stop (SQL) / cluster policy (classic Spark) | **No** (alerts only, up to 24h lag) | Per-second |
| 5 | [Azure Synapse & Fabric](05-azure-synapse-fabric-cost-controls.md) | DWU-hr / TB scanned / CU-hr | Scripted pause/suspend + Synapse Serverless TB limit | No natively (Action Group + Logic App) | 1 hr rounded up (Dedicated) / 10 MB (Serverless) / 1 min (Fabric)[^az] |
| 6 | [The AWS Free Tier trap](06-aws-free-tier-trap.md) | Free Plan credits / idle infra | Plan check, Organizations rules, idle resource audits | Budget alert + manual/scripted teardown | Varies by service |

---

## References

[^aws]: [Amazon Redshift Pricing](https://aws.amazon.com/redshift/pricing/), [Amazon Athena Pricing](https://aws.amazon.com/athena/pricing/), and [Amazon EMR Pricing](https://aws.amazon.com/emr/pricing/), AWS.
[^bq]: [BigQuery Pricing](https://cloud.google.com/bigquery/pricing), Google Cloud. On-demand 10 MB minimum per referenced table and per query.
[^sf]: [Understanding compute cost](https://docs.snowflake.com/en/user-guide/cost-understanding-compute), Snowflake Documentation.
[^az]: [Azure Synapse Analytics Pricing](https://azure.microsoft.com/en-us/pricing/details/synapse-analytics/) and [Microsoft Fabric Pricing](https://azure.microsoft.com/en-us/pricing/details/microsoft-fabric/), Microsoft Azure.
