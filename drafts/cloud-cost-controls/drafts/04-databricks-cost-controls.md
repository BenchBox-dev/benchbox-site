---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: cloud-cost-controls
post_number: 4
type: tutorial
tags:
  - databricks
  - spark
  - cloud-cost-controls
  - benchmarking
meta_description: "Databricks benchmark cost controls: cluster policies, Jobs Compute, spot instance pools, and handling dual billing where budgets only alert."
hold: "Time-sensitive Databricks DBU list rates, tier availability, and serverless policy behavior must be verified against official Databricks pricing and docs before 2027 publication."
---

# Databricks cost controls for benchmarking

*Part 4 of the Cloud Cost Controls for Benchmarking series*

> Cluster policies, auto-termination, and spot instance pools for predictable Spark benchmark costs, with the critical caveat that Databricks budgets cannot stop spending.

**TL;DR**: Databricks is the only platform in this series where budgets are purely informational: they email alerts (with up to a 24-hour delay) and cannot stop running compute. Enforced cluster policies with hidden auto-termination become your primary defense. Pair policies with Jobs Compute (30% to 50% cheaper per DBU than All-Purpose Compute) and spot instance pools, and monitor your cloud VM bill separately.

*For series methodology, pricing scope, and cross-platform comparison, see the [series introduction](00-series-intro.md).*

---

## The critical difference: budgets do not stop spending

Databricks stands apart from every other platform in this series. Snowflake account monitors suspend warehouses, AWS Redshift Serverless usage limits deactivate workgroups, and BigQuery daily custom quotas reject excess queries. Databricks budgets do none of those things: they only send alerts.

| Platform | Native hard stop? | Mechanism |
| --- | --- | --- |
| AWS Redshift Serverless | Yes | Usage limit deactivates workgroup |
| GCP BigQuery | Yes (via quota; budgets need Pub/Sub) | `QueryUsagePerDay` quota rejects queries; `maximum_bytes_billed` rejects jobs |
| Snowflake | Yes | Resource monitor suspends warehouse |
| **Databricks** | **No** | Budgets alert only (up to 24-hour delay); policies cap cluster shape at creation |

A benchmark job that runs longer than expected keeps accruing charges until it hits a timeout or you stop it manually. That single difference shapes everything below: cluster policies are mandatory, and active monitoring is not optional.

**The dual-billing challenge**: Databricks bills DBUs (processing units) on your Databricks invoice, while your cloud provider (AWS, Azure, or GCP) bills the underlying VMs, storage, and network egress separately. For compute-heavy Spark benchmarks, cloud VM charges often equal or exceed DBU charges, and Databricks budgets only track DBU spend.

---

## Databricks pricing model

### List price per DBU vs. DBU burn rate

Two distinct quantities drive your Databricks invoice:

- **List price (`$/DBU`)**: What you pay for each DBU, determined by compute type, workspace tier, and cloud provider.
- **Consumption rate (`DBU/hr`)**: How many DBUs a cluster burns per hour, determined by instance family, node count, and whether Photon is enabled.

