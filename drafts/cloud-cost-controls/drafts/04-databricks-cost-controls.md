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
meta_description: "Control Databricks benchmark spend where budgets only alert: cap SQL warehouse auto-stop, enforce classic Spark cluster policies, and track cloud VM bills."
hold: "Time-sensitive Databricks DBU list rates, tier availability, and serverless policy behavior must be verified against official Databricks pricing and docs before 2027 publication."
---

# Databricks cost controls for benchmarking

*Part 4 of the Cloud Cost Controls for Benchmarking series*

A SQL warehouse ignores your Spark cluster policy. Set the warehouse's size and auto-stop first. For classic Spark jobs, restrict the compute policy and set a runtime limit.

**TL;DR**: Databricks budgets only send email alerts (with up to a 24-hour lag) and never halt compute. Cap SQL warehouse size and auto-stop directly, enforce hidden auto-termination and worker caps on classic Spark clusters via policies, and track cloud VM bills alongside DBUs on classic compute.

*For the three-layer model and cross-cloud table, see the [series introduction](00-series-intro.md).*

**Permissions split**:
- **Solo developer (Layer 1)**: Selects Jobs Compute, assigns clusters to approved pools, and monitors active runs.
- **Workspace / Account admin (Layers 2-3)**: Configures SQL warehouse ceilings, creates and assigns cluster policies (and revokes unrestricted creation), creates instance pools, and configures Account Console budgets plus cloud VM alerts.

---

## Match controls to serverless SQL vs classic Spark billing

Databricks budgets are alert-only with up to a 24-hour reporting lag[^5], so a runaway run keeps billing until it stops or you terminate it. Choose the right guardrail for the compute path you run:

| Compute Type | Billing model | Primary guardrail |
| --- | --- | --- |
| SQL Serverless | All-inclusive DBU rate (compute bundled), per-second | Warehouse size, max clusters, and short auto-stop timeout |
| SQL Classic / Pro | DBUs + separate cloud provider VM bill | Warehouse size, max clusters, and short auto-stop timeout |
| Jobs Compute (classic) | DBUs + separate cloud provider VM bill | Creation-time cluster policy + job timeout |
| All-Purpose Compute (classic) | DBUs + separate cloud provider VM bill | Avoid for automated suites; lock auto-termination via policy |

