---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 2
type: tutorial
tags: [benchmarking, benchbox, tutorial, databricks, free-trial, spark]
meta_description: "Benchmark Databricks' 28-day $400 trial with BenchBox across SQL Warehouse and Spark DataFrame modes, serverless trial limits, and dual DBU plus VM billing."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Databricks

Databricks offers up to $400 in trial credits valid for 28 days from sign-up. Know whether your trial workspace is serverless-only or includes classic cloud compute before planning cluster comparisons.

**TL;DR**: Databricks grants up to $400 in Databricks Unit (DBU) credits for 28 days (Free Edition is non-commercial with no credits). Save workspace details via `benchbox setup`, resize your SQL Warehouse directly if your trial allows only one warehouse, and track cloud VM bills separately on classic compute.

> [!NOTE]
> Verify current trial terms, per-DBU rates, and workspace compute limits on Databricks' documentation before signing up. Shared installation and result workflows live in the [series introduction](00-series-intro.md).

---

## Check Databricks trial limits and signup tiers

Databricks provides up to $400 in DBU credits for 28 days[^1]:

| Aspect | Personal email signup | Business email signup |
| --- | --- | --- |
| Default compute quota | 50 DBU/hr; serverless-only and often limited to one SQL warehouse | Higher workspace quota; classic compute requires a classic-enabled cloud workspace |
| GPU access | No | Subject to cloud account quota |
| External network | Limited | Full (on classic-enabled cloud workspaces) |

Unlike the 28-day commercial **Free Trial**, Databricks **Free Edition**[^3] is ongoing with fair-usage limits and is restricted to non-commercial learning and hobby use.

Post-trial behavior depends on your signup path[^1]: direct `databricks.com` trials pause until you add a payment method, and Databricks deletes workspace assets (notebooks, jobs, dashboards) 60 days later if you do not upgrade. AWS Marketplace trials switch automatically to pay-as-you-go billing on your AWS account.

---

## Distinguish serverless SQL from classic compute billing

On **Serverless SQL Warehouses**, the per-DBU rate includes underlying compute. On **classic compute** (Jobs Compute, All-Purpose clusters, or Classic SQL Warehouses), trial credits cover DBUs only while your AWS, Azure, or GCP account bills underlying VMs and cloud storage separately[^2].

Pace the 28-day clock cleanly: validate SF 0.01 (~10 MB) on a 2X-Small or X-Small SQL Warehouse with Unity Catalog volume staging first, capture an SF 1 baseline, then resize your warehouse (or compare `databricks-df` if your trial workspace supports classic Spark clusters) before attempting SF 10.

---

## Install Databricks extras and save credentials

Install the extra matching your execution mode:

```bash
# SQL Warehouse mode (--platform databricks)
uv add "benchbox[databricks]"

# Optional DataFrame mode (--platform databricks-df), requires a Spark cluster
uv add "benchbox[cloud-spark-databricks]"
```

Run `uv run benchbox setup --platform databricks` to save your workspace hostname, personal access token, SQL Warehouse HTTP path (found under **SQL Warehouses -> your warehouse -> Connection Details**), and default Unity Catalog `catalog` and `schema`. Those fields are saved via `benchbox setup`, **not** passed as `--platform-option` keys (`http_path`, `catalog`, and `schema` are invalid CLI `--platform-option` keys).

---

## Run TPC-H on Databricks

Set a short auto-stop timeout (for example, 10 minutes) on your SQL Warehouse before starting. Loading requires a Unity Catalog staging volume; pass the same `compute_resource`, `uc_catalog`, `uc_schema`, and `uc_volume` options to both the `--dry-run` preview and the live runs (or save equivalent staging defaults during `benchbox setup`):

```bash
export WAREHOUSE_ID="your-warehouse-id"

# Preview locally at $0
uv run benchbox run --platform databricks --benchmark tpch --scale 0.01 \
  --platform-option "compute_resource=$WAREHOUSE_ID" \
  --platform-option uc_catalog=main --platform-option uc_schema=benchbox \
  --platform-option uc_volume=staging --dry-run ./preview

# Validate SF 0.01
uv run benchbox run --platform databricks --benchmark tpch --scale 0.01 \
  --platform-option "compute_resource=$WAREHOUSE_ID" \
  --platform-option uc_catalog=main --platform-option uc_schema=benchbox \
  --platform-option uc_volume=staging \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/databricks-sf001

# Baseline SF 1 on SQL Warehouse
uv run benchbox run --platform databricks --benchmark tpch --scale 1 \
  --platform-option "compute_resource=$WAREHOUSE_ID" \
  --platform-option uc_catalog=main --platform-option uc_schema=benchbox \
  --platform-option uc_volume=staging \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/databricks-sf1-xs
```

### Resize your warehouse or test Spark DataFrame mode

If your personal serverless trial allows only one SQL Warehouse, resize it in place (for example, from 2X-Small to Small) and rerun with `--phases power` to compare compute tiers without reloading:

```bash
uv run benchbox run --platform databricks --benchmark tpch --scale 1 \
  --platform-option "compute_resource=$WAREHOUSE_ID" \
  --phases power --acknowledge-billable-platform \
  --output ./benchmark_runs/databricks-sf1-s

uv run benchbox compare \
  ./benchmark_runs/databricks-sf1-xs/results/*.json \
  ./benchmark_runs/databricks-sf1-s/results/*.json
```

If your workspace includes classic Spark clusters and Databricks Connect, you can also compare `--platform databricks-df` at SF 1 by passing `--platform-option "compute_resource=$CLUSTER_ID"`.

---

## Avoid Databricks billing traps

- **Dual billing on classic compute**: Monitor both the Databricks Account Console usage view and your AWS, Azure, or GCP billing dashboard so VM and storage charges do not surprise you.
- **Idle warehouses and clusters**: Set short auto-stop on every SQL Warehouse and short auto-termination on any classic Spark cluster.

### Export results and terminate compute before day 28

Archive your JSON result files and query profiles, stop all SQL Warehouses and clusters, clear temporary Unity Catalog volumes and cloud staging buckets, and note the 60-day post-trial deletion clock on direct signups.

---

## References

[^1]: [Databricks Free Trial](https://docs.databricks.com/aws/en/getting-started/free-trial) - Databricks Documentation
[^2]: [Databricks Pricing](https://www.databricks.com/product/pricing) - Databricks
[^3]: [Free Trial vs Free Edition](https://docs.databricks.com/aws/en/getting-started/free-trial-vs-free-edition) - Databricks Documentation