**Illustrative `$/DBU` list-price ranges by compute type** *(confirm exact rates for your cloud, tier, and region in the [Databricks pricing calculator](https://www.databricks.com/product/pricing) before budgeting or publishing)*:

| Compute Type | Illustrative Rate (`$/DBU`) | Best For | Notes |
| --- | --- | --- | --- |
| Jobs Compute | ~$0.15 to $0.50/DBU | Automated benchmarks | Typically 30% to 50% cheaper than All-Purpose |
| All-Purpose Compute | ~$0.40 to $0.75/DBU | Interactive debugging | Highest per-DBU list rate |
| SQL Classic / Pro | ~$0.22 to $0.55/DBU | SQL warehouse queries | Varies by Classic vs. Pro SKU |
| SQL Serverless | ~$0.70/DBU | Bursty SQL workloads | Per-second billing; includes cloud compute |

Actual `DBU/hr` consumption multiplies the per-node DBU rate of your chosen VM family by the number of driver and worker nodes (for example, a 4-worker cluster burns far more `DBU/hr` than a 2-worker cluster at the same `$/DBU` rate).

**Key takeaway for benchmarks**: Jobs Compute typically costs 30% to 50% less per DBU than All-Purpose Compute for the same benchmark code. Use All-Purpose only for interactive development, then run automated suites on Jobs Compute.

### Workspace tiers

| Tier | Illustrative Rate (`$/DBU`) | Notes |
| --- | --- | --- |
| Standard | ~$0.15 to $0.30/DBU | Phased out on AWS and GCP; still offered on Azure |
| Premium | ~$0.40 to $0.55/DBU | RBAC, audit logs, serverless SQL |
| Enterprise | ~$0.55 to $0.65/DBU | Enhanced security and compliance features |

**Tier update**: Databricks phased out the Standard tier on AWS and GCP in late 2025, migrating existing workspaces to Premium[^1]. Azure continues to offer both tiers. Check your workspace tier in the Account Console before estimating benchmark costs.

### The Photon question

Photon is Databricks' vectorized query engine. On classic compute, enabling Photon changes the cluster's `DBU/hr` rate depending on SKU and cloud; on SQL warehouses, Photon is built into the warehouse SKU pricing[^2]. For CPU-bound TPC-H queries, faster execution can offset a higher DBU burn rate, whereas I/O-bound workloads may not recover the extra DBU cost. Measure both runtime and total DBU consumption on a small scale factor before enabling Photon across a large suite.

### Do not forget cloud infrastructure

A complete Databricks benchmark cost estimate includes both invoices:

| Component | Billed To | Illustrative Example |
| --- | --- | --- |
| DBU charges | Databricks | $0.50/DBU x 10 DBU-hours = $5.00 |
| VM instances | Cloud provider | `m5.xlarge` x 2 hours x 2 nodes = ~$0.76 |
| Object storage | Cloud provider | S3 / ADLS / GCS storage rates |
| Network | Cloud provider | Cross-AZ or egress transfer fees |

---

## Layered cost controls

Mapping Databricks onto the series three-layer pattern requires shifting primary enforcement down to Layer 2:

- **Layer 1 (Per-cluster compute selection)**: Use Jobs Compute instead of All-Purpose, attach spot instance pools for workers, and test Photon economics before turning it on.
- **Layer 2 (Workspace cluster policies, primary defense)**: Lock `autotermination_minutes`, cap worker counts and `dbus_per_hour`, allowlist instance types, and cap `max_clusters_per_user`.
- **Layer 3 (Account budgets, alerts only)**: Set monthly DBU alert thresholds in the Account Console and pair them with separate cloud-provider billing alerts for VM costs.

---

## Cluster-level controls

### Auto-termination: your first line of defense

Idle interactive clusters keep billing both DBUs and cloud VMs until terminated. Enforce auto-termination through a cluster policy with `hidden: true` so users cannot raise or disable it:

```json
{
  "autotermination_minutes": {
    "type": "fixed",
    "value": 30,
    "hidden": true
  }
}
```

For benchmarking, 15 to 30 minutes catches forgotten clusters without interrupting normal gaps between query batches.

### Cluster size and DBU/hour caps

Bound worker counts and per-cluster DBU burn rate in the policy definition:

```json
{
  "num_workers": {
    "type": "range",
    "maxValue": 10
  },
  "autoscale.max_workers": {
    "type": "range",
    "maxValue": 20
  },
  "dbus_per_hour": {
    "type": "range",
    "maxValue": 25
  }
}
```

**Limitation**: `dbus_per_hour` caps a single cluster, not a user's aggregate spend across multiple clusters. Pair it with top-level `max_clusters_per_user`.

### Instance pools with spot pricing

Instance pools speed up cluster startup and cut cloud VM spend through spot instances[^6]:

```json
{
  "instance_pool_name": "benchmark-pool",
  "min_idle_instances": 0,
  "max_capacity": 20,
  "idle_instance_autotermination_minutes": 20,
  "node_type_id": "m5.large",
  "aws_attributes": {
    "availability": "SPOT_WITH_FALLBACK"
  }
}
```

| Parameter | Recommended | Rationale |
| --- | --- | --- |
| `min_idle_instances` | `0` | Avoid paying cloud VM charges for idle pool capacity |
| `max_capacity` | Sized to peak run | Caps maximum cloud VM exposure |
| `idle_instance_autotermination_minutes` | `10` to `20` | Balances fast retries against idle VM cost |
| Spot instances | Workers only | Often cuts worker cloud VM cost by 50% to 70% |

Databricks does not charge DBUs while instances sit idle in a pool, but your cloud provider still bills for the running VMs until they terminate. Keep `min_idle_instances` at `0` for benchmark pools.

---

## Cluster policies

Cluster policies are JSON rules that restrict what users can provision when creating classic compute clusters[^3][^4].

| Policy Type | Use Case | Example |
| --- | --- | --- |
| `fixed` | Enforce exact value (optionally hidden) | Force 30-minute auto-termination |
| `allowlist` | Restrict to approved values | Approved VM families |
| `blocklist` | Prohibit expensive values | Block GPU or high-memory VMs |
| `range` | Set min/max numeric bounds | Cap `autoscale.max_workers` and `dbus_per_hour` |
| `unlimited` | Require presence of a tag or key | Mandatory `cost_center` tag |

### Complete benchmark policy

```json
{
  "name": "Benchmark Cost Control Policy",
  "max_clusters_per_user": 3,
  "definition": {
    "autotermination_minutes": {
      "type": "fixed",
      "value": 30,
      "hidden": true
    },
    "autoscale.max_workers": {
      "type": "range",
      "maxValue": 10
    },
    "node_type_id": {
      "type": "allowlist",
      "values": ["m5.large", "m5.xlarge", "m5.2xlarge"]
    },
    "dbus_per_hour": {
      "type": "range",
      "maxValue": 25
    },
    "custom_tags.cost_center": {
      "type": "unlimited"
    }
  }
}
```

Note that `max_clusters_per_user` is a top-level attribute outside `definition`[^3].

### Creating policies via CLI

```bash
# Create policy from file
databricks cluster-policies create --json @benchmark-policy.json

# List existing policies
databricks cluster-policies list

# Assign policy to a benchmark group
databricks permissions update cluster-policy \
  --cluster-policy-id <policy-id> \
  --json '[{"group_name": "benchmark-users", "permission_level": "CAN_USE"}]'
```

### Policies do not apply to serverless compute

**Critical limitation**: Classic cluster policies do not govern Serverless SQL Warehouses or Serverless Jobs. For serverless SQL warehouses, set explicit min/max cluster scaling limits and auto-stop timeouts directly on the warehouse, and monitor DBU spend via system tables (`system.billing.usage`) and account budgets.

---

## Account-level budgets

Create budgets in the Account Console under **Usage > Budgets**[^5]:

1. Set a monthly USD threshold.
2. Scope to specific workspaces or custom cost tags.
3. Add email notification recipients.

Keep four hard limitations in mind:

- **Informational only**: Budgets never stop clusters or reject queries.
- **Up to 24-hour delay**: Usage alerts can arrive well after a runaway suite finishes.
- **List prices only**: Alerts ignore negotiated contract discounts.
- **DBUs only**: Underlying AWS, Azure, or GCP infrastructure costs are tracked on your cloud provider's bill.

---

## How Databricks compares to other platforms

For the full five-platform comparison matrix, see the [series introduction](00-series-intro.md). Three Databricks differences shape benchmark operations:

1. **No hard spending cutoff**: Unlike Snowflake monitors, Redshift usage limits, or BigQuery daily quotas, Databricks budgets only send alerts.
2. **Dual billing**: You must watch both Databricks DBU usage and your cloud provider's VM, storage, and egress alerts.
3. **Creation-time enforcement**: Cluster policies restrict classic cluster shape before launch, making Jobs Compute and strict auto-termination your strongest levers.

---

## Complete setup example

```bash
# Layer 1: Create spot-backed instance pool
databricks instance-pools create --json @benchmark-pool.json

# Layer 2: Create and assign cluster policy
databricks cluster-policies create --json @benchmark-policy.json
databricks permissions update cluster-policy \
  --cluster-policy-id <policy-id> \
  --json '[{"group_name": "benchmark-users", "permission_level": "CAN_USE"}]'

# Layer 3: Create DBU budget in Account Console + cloud VM budget in AWS/Azure/GCP
```

Preview your BenchBox benchmark configuration locally before running against Databricks, then pass `--acknowledge-billable-platform` for the live run:

```bash
benchbox run --platform databricks --benchmark tpch --scale 1 --dry-run ./preview

benchbox run --platform databricks --benchmark tpch --scale 1 \
    --phases load,power --non-interactive --acknowledge-billable-platform
```

### Resulting protection

| Layer | Control | Limit | Enforcement |
| --- | --- | --- | --- |
| 1 | Auto-termination | 30 min idle | Cluster terminates |
| 1 | Spot instance pool | Workers only | Lower cloud VM cost |
| 2 | Max workers | 10 | Policy blocks creation |
| 2 | Max DBU/hour | 25 | Policy blocks creation |
| 2 | Max clusters/user | 3 | Policy blocks creation |
| 3 | Account budget | Monthly USD | **Email alert only (DBUs)** |

---

## Limitations

**What cluster policies do not cover**:

- Serverless SQL warehouses and serverless compute
- Aggregate `dbus_per_hour` across multiple clusters
- Underlying cloud provider VM and network charges
- Already-running clusters (policies apply at creation/edit time)

**Mitigation habits**:

- Monitor active benchmark runs rather than launching unattended overnight sweeps.
- Run automated suites on Jobs Compute instead of All-Purpose clusters.
- Pair Databricks Account budgets with cloud-provider billing alerts for the VM side of the bill.

---

## Conclusions

Databricks requires stricter pre-flight configuration and active monitoring than platforms with native hard spending stops.

**Key takeaways**:

1. **Budgets are alerts only**: Never rely on a Databricks budget to stop a runaway benchmark.
2. **Cluster policies are your primary defense**: Lock `autotermination_minutes`, cap workers and `dbus_per_hour`, and restrict VM families.
3. **Separate `$/DBU` from `DBU/hr`**: Choose Jobs Compute for lower `$/DBU` and right-size clusters to bound `DBU/hr`.
4. **Watch both invoices**: Combine Databricks budgets with cloud-provider billing alerts for VMs, storage, and transfer.

**Illustrative planning ranges for TPC-H benchmarks** *(Jobs Compute, Premium tier; modeled rough ranges, not invoice totals)*:

| Scale Factor | Starting Cluster Size | Est. DBU Cost | Est. Total (incl. cloud VMs) |
| --- | --- | --- | --- |
| SF1 | 2 workers (`m5.large`) | $0.25 to $0.50 | $1 to $2 |
| SF10 | 4 workers (`m5.xlarge`) | $1 to $2 | $3 to $6 |
| SF100 | 8 workers (`m5.2xlarge`) | $5 to $10 | $15 to $30 |

**Next in series**: [Azure Synapse and Fabric cost controls](05-azure-synapse-fabric-cost-controls.md) explains hourly billing minimums, manual pause/resume, serverless TB limits, and Logic App budget automation.

---

## References

[^1]: [Databricks Pricing](https://www.databricks.com/product/pricing), Databricks. Compute SKU `$/DBU` list rates and tier details.

[^2]: [Databricks Photon overview](https://docs.databricks.com/aws/en/compute/photon), Databricks. Photon behavior and workload fit guidance.

[^3]: [Compute policy reference](https://docs.databricks.com/aws/en/admin/clusters/policy-definition), Databricks. Policy-enforced attributes and `max_clusters_per_user`.

[^4]: [Create and manage compute policies](https://docs.databricks.com/aws/en/admin/clusters/policies), Databricks. Policy creation and assignment.

[^5]: [Create and monitor budgets](https://docs.databricks.com/aws/en/admin/account-settings/budgets), Databricks. Informational-only budget alerts and reporting latency.

[^6]: [Pool best practices](https://docs.databricks.com/aws/en/compute/pool-best-practices), Databricks. Instance pool idle termination and spot configuration.

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
