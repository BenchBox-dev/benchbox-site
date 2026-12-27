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

> DWU caps, pause/resume automation, serverless TB limits, and Fabric capacity controls for predictable analytics benchmark costs on Azure.

**TL;DR**: Microsoft's analytics stack spans three billing models: Synapse Dedicated SQL pools (hourly DWU blocks with no auto-pause), Synapse Serverless SQL pools (per-TB scanned with native daily/weekly/monthly TB limits), and Microsoft Fabric (per-minute Capacity Units with manual pause). Azure Cost Management budgets alert by default and require Action Groups with Logic Apps or Azure Functions to pause pools automatically.

*For series methodology, pricing scope, and cross-platform comparison, see the [series introduction](00-series-intro.md).*

---

## Microsoft's analytics pricing models

Each Azure analytics engine meters compute differently:

| Service | Pricing Model | Illustrative List Rate | Auto-Pause |
| --- | --- | --- | --- |
| Synapse Dedicated SQL Pool | DWU-hours (1-hour minimum, rounded up) | DW100c ~$1.51/hr (~$1,100/mo 24x7)[^1] | No (manual pause) |
| Synapse Serverless SQL Pool | Per-TB scanned (10 MB minimum) | ~$5/TB[^2] | N/A (serverless) |
| Synapse Spark Pool | Per-vCore-hour (prorated by minute) | ~$0.14/vCore-hour | Yes |
| Microsoft Fabric | Capacity Units (CU, 1-minute minimum) | F2 ~$263/mo (~$0.18/CU-hr)[^3] | No (manual pause) |

**The main benchmarking trap**: Synapse Dedicated SQL pools have no auto-pause and bill in whole-hour increments rounded up. Forgetting to pause a pool leaves compute charging continuously, and even a 5-minute test run bills a full hour.

Both Microsoft Fabric (unified SaaS) and Azure Synapse Analytics (PaaS pools) remain supported, so choose the control pattern that matches the engine you are benchmarking.

---

## Azure Synapse Dedicated SQL Pool

Dedicated SQL pools bill by Data Warehouse Units (DWU).

### Illustrative DWU pricing

| DWU Level | Compute Nodes | Illustrative Hourly Cost | Monthly (24x7) |
| --- | --- | --- | --- |
| DW100c | 1 | ~$1.51 | ~$1,100 |
| DW500c | 1 | ~$7.55 | ~$5,500 |
| DW1000c | 2 | ~$15.10 | ~$11,000 |
| DW3000c | 6 | ~$45.30 | ~$33,000 |
| DW6000c | 12 | ~$90.60 | ~$66,000 |

**Billing rules that affect benchmarks**:

- **Billed hourly, rounded up**: A 5-minute query on DW1000c bills one full hour (~$15.10), the same as a 55-minute run. Batch related runs within the same billing hour instead of pausing and resuming repeatedly every few minutes.
- Storage bills separately (~$0.02/GB/month), with 7 days of incremental snapshots included.
- Reserved capacity offers up to 65% discounts on 3-year commitments[^1].

### Pause and resume: your primary control

Synapse Dedicated SQL pools never auto-pause[^4]. Script pause and resume around every benchmark session:

```bash
# Pause compute billing (storage continues billing)
az synapse sql pool pause \
  --name benchmark-pool \
  --workspace-name my-workspace \
  --resource-group my-rg

# Resume before running benchmarks
az synapse sql pool resume \
  --name benchmark-pool \
  --workspace-name my-workspace \
  --resource-group my-rg

# Scale DWU level
az synapse sql pool update \
  --name benchmark-pool \
  --workspace-name my-workspace \
  --resource-group my-rg \
  --performance-level DW500c
```

PowerShell equivalent:

```powershell
Suspend-AzSynapseSqlPool -WorkspaceName "my-workspace" -Name "benchmark-pool"
Resume-AzSynapseSqlPool -WorkspaceName "my-workspace" -Name "benchmark-pool"
```

**Behavior**: Paused pools incur $0 compute (storage still bills), resume takes 1 to 2 minutes, and pausing cancels in-flight transactions.

### Workload groups for resource isolation

Workload groups cap how much of a running pool a benchmark user can consume[^6]:

