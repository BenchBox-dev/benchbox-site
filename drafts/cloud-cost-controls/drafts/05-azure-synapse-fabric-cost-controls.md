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
meta_description: "Azure Synapse and Microsoft Fabric benchmark cost controls: hourly DWU rounding, pause/resume scripts, serverless TB limits, and Cost Management budgets."
hold: "Time-sensitive Azure Synapse DWU/serverless rates, Microsoft Fabric CU pricing, and az CLI budget commands must be verified against official Microsoft pricing and docs before 2027 publication."
---

# Azure Synapse and Fabric cost controls for benchmarking

*Part 5 of the Cloud Cost Controls for Benchmarking series*

> DWU pause/resume automation, serverless TB limits, Fabric capacity suspension, and Azure Cost Management hooks for predictable benchmark spend.

**TL;DR**: Microsoft's analytics stack spans three billing models: Synapse Dedicated SQL pools (whole-hour Data Warehouse Units with manual pause), Synapse Serverless SQL pools (per-TB scanned with native daily/weekly/monthly TB limits), and Microsoft Fabric (per-minute Capacity Units with manual pause). Azure Cost Management budgets alert by default and require Action Groups plus Logic Apps or Azure Functions to pause compute automatically.

*For the three-layer model and cross-cloud matrix, see the [series introduction](00-series-intro.md).*

**Permissions split**:
- **Solo developer (Layer 1)**: Needs `SQL Serverless` permissions for `sp_set_data_processed_limit`, or contributor rights on a benchmark pool/capacity to pause and resume.
- **Subscription / RG admin (Layer 3)**: Needs Cost Management Contributor and an Azure managed identity (service credential) to attach Action Groups and Logic Apps.

