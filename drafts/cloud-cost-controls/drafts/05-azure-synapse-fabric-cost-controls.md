---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: cloud-cost-controls
post_number: 5
type: tutorial
tags:
  - azure
  - synapse
  - fabric
  - cloud-cost-controls
  - benchmarking
meta_description: "Azure Synapse and Microsoft Fabric benchmark cost controls: whole-hour DWU billing, resume-run-pause scripts, serverless TB limits, and Cost Management budgets."
hold: "Time-sensitive Azure Synapse DWU/serverless rates, Microsoft Fabric CU pricing, and az CLI budget commands must be verified against official Microsoft pricing and docs before 2027 publication."
---

# Azure Synapse and Fabric cost controls for benchmarking

*Part 5 of the Cloud Cost Controls for Benchmarking series*

Synapse Dedicated SQL pools and Microsoft Fabric capacities never auto-pause. Run every benchmark inside a self-contained script or subshell that resumes compute, waits until ready, runs BenchBox, and pauses on exit even if a step fails.

**TL;DR**: Synapse Dedicated SQL bills whole-hour Data Warehouse Units (DWUs) with manual pause, Synapse Serverless SQL bills per TB scanned with native TB limits, Synapse Spark auto-pauses, and Fabric bills per-minute Capacity Units (CUs) with manual suspend. Azure Cost Management budgets alert only unless wired to Action Groups and Logic Apps.

*For the three-layer model and cross-cloud table, see the [series introduction](00-series-intro.md).*

**Permissions split**:
- **Solo developer (Layer 1)**: Needs Serverless SQL rights for `sp_set_data_processed_limit`, or contributor rights on a benchmark pool/capacity to pause and resume.
- **Subscription / RG admin (Layer 3)**: Needs Cost Management Contributor and a managed identity to attach Action Groups and Logic Apps.

---

## Match your controls to the right Azure engine