```sql
CREATE WORKLOAD GROUP benchmark_wg
WITH (
  MIN_PERCENTAGE_RESOURCE = 10,
  CAP_PERCENTAGE_RESOURCE = 50,
  REQUEST_MIN_RESOURCE_GRANT_PERCENT = 5
);

CREATE WORKLOAD CLASSIFIER benchmark_classifier
WITH (
  WORKLOAD_GROUP = 'benchmark_wg',
  MEMBERNAME = 'benchmark_user'
);
```

`CAP_PERCENTAGE_RESOURCE` queues excess queries rather than rejecting them; it protects shared pools from starvation rather than capping hourly DWU charges.

---

## Azure Synapse Serverless SQL Pool

Serverless SQL pools charge per TB scanned (~$5/TB, 10 MB minimum per query; DDL is free)[^2].

### Native data processed limits

Unlike dedicated pools, Synapse Serverless supports native daily, weekly, and monthly aggregate scan limits:

```sql
-- Daily limit: 1 TB (~$5/day max)
EXEC sp_set_data_processed_limit @type = N'daily', @limit_tb = 1;

-- Weekly and monthly caps
EXEC sp_set_data_processed_limit @type = N'weekly', @limit_tb = 5;
EXEC sp_set_data_processed_limit @type = N'monthly', @limit_tb = 20;
```

Once a limit is crossed, new queries are rejected immediately with `Query is rejected because SQL Serverless budget limit for a period is exceeded`. You can also set these limits in Synapse Studio under **Manage > SQL pools > Serverless > Cost control**.

---

## Azure Synapse Spark Pool

Synapse Spark pools bill per vCore-hour (~$0.14/vCore-hour, prorated by minute, minimum 3 nodes) and support auto-pause:

```bash
az synapse spark pool create \
  --name benchmark-spark \
  --workspace-name my-workspace \
  --resource-group my-rg \
  --node-count 3 \
  --node-size Medium \
  --enable-auto-pause true \
  --delay 15

az synapse spark pool update \
  --name benchmark-spark \
  --workspace-name my-workspace \
  --resource-group my-rg \
  --enable-auto-scale true \
  --min-node-count 3 \
  --max-node-count 10
```

**Warning: Synapse Studio blocks auto-pause.** An open Synapse Studio browser tab sends keep-alive heartbeats that prevent idle Spark pools from pausing. Close Studio tabs when finished, or run benchmarks exclusively from the CLI.

---

## Microsoft Fabric

Fabric bills a unified Capacity Unit (CU) pool shared across Warehouse, Lakehouse, Spark, and Power BI[^3].

### Illustrative Fabric SKU pricing

| SKU | Capacity Units | Pay-as-You-Go/Month | Reserved/Month |
| --- | --- | --- | --- |
| F2 | 2 | ~$263 | ~$155 |
| F4 | 4 | ~$526 | ~$310 |
| F8 | 8 | ~$1,052 | ~$620 |
| F16 | 16 | ~$2,104 | ~$1,240 |
| F32 | 32 | ~$4,208 | ~$2,480 |
| F64 | 64 | ~$8,417 | ~$4,960 |

- Illustrative PAYG rate: ~$0.18/CU-hour (varies by region), billed per minute with a 1-minute minimum.
- Reserved capacity offers roughly a 41% discount on a 1-year commitment[^3].
- OneLake storage bills separately (~$23/TB/month) even while capacity is paused.

### Capacity pause and resume

Install the `microsoft-fabric` Azure CLI extension (`az extension add --name microsoft-fabric`), then suspend capacities between benchmark runs[^5]:

```bash
# Pause Fabric capacity ($0 compute; OneLake storage continues billing)
az fabric capacity suspend \
  --resource-group my-rg \
  --capacity-name my-fabric-capacity

# Resume before benchmarking
az fabric capacity resume \
  --resource-group my-rg \
  --capacity-name my-fabric-capacity
```

### Bursting, smoothing, and throttling

Fabric smooths short bursts across rolling windows (5 minutes for interactive workloads, 24 hours for background jobs) and progressively delays or rejects requests when sustained usage exceeds 100% of allocated CUs[^7]. Throttling protects capacity stability, not your budget: sustained overuse still incurs full capacity billing until you suspend the capacity.

