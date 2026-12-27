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
  - cluster-policies
  - cost-management
  - benchmarking
meta_description: "Control Databricks benchmark spend where budgets only alert: lock auto-termination with cluster policies, use Jobs Compute and spot pools, and track VM bills."
hold: "Time-sensitive Databricks DBU list rates, tier availability, and serverless policy behavior must be verified against official Databricks pricing and docs before 2027 publication."
---

# Databricks cost controls for benchmarking

*Part 4 of the Cloud Cost Controls for Benchmarking series*

> Cluster policies, auto-termination, and spot instance pools for predictable Spark benchmark costs where budgets only alert.

**TL;DR**: Databricks is the only platform in this series where budgets only send email alerts (with up to a 24-hour delay) and cannot stop running compute. Creation-time cluster policies with hidden auto-termination become your primary control. Pair policies with Jobs Compute (30% to 50% cheaper per DBU than All-Purpose Compute), zero-idle spot instance pools, and separate cloud-provider VM billing alerts.

*For the three-layer model and cross-cloud matrix, see the [series introduction](00-series-intro.md).*

**Permissions split**:
- **Solo developer (Layer 1)**: Selects Jobs Compute, assigns clusters to approved pools, and monitors active runs.
- **Workspace / Account admin (Layers 2-3)**: Creates and assigns cluster policies, creates instance pools, and configures Account Console budgets plus cloud VM alerts.

---

## Enforce caps at cluster creation because budgets only alert

Unlike Snowflake monitors, Redshift usage limits, or BigQuery daily quotas, Databricks budgets only send email alerts (with up to a 24-hour delay)[^5]. A runaway benchmark keeps billing until it times out or you terminate it manually. That makes creation-time cluster policies your primary control.

**Dual billing**: Databricks invoices **Databricks Units (DBUs)**, Databricks' unit of compute billing, while your cloud provider (AWS, Azure, or GCP) bills underlying VMs, cloud object storage (AWS S3, Azure ADLS, or Google Cloud Storage), and cross-availability-zone or egress network transfer separately. On compute-heavy Spark runs, cloud VM charges often match or exceed DBU charges, and Databricks budgets track DBUs only.

---

## Track both Databricks DBUs and cloud VM invoices

### Run automated benchmarks on Jobs Compute