**Jump to your engine**: [Dedicated SQL Pool](#pause-synapse-dedicated-sql-pools-after-every-session) | [Serverless SQL Pool](#cap-data-scanned-on-synapse-serverless-sql-pools) | [Synapse Spark](#enable-auto-pause-on-synapse-spark-pools) | [Microsoft Fabric](#suspend-microsoft-fabric-capacities-between-runs)

---

## Match your controls to the right Azure engine

| Service | Pricing Model | Illustrative List Rate | Auto-Pause |
| --- | --- | --- | --- |
| Synapse Dedicated SQL Pool | Data Warehouse Units (DWU-hours, 1-hr min rounded up) | DW100c ~$1.51/hr (~$1,100/mo 24x7)[^1] | No (manual pause) |
| Synapse Serverless SQL Pool | Per-TB scanned (10 MB minimum) | ~$5/TB[^2] | N/A (serverless) |
| Synapse Spark Pool | Per-vCore-hour (prorated by minute) | ~$0.14/vCore-hour[^9] | Yes |
| Microsoft Fabric | Capacity Units (CU, 1-min minimum) | ~$0.18/CU-hr (F2 ~$263/mo)[^3] | No (manual pause) |

Synapse Dedicated SQL pools never auto-pause and round billing up to full hours: a 5-minute run bills a full hour, and an unpaused pool bills continuously.

---

## Pause Synapse Dedicated SQL pools after every session

Dedicated SQL pools scale linearly from `DW100c` (~$1.51/hr, 1 node) through `DW500c` (~$7.55/hr), `DW1000c` (~$15.10/hr, 2 nodes), and up[^1] (storage bills separately at ~$0.02/GB-month with 7 days of snapshots; 3-year reservations cut compute up to 65%[^1]). Because every resume bills at least one full hour, batch related runs inside a single active hour instead of pausing between individual tests.

### Script pool pause, resume, and DWU scaling

Script pause and resume around every session (paused pools bill $0 compute; resume takes 1 to 2 minutes and pause cancels in-flight transactions)[^4]:

```bash
# Resume before benchmarking, scale if needed, and pause immediately after
az synapse sql pool resume --name benchmark-pool --workspace-name my-workspace --resource-group my-rg
az synapse sql pool update --name benchmark-pool --workspace-name my-workspace --resource-group my-rg --performance-level DW500c
az synapse sql pool pause  --name benchmark-pool --workspace-name my-workspace --resource-group my-rg
```

### Isolate benchmark queries on shared pools

On a shared Dedicated pool, cap a benchmark user's resource share with a workload group (queues excess queries; does not reduce hourly DWU billing)[^6]:

```sql
CREATE WORKLOAD GROUP benchmark_wg
WITH (MIN_PERCENTAGE_RESOURCE = 10, CAP_PERCENTAGE_RESOURCE = 50, REQUEST_MIN_RESOURCE_GRANT_PERCENT = 5);

CREATE WORKLOAD CLASSIFIER benchmark_classifier
WITH (WORKLOAD_GROUP = 'benchmark_wg', MEMBERNAME = 'benchmark_user');
```

---

## Cap data scanned on Synapse Serverless SQL pools

Serverless SQL pools charge ~$5/TB scanned (10 MB minimum per query; schema commands (DDL) are free)[^2]. Set native daily, weekly, and monthly TB ceilings in SQL (T-SQL) or Synapse Studio (**Manage > SQL pools > Serverless > Cost control**):

```sql
EXEC sp_set_data_processed_limit @type = N'daily',   @limit_tb = 1;  -- ~$5/day max
EXEC sp_set_data_processed_limit @type = N'weekly',  @limit_tb = 5;
EXEC sp_set_data_processed_limit @type = N'monthly', @limit_tb = 20;
```

Once crossed, new queries fail immediately with `Query is rejected because SQL Serverless budget limit for a period is exceeded`.

---

## Enable auto-pause on Synapse Spark pools

Synapse Spark pools bill per vCore-hour (~$0.14/vCore-hour, prorated by minute, 3-node minimum)[^9] and support auto-pause:

```bash
az synapse spark pool create \
  --name benchmark-spark --workspace-name my-workspace --resource-group my-rg \
  --node-count 3 --node-size Medium --enable-auto-pause true --delay 15

az synapse spark pool update \
  --name benchmark-spark --workspace-name my-workspace --resource-group my-rg \
  --enable-auto-scale true --min-node-count 3 --max-node-count 10
```

**Close Synapse Studio tabs after runs**: open browser tabs send keep-alive heartbeats that block Spark auto-pause. Better yet, drive runs from the CLI.

---

## Suspend Microsoft Fabric capacities between runs

Fabric bills a unified Capacity Unit (CU) pool shared across Warehouse, Lakehouse, Spark, and Power BI at ~$0.18/CU-hour pay-as-you-go (F2 = 2 CUs at ~$263/mo, scaling linearly through F64; 1-year reservations save ~41%; OneLake storage bills separately at ~$23/TB-month)[^3].

### Suspend and resume Fabric capacity via CLI

Install the `microsoft-fabric` Azure CLI extension (`az extension add --name microsoft-fabric`; or call the Azure Resource Manager REST endpoint directly) and suspend capacities right after each session[^5]:

```bash
az fabric capacity suspend --resource-group my-rg --capacity-name my-fabric-capacity
az fabric capacity resume  --resource-group my-rg --capacity-name my-fabric-capacity
```

### Do not mistake Fabric throttling for a spend cap

Fabric smooths short bursts across rolling windows (interactive and background) and progressively delays or rejects requests when sustained demand exceeds 100% of allocated CUs[^7]. Suspend Fabric capacities right after each session: throttling delays queries but does not stop billing.

---

## Add an Azure Cost Management budget and auto-pause hook

Create a monthly budget scope via Azure CLI (`--start-date` must be the first of the month in `YYYY-MM-DD` format)[^8]:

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
  --resource-group my-synapse-rg
```

**CLI limitation**: `az consumption budget create` does not accept an inline `--notifications` flag. Attach email alerts (50%, 80%, 100%) and an **Action Group** through Azure Portal, an Azure Resource Manager (ARM) or Bicep template (`Microsoft.Consumption/budgets`), or the Budgets REST API[^8]. Wire the Action Group to a **Logic App** or **Azure Function** using an Azure managed identity with contributor rights on the resource group to invoke the Synapse pause or Fabric suspend API automatically.

---

## Run BenchBox against Synapse or Fabric

Match your `--platform` flag between dry-run and live execution (for example, `synapse` for Azure Synapse or `fabric_dw` for Microsoft Fabric Data Warehouse):

```bash
# Azure Synapse preview + live run
benchbox run --platform synapse --benchmark tpch --scale 1 --dry-run ./preview
benchbox run --platform synapse --benchmark tpch --scale 1 \
  --phases load,power --non-interactive --acknowledge-billable-platform

# Microsoft Fabric Data Warehouse preview + live run
benchbox run --platform fabric_dw --benchmark tpch --scale 1 --dry-run ./preview
benchbox run --platform fabric_dw --benchmark tpch --scale 1 \
  --phases load,power --non-interactive --acknowledge-billable-platform
```

---

## Estimate single-session TPC-H costs by engine

Illustrative single-session planning estimates (Dedicated SQL honors the 1-hour minimum; Serverless SQL assumes a full 22-query run scanning ~0.02 / ~0.2 / ~1-2 TB uncompressed, or 50-80% less on partitioned Parquet; Fabric assumes immediate suspend):

| Scale Factor | Synapse Dedicated (1h min) | Synapse Serverless (~$5/TB) | Microsoft Fabric (~$0.18/CU-hr) |
| --- | --- | --- | --- |
| SF 1 (~1 GB) | DW100c: ~$1.51 | ~$0.10 (~0.02 TB) | F2 (~10 min): ~$0.06 |
| SF 10 (~10 GB) | DW500c: ~$7.55 | ~$1.00 (~0.2 TB) | F4 (~20 min): ~$0.24 |
| SF 100 (~100 GB) | DW1000c: ~$15.10 | ~$1.50 to $10.00 (0.3-2 TB) | F8-F16 (~60 min): ~$1.44 to $2.88 |

---

## Account for storage and engine-specific gaps

- **Storage bills while paused**: Synapse Dedicated storage (~$0.02/GB-month plus snapshots past 7 days) and Fabric OneLake storage (~$23/TB-month) continue billing when compute is paused.
- **Per-engine gaps**: Synapse Dedicated rounds up to whole hours; Synapse Serverless caps aggregates only (no per-query cutoff); open Synapse Studio tabs block Spark auto-pause; Fabric throttling does not cap spend.

---

## Follow this Azure pre-flight checklist

- Batch Dedicated SQL runs inside whole hours and script `az synapse sql pool pause` (or `az fabric capacity suspend`) right after BenchBox exits.
- Set `sp_set_data_processed_limit` on Synapse Serverless and close Synapse Studio tabs on Spark.
- Attach Cost Management budget emails and Action Groups via Portal or Bicep, then preview with `--dry-run ./preview`.

**Next in series**: [The AWS Free Tier trap](06-aws-free-tier-trap.md) covers AWS's post-July 2025 Free Plan, Organizations Paid upgrades, and idle resources that bill from day one.

---

## References

[^1]: [Azure Synapse Analytics Pricing](https://azure.microsoft.com/en-us/pricing/details/synapse-analytics/), Microsoft Azure. DWU hourly rounding, storage rates, and reserved capacity.
[^2]: [Cost management for serverless SQL pool](https://learn.microsoft.com/en-us/azure/synapse-analytics/sql/data-processed), Microsoft Learn. Per-TB pricing and `sp_set_data_processed_limit`.
[^3]: [Microsoft Fabric Pricing](https://azure.microsoft.com/en-us/pricing/details/microsoft-fabric/), Microsoft Azure. CU rates, per-minute billing, and reserved discounts.
[^4]: [Pause and resume compute in dedicated SQL pool](https://learn.microsoft.com/en-us/azure/synapse-analytics/sql-data-warehouse/pause-and-resume-compute-portal), Microsoft Learn. Pause/resume behavior.
[^5]: [Pause and resume your capacity (Fabric)](https://learn.microsoft.com/en-us/fabric/enterprise/pause-resume), Microsoft Learn. Fabric capacity management.
[^6]: [Workload management](https://learn.microsoft.com/en-us/azure/synapse-analytics/sql-data-warehouse/sql-data-warehouse-workload-management), Microsoft Learn. Workload groups.
[^7]: [Understand your Fabric capacity throttling](https://learn.microsoft.com/en-us/fabric/enterprise/throttling), Microsoft Learn. Bursting, smoothing, and throttling stages.
[^8]: [Create and manage budgets](https://learn.microsoft.com/en-us/azure/cost-management-billing/costs/tutorial-acm-create-budgets), Microsoft Learn. Azure Cost Management budgets, CLI arguments, and Action Groups.
[^9]: [Azure Synapse Analytics Pricing (Apache Spark Pools)](https://azure.microsoft.com/en-us/pricing/details/synapse-analytics/), Microsoft Azure. Illustrative vCore-hour pricing, prorated per minute.

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