---

## Layered cost controls

Mapping Azure Synapse and Fabric onto the series three-layer pattern:

- **Layer 1 (Pool and capacity controls)**: Pause Dedicated SQL pools and Fabric capacities explicitly; set `sp_set_data_processed_limit` on Synapse Serverless; enable auto-pause on Synapse Spark.
- **Layer 2 (Workload management)**: Use Synapse workload groups (`CAP_PERCENTAGE_RESOURCE`) for shared-pool isolation; rely on Fabric capacity sizing rather than throttling for cost ceilings.
- **Layer 3 (Cost Management budgets + Action Groups)**: Create monthly subscription or resource-group budgets, then attach Action Groups and Logic Apps (or Azure Functions) to automate pause calls when thresholds fire.

---

## Azure Budgets and Action Groups

### Creating a budget via CLI

`az consumption budget create` requires explicit `--start-date` and `--end-date` parameters (formatted `YYYY-MM-DD`, with `--start-date` on the first of the month for `Monthly` budgets)[^8]:

```bash
az consumption budget create \
  --budget-name "Synapse-Benchmark-Budget" \
  --amount 100 \
  --category cost \
  --time-grain monthly \
  --start-date 2027-04-01 \
  --end-date 2028-04-01 \
  --resource-group my-synapse-rg
```

**Important CLI limitation**: `az consumption budget create` creates the budget scope and cap, but it does **not** accept a `--notifications` JSON array flag for contact emails or Action Group links. Attach email recipients, threshold percentages (for example, 50%, 80%, 100%), and Action Groups through the Azure Portal, an ARM/Bicep template (`Microsoft.Consumption/budgets`), or the Cost Management Budgets REST API[^8].

### Closing the enforcement gap

Azure Cost Management budgets are informational by default. To pause benchmark pools automatically when spend crosses a threshold:

1. Attach an **Action Group** to the budget threshold in Azure Portal or ARM/Bicep.
2. Have the Action Group invoke a **Logic App** or **Azure Function** with a managed identity granted contributor rights on the benchmark resource group.
3. Call the Synapse pool pause API or Fabric capacity suspend API from that workflow.

---

## How Azure compares

For the full five-platform comparison matrix, see the [series introduction](00-series-intro.md). Four Azure-specific points matter most:

- **1-hour billing minimum on Synapse Dedicated**: Every other platform in this series bills per second, per minute, or per query. A single 5-minute run on DW1000c costs a full hour (~$15.10).
- **No native budget shutoff**: Like GCP and Databricks, Azure budgets need external automation (Action Group + Logic App) to pause compute.
- **Synapse Serverless has strong native caps**: `sp_set_data_processed_limit` gives daily, weekly, and monthly TB ceilings at ~$5/TB.
- **Fabric bills per minute with manual pause**: Pausing promptly after each session is essential because throttling alone does not stop capacity billing.

---

## Complete setup example

```bash
# Layer 1: Pause Dedicated pool / Fabric capacity when idle
az synapse sql pool pause \
  --name benchmark-pool \
  --workspace-name my-ws \
  --resource-group my-synapse-rg

az fabric capacity suspend \
  --capacity-name my-fabric-capacity \
  --resource-group my-fabric-rg

# Layer 1b (Synapse Serverless via T-SQL):
# EXEC sp_set_data_processed_limit @type = N'daily', @limit_tb = 2;

# Layer 3: Create monthly Cost Management budget (attach emails/Action Group via Portal or Bicep)
az consumption budget create \
  --budget-name "Azure-Analytics-Benchmark" \
  --amount 100 \
  --category cost \
  --time-grain monthly \
  --start-date 2027-04-01 \
  --end-date 2028-04-01 \
  --resource-group my-synapse-rg
```

Preview BenchBox runs locally first, then pass `--acknowledge-billable-platform` for live Synapse or Fabric execution:

```bash
benchbox run --platform synapse --benchmark tpch --scale 1 --dry-run ./preview

benchbox run --platform fabric-dw --benchmark tpch --scale 1 \
    --phases load,power --non-interactive --acknowledge-billable-platform
```