Total DBU spend equals `($/DBU) x (DBU/hr per node) x (node count) x (hours)`. Confirm current `$/DBU` rates for your cloud, region, and tier in the [Databricks pricing calculator](https://www.databricks.com/product/pricing)[^1]. On classic compute, cloud VM, object storage, and cross-AZ network bills arrive on your AWS, Azure, or GCP invoice and are invisible to Databricks budgets.

### Measure Photon before enabling it on large suites

Photon is Databricks' vectorized query engine[^2]. On classic compute, Photon increases `DBU/hr`; on SQL warehouses, it is included. Measure both runtime and total DBUs at a small scale factor before enabling Photon across a large suite.

---

## Guard SQL Warehouses directly

Classic cluster policies do **not** govern Serverless SQL Warehouses or Serverless Jobs. On SQL warehouses, set explicit size, min/max scaling clusters, and short auto-stop timeouts directly on the warehouse, and audit DBU spend in `system.billing.usage`.

---

## Back classic Spark workers with a zero-idle spot pool

Instance pools speed up classic cluster startup and lower worker VM costs using spot instances[^6]. Keep `min_idle_instances` at `0`: Databricks bills zero DBUs for idle pool VMs, while your cloud provider bills them until they terminate.

For AWS instance pools, `aws_attributes.availability` accepts `"SPOT"`, `"ON_DEMAND"`, or `"SPOT_WITH_FALLBACK"`[^7]. Use `"SPOT"` when you prefer interruption over silent fallback to full on-demand VM pricing (`"SPOT_WITH_FALLBACK"` keeps jobs running when spot capacity disappears, at higher VM cost). Save `benchmark-pool.json`:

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

Create the pool, capture its ID, and grant `CAN_ATTACH_TO` to the group that will launch benchmark clusters (policy `CAN_USE` alone does not let users attach to a pool):

```bash
POOL_ID=$(databricks instance-pools create --json @benchmark-pool.json | jq -r '.instance_pool_id')

databricks permissions update instance-pools "$POOL_ID" \
  --json '{"access_control_list": [{"group_name": "benchmark-users", "permission_level": "CAN_ATTACH_TO"}]}'
```

Note that fixing only `instance_pool_id` places both workers and the driver on the spot pool. To keep the driver on-demand so a spot interruption does not abort the whole job, create a second `ON_DEMAND` pool (`DRIVER_POOL_ID`), grant `CAN_ATTACH_TO` on it, and add `"driver_instance_pool_id"` to the policy below.

---

## Deploy and enforce one classic cluster policy

Cluster policies apply at cluster creation or edit time (they do not stop already-running clusters)[^3][^4]. Lock `autotermination_minutes` to 30 minutes with `hidden: true`, pin `instance_pool_id` to your zero-idle pool, cap `autoscale.max_workers` and single-cluster `dbus_per_hour`, require a `cost_center` tag, and set top-level `max_clusters_per_user` (outside `definition`[^3]). Remember that `dbus_per_hour: 25` with `max_clusters_per_user: 3` allows up to **75 DBU/hour** per user across three concurrent clusters.

The Cluster Policies API requires `"definition"` as a **JSON-encoded string**. Build `policy-rules.json` referencing your pool ID, create the policy, and grant `CAN_USE`:

```bash
cat <<EOF > policy-rules.json
{
  "instance_pool_id": {"type": "fixed", "value": "$POOL_ID", "hidden": true},
  "autotermination_minutes": {"type": "fixed", "value": 30, "hidden": true},
  "autoscale.max_workers": {"type": "range", "maxValue": 10},
  "dbus_per_hour": {"type": "range", "maxValue": 25},
  "custom_tags.cost_center": {"type": "unlimited"}
}
EOF

POLICY_ID=$(jq -n --rawfile def policy-rules.json \
  '{name: "Benchmark Cost Control Policy", max_clusters_per_user: 3, definition: $def}' | \
  databricks cluster-policies create --json @- | jq -r '.policy_id')

databricks permissions update cluster-policies "$POLICY_ID" \
  --json '{"access_control_list": [{"group_name": "benchmark-users", "permission_level": "CAN_USE"}]}'
```

Granting `CAN_USE` makes the policy available; it does **not** force users to pick it unless an admin revokes unrestricted cluster creation for that group[^4].

---

## Add DBU alerts and pair them with cloud VM alerts

Create a monthly DBU budget in the Account Console under **Usage > Budgets** scoped to your benchmark workspace or `cost_center` tag[^5]. Alerts are informational only, lag by up to 24 hours, use list rates, and omit cloud VM bills. Pair every Databricks budget with an AWS, Azure, or GCP billing alert when running classic compute.

---

## Run BenchBox against your guarded Databricks warehouse

Save your workspace host, token, and warehouse HTTP path with `benchbox setup` (do not pass `http_path` as a `--platform-option`, which is not an accepted CLI key). Loading also requires a Unity Catalog staging volume; pass the same `compute_resource`, `uc_catalog`, `uc_schema`, and `uc_volume` options to both the `--dry-run` preview and the live run (or save equivalent staging defaults in `benchbox setup`):

```bash
export WAREHOUSE_ID="your-warehouse-id"

benchbox run --platform databricks --benchmark tpch --scale 1 \
    --platform-option "compute_resource=$WAREHOUSE_ID" \
    --platform-option uc_catalog=workspace \
    --platform-option uc_schema=benchbox \
    --platform-option uc_volume=benchbox_staging \
    --dry-run ./preview

benchbox run --platform databricks --benchmark tpch --scale 1 \
    --platform-option "compute_resource=$WAREHOUSE_ID" \
    --platform-option uc_catalog=workspace \
    --platform-option uc_schema=benchbox \
    --platform-option uc_volume=benchbox_staging \
    --phases load,power --non-interactive --acknowledge-billable-platform
```

**Next in series**: [Azure Synapse and Fabric cost controls](05-azure-synapse-fabric-cost-controls.md) covers whole-hour DWU billing, scripted resume-run-pause sequences, serverless TB limits, and Logic App budget hooks.

---

## References

[^1]: [Databricks Pricing](https://www.databricks.com/product/pricing), Databricks. Compute `$/DBU` list rates and workspace tiers.
[^2]: [Databricks Photon overview](https://docs.databricks.com/aws/en/compute/photon), Databricks. Photon behavior and workload fit guidance.
[^3]: [Compute policy reference](https://docs.databricks.com/aws/en/admin/clusters/policy-definition), Databricks. Policy-enforced attributes and `max_clusters_per_user`.
[^4]: [Create and manage compute policies](https://docs.databricks.com/aws/en/admin/clusters/policies), Databricks. Policy creation, assignment, and unrestricted creation controls.
[^5]: [Create and monitor budgets](https://docs.databricks.com/aws/en/admin/account-settings/budgets), Databricks. Informational-only budget alerts and reporting latency.
[^6]: [Pool best practices](https://docs.databricks.com/aws/en/compute/pool-best-practices), Databricks. Instance pool idle termination and spot configuration.
[^7]: [Instance Pools API 2.0 (Create)](https://docs.databricks.com/api/instance-pools/v2/create-instance-pool), Databricks API Reference. AWS `availability` values (`SPOT`, `ON_DEMAND`, `SPOT_WITH_FALLBACK`).