| Service | Pricing Model | Illustrative List Rate | Auto-Pause |
| --- | --- | --- | --- |
| [Synapse Dedicated SQL Pool](#pause-synapse-dedicated-sql-pools-after-every-session) | Data Warehouse Units (DWU-hours, whole-hour billing) | DW100c ~$1.51/hr[^1] | No (manual pause) |
| [Synapse Serverless SQL Pool](#cap-data-scanned-on-synapse-serverless-sql-pools) | Per-TB scanned (10 MB minimum) | ~$5/TB[^2] | N/A (serverless) |
| [Synapse Spark Pool](#enable-auto-pause-on-synapse-spark-pools) | Per-vCore-hour (prorated by minute) | ~$0.14/vCore-hour[^9] | Yes |
| [Microsoft Fabric](#suspend-microsoft-fabric-capacities-between-runs) | Capacity Units (CU, 1-min minimum) | ~$0.18/CU-hr (F2 ~$263/mo)[^3] | No (manual suspend) |

---

## Pause Synapse Dedicated SQL pools after every session

Dedicated SQL pools bill the **highest DWU level active during each clock billing hour**[^1]. A 5-minute run pays for a full hour, and a short session crossing an hour boundary can incur two hours. Batch runs inside one active hour and always pause when done (paused pools bill $0 compute, though storage continues billing at ~$0.02/GB-month plus snapshots past 7 days[^1]).

### Resume, run, and pause the pool

Run the sequence inside a standalone script or explicit subshell with `set -euo pipefail` (never paste a bare `trap ... EXIT` into an interactive shell, where `EXIT` waits until you close the terminal). Verify that your saved `benchbox setup --platform synapse` endpoint targets `benchmarkpool` before resuming, then confirm the paused state after exit (resume takes 1 to 2 minutes; pause cancels in-flight transactions)[^4]:

```bash
# 1. Preview locally at $0 and verify target endpoint in ./preview
benchbox run --platform synapse --benchmark tpch --scale 1 --dry-run ./preview

# 2. Resume, wait until Online, run, and pause in an isolated subshell
(
  set -euo pipefail
  cleanup() {
    az synapse sql pool pause --name benchmarkpool --workspace-name myworkspace --resource-group my-rg || true
    az synapse sql pool show --name benchmarkpool --workspace-name myworkspace --resource-group my-rg --query status -o tsv
  }
  trap cleanup EXIT

  az synapse sql pool resume --name benchmarkpool --workspace-name myworkspace --resource-group my-rg
  az synapse sql pool wait --name benchmarkpool --workspace-name myworkspace --resource-group my-rg --custom "status=='Online'"

  benchbox run --platform synapse --benchmark tpch --scale 1 \
    --phases load,power --non-interactive --acknowledge-billable-platform
)
```

---

## Cap data scanned on Synapse Serverless SQL pools

Serverless SQL pools charge ~$5/TB scanned (10 MB minimum per query; DDL is free)[^2]. Set native daily, weekly, and monthly TB ceilings in T-SQL or Synapse Studio (**Manage > SQL pools > Serverless > Cost control**):

```sql
EXEC sp_set_data_processed_limit @type = N'daily',   @limit_tb = 1;  -- ~$5/day threshold
EXEC sp_set_data_processed_limit @type = N'weekly',  @limit_tb = 5;
EXEC sp_set_data_processed_limit @type = N'monthly', @limit_tb = 20;
```

An in-flight query that crosses the limit can finish and push total spend slightly above 1 TB; subsequent queries fail immediately with `Query is rejected because SQL Serverless budget limit for a period is exceeded`. Serverless SQL caps aggregates only (there is no per-query byte cutoff).

---

## Enable auto-pause on Synapse Spark pools

Synapse Spark pools bill per vCore-hour (~$0.14/vCore-hour, prorated by minute, 3-node minimum)[^9]. Pass a currently supported `--spark-version` (such as `3.5`; Spark 3.4 is end-of-support; verify supported runtimes in Azure docs before creating) and a valid alphanumeric pool name (`^[a-zA-Z0-9]{1,15}$`)[^10]:

```bash
az synapse spark pool create \
  --name benchmarkspark --workspace-name myworkspace --resource-group my-rg \
  --spark-version 3.5 --node-count 3 --node-size Medium \
  --enable-auto-pause true --delay 15

az synapse spark pool update \
  --name benchmarkspark --workspace-name myworkspace --resource-group my-rg \
  --enable-auto-scale true --min-node-count 3 --max-node-count 10
```

**Close Synapse Studio tabs after runs**: open browser tabs send keep-alive heartbeats that block Spark auto-pause. Drive runs from the CLI instead.

---

## Suspend Microsoft Fabric capacities between runs

Fabric bills a unified Capacity Unit (CU) pool shared across Warehouse, Lakehouse, Spark, and Power BI at ~$0.18/CU-hour pay-as-you-go (F2 = 2 CUs, scaling linearly through F64; OneLake storage bills separately at ~$23/TB-month and keeps billing while suspended)[^3].

**Do not mistake throttling or suspension for free burst relief**: Fabric smooths burst compute into future time windows and applies graduated throttling (interactive delay, interactive rejection, background rejection) as accumulated future capacity consumption builds up, without stopping billing[^7]. When you pause a capacity, any outstanding smoothed usage and cumulative overage settle on your bill immediately rather than disappearing[^5].

> **Data-loss warning:** Use an empty dedicated Fabric warehouse. BenchBox replaces tables named `orders`, `customer`, and other benchmark tables during loading, even without `--force`.

Install the `microsoft-fabric` Azure CLI extension (`az extension add --name microsoft-fabric`), confirm your saved BenchBox target points to that capacity's warehouse, and run inside an isolated subshell that waits for `Active` readiness and confirms `Paused` on exit[^5]:

```bash
# 1. Preview locally at $0
benchbox run --platform fabric_dw --benchmark tpch --scale 1 --dry-run ./preview

# 2. Resume, wait until Active, run, and suspend in an isolated subshell
(
  set -euo pipefail
  cleanup() {
    az fabric capacity suspend --resource-group my-rg --capacity-name myfabriccap || true
    az fabric capacity show --resource-group my-rg --capacity-name myfabriccap --query state -o tsv
  }
  trap cleanup EXIT

  az fabric capacity resume --resource-group my-rg --capacity-name myfabriccap
  until [ "$(az fabric capacity show --resource-group my-rg --capacity-name myfabriccap --query state -o tsv)" = "Active" ]; do
    sleep 5
  done

  benchbox run --platform fabric_dw --benchmark tpch --scale 1 \
    --phases load,power --non-interactive --acknowledge-billable-platform
)
```

---

## Add an Azure Cost Management budget and auto-pause hook

Scope the budget to the same resource group (`my-rg`) that holds your benchmark resources (`--start-date` must be the first of the month in `YYYY-MM-DD` format)[^8]:

```bash
START_DATE="$(date +%Y-%m-01)"
END_DATE="$(date -v+1y +%Y-%m-01 2>/dev/null || date -d '+1 year' +%Y-%m-01)"

az consumption budget create \
  --budget-name "Azure-Analytics-Benchmark" \
  --amount 100 \
  --category cost \
  --time-grain monthly \
  --start-date "$START_DATE" \
  --end-date "$END_DATE" \
  --resource-group my-rg
```

`az consumption budget create` does not accept an inline `--notifications` flag. Attach email alerts (50%, 80%, 100%) and an **Action Group** through Azure Portal, an ARM/Bicep template (`Microsoft.Consumption/budgets`), or the Budgets REST API[^8]. Wire the Action Group to a **Logic App** or **Azure Function** with a managed identity holding contributor rights on `my-rg` to call the Synapse pause or Fabric suspend API automatically.

---

## Price full four-pass runs from measured usage

BenchBox runs **one warm-up and three measured passes by default** (up to 88 query executions for 22-query TPC-H). On Synapse Dedicated SQL, batching a full SF 1 or SF 10 run inside a single billing hour costs one hour of your chosen DWU tier (for example, ~$1.51 for DW100c or ~$7.55 for DW500c).

On Synapse Serverless SQL, measure total bytes scanned across all four passes at SF 1 before projecting SF 10 or SF 100. For reference, a 50% to 80% Parquet scan reduction on a hypothetical 1 to 2 TB uncompressed scan yields 0.2 to 1.0 TB ($1.00 to $5.00 per pass before multiplying by passes).

**Next in series**: [The AWS Free Tier trap](06-aws-free-tier-trap.md) covers AWS's post-July 2025 Free Plan, Organizations Paid upgrades, and idle resources that bill from day one.

---

## References

[^1]: [Azure Synapse Analytics Pricing](https://azure.microsoft.com/en-us/pricing/details/synapse-analytics/), Microsoft Azure. Whole-hour DWU billing, storage rates, and reserved capacity.
[^2]: [Cost management for serverless SQL pool](https://learn.microsoft.com/en-us/azure/synapse-analytics/sql/data-processed), Microsoft Learn. Per-TB pricing and `sp_set_data_processed_limit`.
[^3]: [Microsoft Fabric Pricing](https://azure.microsoft.com/en-us/pricing/details/microsoft-fabric/), Microsoft Azure. CU rates, per-minute billing, and OneLake storage.
[^4]: [Pause and resume compute in dedicated SQL pool](https://learn.microsoft.com/en-us/azure/synapse-analytics/sql-data-warehouse/pause-and-resume-compute-portal), Microsoft Learn. Pause/resume behavior.
[^5]: [Pause and resume your capacity (Fabric)](https://learn.microsoft.com/en-us/fabric/enterprise/pause-resume), Microsoft Learn. Fabric capacity management.
[^7]: [Understand your Fabric capacity throttling](https://learn.microsoft.com/en-us/fabric/enterprise/throttling), Microsoft Learn. Bursting, smoothing, and throttling stages.
[^8]: [Create and manage budgets](https://learn.microsoft.com/en-us/azure/cost-management-billing/costs/tutorial-acm-create-budgets), Microsoft Learn. Azure Cost Management budgets, CLI arguments, and Action Groups.
[^9]: [Azure Synapse Analytics Pricing (Apache Spark Pools)](https://azure.microsoft.com/en-us/pricing/details/synapse-analytics/), Microsoft Azure. Illustrative vCore-hour pricing, prorated per minute.
[^10]: [az synapse spark pool CLI reference](https://learn.microsoft.com/en-us/cli/azure/synapse/spark/pool?view=azure-cli-latest), Microsoft Learn. Required `--spark-version` and naming rules.