Total DBU spend equals `($/DBU) x (DBU/hr per node) x (node count) x (hours)`. Confirm exact `$/DBU` rates for your cloud, region, and workspace tier (check your active tier in the Account Console) in the [Databricks pricing calculator](https://www.databricks.com/product/pricing)[^1]:

| Compute Type | Relative `$/DBU` | Best For | Notes |
| --- | --- | --- | --- |
| Jobs Compute | Lowest (~30-50% below All-Purpose) | Automated benchmarks | Default choice for BenchBox Spark runs |
| All-Purpose Compute | Highest | Interactive notebooks | Avoid for full benchmark suites |
| SQL Classic / Pro | Mid-range | SQL warehouse queries | Varies by plan and cloud |
| SQL Serverless | Higher per DBU, all-inclusive | Bursty SQL runs | Per-second billing; includes underlying compute |

### Measure Photon before enabling it on large suites

Photon is Databricks' vectorized query engine[^2]. On classic compute, Photon increases `DBU/hr`; on SQL warehouses, it is bundled into warehouse pricing. Measure both runtime and total DBUs on a small scale factor before enabling Photon across a large suite: CPU-bound queries often come out ahead, while I/O-bound scans may not recover the higher DBU rate.

---

## Back worker nodes with a zero-idle spot pool

Instance pools speed up startup and lower cloud VM spend using spot instances (discounted, interruptible cloud VMs that often cut worker VM bills by 50% to 70%)[^6]. Keep `min_idle_instances` at `0`: Databricks charges zero DBUs for idle pool VMs, but your cloud provider bills those VMs until they terminate.

Note an API constraint: instance pool `aws_attributes.availability` accepts `"SPOT"` or `"ON_DEMAND"` (`"SPOT_WITH_FALLBACK"` is valid only on classic cluster configs, not instance pools). Save `benchmark-pool.json`:

```json
{
  "instance_pool_name": "benchmark-pool",
  "min_idle_instances": 0,
  "max_capacity": 20,
  "idle_instance_autotermination_minutes": 20,
  "node_type_id": "m5.large",
  "aws_attributes": {
    "availability": "SPOT"
  }
}
```

Create the pool once:

```bash
databricks instance-pools create --json @benchmark-pool.json
```

---

## Deploy and assign one benchmark cluster policy

Cluster policies enforce rules when users create classic clusters[^3][^4]: lock `autotermination_minutes` to 30 minutes with `hidden: true` so users cannot disable it, cap `autoscale.max_workers` and single-cluster `dbus_per_hour`, allowlist VM families, require a `cost_center` tag, and set top-level `max_clusters_per_user` (which sits outside `definition`[^3]).

### Define and create the policy with the Databricks CLI

**Critical API detail**: The Cluster Policies API expects `"definition"` to be a **JSON-encoded string**, not a nested JSON object. Store the readable policy rules in `policy-rules.json`:

```json
{
  "autotermination_minutes": {"type": "fixed", "value": 30, "hidden": true},
  "autoscale.max_workers": {"type": "range", "maxValue": 10},
  "node_type_id": {"type": "allowlist", "values": ["m5.large", "m5.xlarge", "m5.2xlarge"]},
  "dbus_per_hour": {"type": "range", "maxValue": 25},
  "custom_tags.cost_center": {"type": "unlimited"}
}
```

Serialize `policy-rules.json` into `"definition"` and assign the policy with the unified Databricks CLI (note plural `cluster-policies`, positional `<policy-id>`, and the `access_control_list` wrapper):

```bash
POLICY_ID=$(jq -n --rawfile def policy-rules.json \
  '{name: "Benchmark Cost Control Policy", max_clusters_per_user: 3, definition: $def}' | \
  databricks cluster-policies create --json @- | jq -r '.policy_id')

databricks permissions update cluster-policies "$POLICY_ID" \
  --json '{"access_control_list": [{"group_name": "benchmark-users", "permission_level": "CAN_USE"}]}'
```

### Guard Serverless SQL Warehouses separately

Classic cluster policies do not govern Serverless SQL Warehouses or Serverless Jobs. On SQL warehouses, set explicit min/max cluster scaling limits and short auto-stop timeouts directly on the warehouse, and audit DBU spend in the `system.billing.usage` billing log table.

---

## Add DBU alerts and pair them with cloud billing alerts

Create a monthly DBU budget in the Account Console under **Usage > Budgets** scoped to your benchmark workspace or `cost_center` tag[^5]. Remember its boundaries: alerts are informational only, lag by up to 24 hours, use list prices (ignoring contract discounts), and exclude cloud VMs. Pair every Databricks budget with an AWS, Azure, or GCP billing alert covering VM, storage, and transfer charges.

---

## Run BenchBox against your guarded Databricks workspace

Preview locally at $0, then target your SQL Warehouse (`http_path`) or policy-governed cluster explicitly:

```bash
benchbox run --platform databricks --benchmark tpch --scale 1 \
    --platform-option http_path=/sql/1.0/warehouses/<warehouse-id> \
    --dry-run ./preview

benchbox run --platform databricks --benchmark tpch --scale 1 \
    --platform-option http_path=/sql/1.0/warehouses/<warehouse-id> \
    --phases load,power --non-interactive --acknowledge-billable-platform
```

---

## Plan around four cluster-policy blind spots

- **Serverless compute**: Policies apply to classic clusters only; cap Serverless SQL Warehouses separately.
- **Aggregate burn across clusters**: `dbus_per_hour` caps one cluster; always pair it with `max_clusters_per_user`.
- **Cloud VM and network bills**: Track separately in your cloud provider's billing console.
- **Already-running clusters**: Policies apply at creation or edit time; monitor active benchmark runs rather than launching unattended overnight sweeps.

---

## Follow this Databricks pre-flight checklist

- Enforce a cluster policy with hidden 30-minute auto-termination, worker/`dbus_per_hour` caps, and `max_clusters_per_user`.
- Run automated Spark suites on Jobs Compute backed by a zero-idle spot pool, and cap SQL warehouse auto-stop separately.
- Monitor both Databricks Account Console DBU alerts and cloud-provider VM alerts.

**Next in series**: [Azure Synapse and Fabric cost controls](05-azure-synapse-fabric-cost-controls.md) explains hourly billing minimums, manual pause/resume, serverless TB limits, and Logic App budget automation.

---

## References

[^1]: [Databricks Pricing](https://www.databricks.com/product/pricing), Databricks. Compute `$/DBU` list rates and workspace tiers.
[^2]: [Databricks Photon overview](https://docs.databricks.com/aws/en/compute/photon), Databricks. Photon behavior and workload fit guidance.
[^3]: [Compute policy reference](https://docs.databricks.com/aws/en/admin/clusters/policy-definition), Databricks. Policy-enforced attributes and `max_clusters_per_user`.
[^4]: [Create and manage compute policies](https://docs.databricks.com/aws/en/admin/clusters/policies), Databricks. Policy creation and assignment.
[^5]: [Create and monitor budgets](https://docs.databricks.com/aws/en/admin/account-settings/budgets), Databricks. Informational-only budget alerts and reporting latency.
[^6]: [Pool best practices](https://docs.databricks.com/aws/en/compute/pool-best-practices), Databricks. Instance pool idle termination and spot configuration.

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