### Resulting protection

| Service | Control | Limit | Enforcement |
| --- | --- | --- | --- |
| Synapse Dedicated | Pause/resume | Manual or Logic App | Compute stops (after current billed hour) |
| Synapse Serverless | Data limit | 2 TB/day | Query rejected |
| Synapse Spark | Auto-pause | 15 min idle | Pool suspends (if Studio closed) |
| Fabric | Capacity suspend | Manual or Logic App | Compute stops (1-min minimum) |
| All | Cost Management budget | $100/month | Email / Action Group via Portal or Bicep |

---

## Estimated benchmark costs

The tables below are planning estimates derived from illustrative unit rates and simplified runtime assumptions.

### Synapse Dedicated SQL Pool (honoring the 1-hour billing minimum)

Because Dedicated SQL pools round compute billing up to the nearest full hour, any single resume-run-pause session under 60 minutes bills **one full DWU-hour**:

| Scale Factor | Recommended DWU | Est. Active Query Time | Billed Time (1h min) | Est. Billed Cost |
| --- | --- | --- | --- | --- |
| SF1 | DW100c | ~5 min | 1 hour | ~$1.51 |
| SF10 | DW500c | ~15 min | 1 hour | ~$7.55 |
| SF100 | DW1000c | ~45 min | 1 hour | ~$15.10 |

*Assumes one resume/pause cycle per benchmark session. Group multiple SF1 or SF10 runs inside one active hour rather than pausing between individual runs.*

### Synapse Serverless SQL Pool

| Scale Factor | Data Size | Est. TB Scanned | Est. Cost (@ ~$5/TB) |
| --- | --- | --- | --- |
| SF1 | ~1 GB | ~0.02 TB | ~$0.10 |
| SF10 | ~10 GB | ~0.2 TB | ~$1.00 |
| SF100 | ~100 GB | ~2 TB | ~$10.00 |

*Parquet files with column pruning can reduce scanned bytes by 50% to 80%.*

### Microsoft Fabric

| Scale Factor | Recommended SKU | Est. Active Time | Est. CU Cost (@ ~$0.18/CU-hr) |
| --- | --- | --- | --- |
| SF1 | F2 | ~10 min | ~$0.06 |
| SF10 | F4 | ~20 min | ~$0.24 |
| SF100 | F8 to F16 | ~60 min | ~$1.44 to $2.88 |

*Fabric bills per minute (1-minute minimum) and assumes the capacity is suspended immediately after the run.*

---

## Limitations

**What pausing does not stop**:

- Synapse Dedicated storage (~$0.02/GB/month) and snapshot storage beyond 7 days
- Microsoft Fabric OneLake storage (~$23/TB/month)

**Platform caveats**:

| Platform | Key Limitation |
| --- | --- |
| Synapse Dedicated | No auto-pause; 1-hour rounded-up billing minimum |
| Synapse Serverless | Aggregate limits only (no per-query byte cutoff) |
| Synapse Spark | Open Synapse Studio tabs block auto-pause |
| Fabric | No built-in auto-pause; throttling does not cap spend |

---

## Conclusions

Azure analytics platforms require more explicit lifecycle automation than Snowflake or Redshift Serverless, especially for Dedicated SQL pools and Fabric capacities.

**Key takeaways**:

1. **Batch Dedicated SQL pool runs into whole hours** and pause immediately afterward, because every resume bills at least one full DWU-hour.
2. **Use `sp_set_data_processed_limit`** on Synapse Serverless for native daily, weekly, and monthly TB hard caps.
3. **Suspend Fabric capacities via CLI or Logic Apps** after every benchmark session; do not mistake throttling for a spending cap.
4. **Configure Azure Budget notifications and Action Groups** via Azure Portal, Bicep/ARM, or the REST API because `az consumption budget create` does not accept inline notification JSON.
5. **Close Synapse Studio tabs** so Spark auto-pause can actually trigger.

**Next in series**: [The AWS Free Tier trap](06-aws-free-tier-trap.md) covers AWS's $200 / 6-month Free Plan, automatic upgrade to Paid on joining AWS Organizations, and idle resources that bill from day one.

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

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
